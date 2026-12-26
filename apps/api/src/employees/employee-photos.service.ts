import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { employees } from '../db/schema.js';
import { filePathFor, matchesSignature, removeFile, saveFile } from '../documents/storage.js';
import type { UploadedFileLike } from '../documents/documents.service.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

@Injectable()
export class EmployeePhotosService {
  constructor(private readonly database: DatabaseService) {}

  // Yalnızca İK. Fotoğraf JPG veya PNG olmalı; eski fotoğraf diskten silinir.
  async upload(actor: Actor, employeeId: string, file: UploadedFileLike | undefined) {
    if (!file) throw new BadRequestException('Fotoğraf seçin');
    if (file.mimetype !== 'image/jpeg' && file.mimetype !== 'image/png') {
      throw new UnprocessableEntityException('Fotoğraf JPG veya PNG olmalı');
    }
    if (!matchesSignature(file.buffer, file.mimetype)) {
      throw new UnprocessableEntityException('Dosya geçerli bir görsel değil');
    }
    if (file.size > MAX_PHOTO_BYTES) throw new BadRequestException('Fotoğraf en fazla 5 MB olabilir');

    const [current] = await this.database.db
      .select({ id: employees.id, photoKey: employees.photoKey })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
      .limit(1);
    if (!current) throw new NotFoundException('Çalışan bulunamadı');

    const key = await saveFile(file.buffer, file.mimetype);
    await this.database.db
      .update(employees)
      .set({ photoKey: key, photoMime: file.mimetype, updatedAt: new Date() })
      .where(eq(employees.id, employeeId));
    if (current.photoKey) await removeFile(current.photoKey);
    return { ok: true };
  }

  // İK ve patron her çalışanın fotoğrafını görür; çalışan kendisinin ve doğrudan ekibinin.
  async getPhoto(actor: Actor, employeeId: string) {
    const [target] = await this.database.db
      .select({ id: employees.id, managerId: employees.managerId, photoKey: employees.photoKey, photoMime: employees.photoMime })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
      .limit(1);
    if (!target) throw new NotFoundException('Çalışan bulunamadı');

    if (actor.role === 'employee') {
      const allowed = actor.employeeId === target.id || (actor.employeeId !== null && target.managerId === actor.employeeId);
      if (!allowed) throw new ForbiddenException('Bu fotoğrafa erişim yetkiniz yok');
    }
    if (!target.photoKey || !target.photoMime) throw new NotFoundException('Fotoğraf yok');
    return { path: filePathFor(target.photoKey), mimeType: target.photoMime };
  }
}
