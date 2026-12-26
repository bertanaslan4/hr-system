import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { filePathFor, matchesSignature, removeFile, saveFile } from '../documents/storage.js';
import type { UploadedFileLike } from '../documents/documents.service.js';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { assetAssignments, assets, employees } from '../db/schema.js';
import { notifyEmployeeUsers } from '../notifications/notify.js';
import type { AssignAssetInput, CreateAssetInput, ReturnAssetInput } from './assets.dto.js';

function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (typeof e === 'object' && e !== null && 'code' in e ? (e as { code: unknown }).code : undefined);
  const cause = typeof err === 'object' && err !== null && 'cause' in err ? (err as { cause: unknown }).cause : undefined;
  return code(err) === '23505' || code(cause) === '23505';
}

@Injectable()
export class AssetsService {
  constructor(private readonly database: DatabaseService) {}

  // Envanter ve her varlığın şu anki zimmetlisi (İK ve patron görür).
  async list(actor: Actor) {
    const rows = await this.database.db
      .select({
        id: assets.id,
        name: assets.name,
        category: assets.category,
        serialNumber: assets.serialNumber,
        notes: assets.notes,
        hasPhoto: sql<boolean>`${assets.photoKey} is not null`,
        assignmentId: assetAssignments.id,
        holderId: assetAssignments.employeeId,
        holderName: employees.fullName,
        assignedAt: assetAssignments.assignedAt,
      })
      .from(assets)
      .leftJoin(
        assetAssignments,
        and(eq(assetAssignments.assetId, assets.id), isNull(assetAssignments.returnedAt)),
      )
      .leftJoin(employees, eq(employees.id, assetAssignments.employeeId))
      .where(eq(assets.companyId, actor.companyId))
      .orderBy(asc(assets.name));

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      serialNumber: r.serialNumber,
      notes: r.notes,
      hasPhoto: r.hasPhoto,
      holder: r.assignmentId
        ? { assignmentId: r.assignmentId, employeeId: r.holderId!, fullName: r.holderName!, assignedAt: r.assignedAt }
        : null,
    }));
  }

  // Çalışanın kendi zimmetleri: açık olanlar ve geçmiş iadeler.
  async listMine(actor: Actor) {
    if (!actor.employeeId) return [];
    return this.database.db
      .select({
        assignmentId: assetAssignments.id,
        assetId: assets.id,
        assetName: assets.name,
        category: assets.category,
        serialNumber: assets.serialNumber,
        assignedAt: assetAssignments.assignedAt,
        returnedAt: assetAssignments.returnedAt,
        assignNote: assetAssignments.assignNote,
        returnNote: assetAssignments.returnNote,
        hasPhoto: sql<boolean>`${assets.photoKey} is not null`,
      })
      .from(assetAssignments)
      .innerJoin(assets, eq(assets.id, assetAssignments.assetId))
      .where(and(eq(assetAssignments.companyId, actor.companyId), eq(assetAssignments.employeeId, actor.employeeId)))
      .orderBy(desc(assetAssignments.assignedAt));
  }

  // Yalnızca İK. Varlık fotoğrafı JPG veya PNG olmalı; eski fotoğraf diskten silinir.
  async uploadPhoto(actor: Actor, assetId: string, file: UploadedFileLike | undefined) {
    if (!file) throw new BadRequestException('Fotoğraf seçin');
    if (file.mimetype !== 'image/jpeg' && file.mimetype !== 'image/png') {
      throw new UnprocessableEntityException('Fotoğraf JPG veya PNG olmalı');
    }
    if (!matchesSignature(file.buffer, file.mimetype)) {
      throw new UnprocessableEntityException('Dosya geçerli bir görsel değil');
    }
    const [current] = await this.database.db
      .select({ id: assets.id, photoKey: assets.photoKey })
      .from(assets)
      .where(and(eq(assets.id, assetId), eq(assets.companyId, actor.companyId)))
      .limit(1);
    if (!current) throw new NotFoundException('Varlık bulunamadı');

    const key = await saveFile(file.buffer, file.mimetype);
    await this.database.db
      .update(assets)
      .set({ photoKey: key, photoMime: file.mimetype, updatedAt: new Date() })
      .where(eq(assets.id, assetId));
    if (current.photoKey) await removeFile(current.photoKey);
    return { ok: true };
  }

  // İK ve patron her varlığın fotoğrafını görür; çalışan yalnızca kendine zimmetli (veya zimmetlenmiş) varlıkların.
  async getPhoto(actor: Actor, assetId: string) {
    const [asset] = await this.database.db
      .select({ id: assets.id, photoKey: assets.photoKey, photoMime: assets.photoMime })
      .from(assets)
      .where(and(eq(assets.id, assetId), eq(assets.companyId, actor.companyId)))
      .limit(1);
    if (!asset) throw new NotFoundException('Varlık bulunamadı');

    if (actor.role === 'employee') {
      const [mine] = await this.database.db
        .select({ id: assetAssignments.id })
        .from(assetAssignments)
        .where(and(eq(assetAssignments.assetId, assetId), eq(assetAssignments.employeeId, actor.employeeId ?? '')))
        .limit(1);
      if (!mine) throw new ForbiddenException('Bu fotoğrafa erişim yetkiniz yok');
    }
    if (!asset.photoKey || !asset.photoMime) throw new NotFoundException('Fotoğraf yok');
    return { path: filePathFor(asset.photoKey), mimeType: asset.photoMime };
  }

  async create(actor: Actor, input: CreateAssetInput) {
    const [created] = await this.database.db
      .insert(assets)
      .values({ companyId: actor.companyId, ...input })
      .returning();
    return created;
  }

  // Zimmet atar. Varlık aynı anda yalnızca bir çalışanda olabilir; pasif çalışana atanamaz.
  async assign(actor: Actor, assetId: string, input: AssignAssetInput) {
    return this.database.db.transaction(async (tx) => {
      const [asset] = await tx
        .select()
        .from(assets)
        .where(and(eq(assets.id, assetId), eq(assets.companyId, actor.companyId)))
        .for('update')
        .limit(1);
      if (!asset) throw new NotFoundException('Varlık bulunamadı');

      const [employee] = await tx
        .select({ id: employees.id, status: employees.status })
        .from(employees)
        .where(and(eq(employees.id, input.employeeId), eq(employees.companyId, actor.companyId)))
        .limit(1);
      if (!employee) throw new NotFoundException('Çalışan bulunamadı');
      if (employee.status !== 'active') {
        throw new UnprocessableEntityException('Pasif çalışana zimmet atanamaz');
      }

      const [open] = await tx
        .select({ id: assetAssignments.id })
        .from(assetAssignments)
        .where(and(eq(assetAssignments.assetId, assetId), isNull(assetAssignments.returnedAt)))
        .limit(1);
      if (open) throw new ConflictException('Bu varlık zaten bir çalışanda. Önce iade alın.');

      let created;
      try {
        [created] = await tx
          .insert(assetAssignments)
          .values({
            companyId: actor.companyId,
            assetId,
            employeeId: input.employeeId,
            assignNote: input.note,
          })
          .returning();
      } catch (err) {
        if (isUniqueViolation(err)) throw new ConflictException('Bu varlık zaten bir çalışanda');
        throw err;
      }

      await notifyEmployeeUsers(tx, actor.companyId, input.employeeId, {
        type: 'asset_assigned',
        title: 'Zimmet atandı',
        body: `${asset.name} size zimmetlendi. Zimmetlerim ekranından görebilirsiniz.`,
      });
      return created;
    });
  }

  // Açık zimmeti kapatır (iade alındı).
  async returnAsset(actor: Actor, assetId: string, input: ReturnAssetInput) {
    return this.database.db.transaction(async (tx) => {
      const [asset] = await tx
        .select({ id: assets.id, name: assets.name })
        .from(assets)
        .where(and(eq(assets.id, assetId), eq(assets.companyId, actor.companyId)))
        .for('update')
        .limit(1);
      if (!asset) throw new NotFoundException('Varlık bulunamadı');

      const [open] = await tx
        .select()
        .from(assetAssignments)
        .where(and(eq(assetAssignments.assetId, assetId), isNull(assetAssignments.returnedAt)))
        .limit(1);
      if (!open) throw new ConflictException('Bu varlığın açık bir zimmeti yok');

      const [updated] = await tx
        .update(assetAssignments)
        .set({ returnedAt: new Date(), returnNote: input.note, updatedAt: new Date() })
        .where(eq(assetAssignments.id, open.id))
        .returning();

      await notifyEmployeeUsers(tx, actor.companyId, open.employeeId, {
        type: 'asset_returned',
        title: 'Zimmet iadesi kaydedildi',
        body: `${asset.name} zimmetiniz iade olarak kayıtlandı.`,
      });
      return updated;
    });
  }
}
