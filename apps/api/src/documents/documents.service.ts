import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { documentRequests, employeeDocuments, employees } from '../db/schema.js';
import { notifyCompanyRoles, notifyEmployeeUsers } from '../notifications/notify.js';
import type { CreateDocumentRequestInput, UploadDocumentFields } from './documents.dto.js';
import { filePathFor, matchesSignature, removeFile, saveFile } from './storage.js';

export type UploadedFileLike = { originalname: string; mimetype: string; size: number; buffer: Buffer };

@Injectable()
export class DocumentsService {
  constructor(private readonly database: DatabaseService) {}

  // İK: şirketteki tüm dosyalar (isteğe bağlı çalışan filtresi). Çalışan: yalnızca kendi dosyaları.
  async list(actor: Actor, employeeId?: string) {
    const conditions = [eq(employeeDocuments.companyId, actor.companyId)];
    if (actor.role === 'hr') {
      if (employeeId) conditions.push(eq(employeeDocuments.employeeId, employeeId));
    } else {
      if (!actor.employeeId) return [];
      conditions.push(eq(employeeDocuments.employeeId, actor.employeeId));
    }
    return this.database.db
      .select({
        id: employeeDocuments.id,
        employeeId: employeeDocuments.employeeId,
        employeeName: employees.fullName,
        title: employeeDocuments.title,
        fileName: employeeDocuments.fileName,
        mimeType: employeeDocuments.mimeType,
        sizeBytes: employeeDocuments.sizeBytes,
        requestId: employeeDocuments.requestId,
        createdAt: employeeDocuments.createdAt,
      })
      .from(employeeDocuments)
      .innerJoin(employees, eq(employees.id, employeeDocuments.employeeId))
      .where(and(...conditions))
      .orderBy(desc(employeeDocuments.createdAt));
  }

  // Dosya yükleme. İK herhangi bir çalışan için yükler; çalışan yalnızca kendi dosyasını yükler.
  // requestId verilirse ilgili belge talebi tamamlanır.
  async upload(actor: Actor, file: UploadedFileLike | undefined, fields: UploadDocumentFields) {
    if (!file) throw new BadRequestException('Dosya gerekli');
    if (!matchesSignature(file.buffer, file.mimetype)) {
      throw new UnprocessableEntityException('Yalnızca PDF, JPG ve PNG dosyaları yüklenebilir');
    }

    let employeeId: string;
    if (actor.role === 'hr') {
      if (!fields.employeeId) throw new BadRequestException('Çalışan seçilmeli');
      employeeId = fields.employeeId;
    } else {
      if (!actor.employeeId) throw new ForbiddenException('Bu hesap bir çalışan kaydına bağlı değil');
      if (fields.employeeId && fields.employeeId !== actor.employeeId) {
        throw new ForbiddenException('Yalnızca kendi belgenizi yükleyebilirsiniz');
      }
      employeeId = actor.employeeId;
    }

    const [employee] = await this.database.db
      .select({ id: employees.id, fullName: employees.fullName })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
      .limit(1);
    if (!employee) throw new NotFoundException('Çalışan bulunamadı');

    if (fields.requestId) {
      const [request] = await this.database.db
        .select({ id: documentRequests.id, status: documentRequests.status, employeeId: documentRequests.employeeId })
        .from(documentRequests)
        .where(and(eq(documentRequests.id, fields.requestId), eq(documentRequests.companyId, actor.companyId)))
        .limit(1);
      if (!request || request.employeeId !== employeeId) throw new NotFoundException('Belge talebi bulunamadı');
      if (request.status !== 'pending') throw new ConflictException('Bu belge talebi artık açık değil');
    }

    const storageKey = await saveFile(file.buffer, file.mimetype);
    try {
      const created = await this.database.db.transaction(async (tx) => {
        const [doc] = await tx
          .insert(employeeDocuments)
          .values({
            companyId: actor.companyId,
            employeeId,
            title: fields.title,
            fileName: file.originalname.slice(0, 200),
            mimeType: file.mimetype,
            sizeBytes: file.size,
            storageKey,
            uploadedByUserId: actor.userId,
            requestId: fields.requestId ?? null,
          })
          .returning();

        if (fields.requestId) {
          await tx
            .update(documentRequests)
            .set({ status: 'fulfilled', fulfilledAt: new Date(), updatedAt: new Date() })
            .where(eq(documentRequests.id, fields.requestId));
        }

        if (actor.role === 'hr') {
          await notifyEmployeeUsers(tx, actor.companyId, employeeId, {
            type: 'document_uploaded',
            title: 'Yeni belge eklendi',
            body: `İK "${doc.title}" belgenizi özlük dosyanıza ekledi.`,
          });
        } else {
          await notifyCompanyRoles(tx, actor.companyId, ['hr'], {
            type: 'document_uploaded',
            title: 'Belge yüklendi',
            body: `${employee.fullName} "${doc.title}" belgesini yükledi.`,
          });
        }
        return doc;
      });
      return { id: created.id, title: created.title, fileName: created.fileName };
    } catch (err) {
      // Veritabanı kaydı başarısızsa diskte kalan dosyayı temizle.
      await removeFile(storageKey);
      throw err;
    }
  }

  // Dosya indirme. Çalışan yalnızca kendi dosyasını indirebilir; İK tümünü.
  async getForDownload(actor: Actor, id: string) {
    const [doc] = await this.database.db
      .select()
      .from(employeeDocuments)
      .where(and(eq(employeeDocuments.id, id), eq(employeeDocuments.companyId, actor.companyId)))
      .limit(1);
    if (!doc) throw new NotFoundException('Belge bulunamadı');
    if (actor.role !== 'hr' && doc.employeeId !== actor.employeeId) {
      throw new ForbiddenException('Bu belgeye erişim yetkiniz yok');
    }
    return { path: filePathFor(doc.storageKey), fileName: doc.fileName, mimeType: doc.mimeType };
  }

  // Yalnızca İK. Kaydı ve dosyayı siler.
  async remove(actor: Actor, id: string) {
    const [doc] = await this.database.db
      .select({ id: employeeDocuments.id, storageKey: employeeDocuments.storageKey })
      .from(employeeDocuments)
      .where(and(eq(employeeDocuments.id, id), eq(employeeDocuments.companyId, actor.companyId)))
      .limit(1);
    if (!doc) throw new NotFoundException('Belge bulunamadı');
    await this.database.db.delete(employeeDocuments).where(eq(employeeDocuments.id, id));
    await removeFile(doc.storageKey);
    return { ok: true };
  }

  // ---- Belge talepleri ----

  // İK çalışandan belge ister; çalışanın hesaplarına bildirim gider.
  async createRequest(actor: Actor, input: CreateDocumentRequestInput) {
    return this.database.db.transaction(async (tx) => {
      const [employee] = await tx
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.id, input.employeeId), eq(employees.companyId, actor.companyId)))
        .limit(1);
      if (!employee) throw new NotFoundException('Çalışan bulunamadı');

      const [created] = await tx
        .insert(documentRequests)
        .values({
          companyId: actor.companyId,
          employeeId: input.employeeId,
          requestedByUserId: actor.userId,
          title: input.title,
          description: input.description,
        })
        .returning();

      await notifyEmployeeUsers(tx, actor.companyId, input.employeeId, {
        type: 'document_requested',
        title: 'Belge talebi',
        body: `İK sizden "${input.title}" belgesini istedi. Belgelerim ekranından yükleyebilirsiniz.`,
      });
      return created;
    });
  }

  // İK: tüm talepler. Çalışan: yalnızca kendi talepleri.
  async listRequests(actor: Actor) {
    const conditions = [eq(documentRequests.companyId, actor.companyId)];
    if (actor.role !== 'hr') {
      if (!actor.employeeId) return [];
      conditions.push(eq(documentRequests.employeeId, actor.employeeId));
    }
    return this.database.db
      .select({
        id: documentRequests.id,
        employeeId: documentRequests.employeeId,
        employeeName: employees.fullName,
        title: documentRequests.title,
        description: documentRequests.description,
        status: documentRequests.status,
        fulfilledAt: documentRequests.fulfilledAt,
        createdAt: documentRequests.createdAt,
      })
      .from(documentRequests)
      .innerJoin(employees, eq(employees.id, documentRequests.employeeId))
      .where(and(...conditions))
      .orderBy(desc(documentRequests.createdAt));
  }

  // Yalnızca İK. Açık talep iptal edilir.
  async cancelRequest(actor: Actor, id: string) {
    const [request] = await this.database.db
      .select({ id: documentRequests.id, status: documentRequests.status })
      .from(documentRequests)
      .where(and(eq(documentRequests.id, id), eq(documentRequests.companyId, actor.companyId)))
      .limit(1);
    if (!request) throw new NotFoundException('Belge talebi bulunamadı');
    if (request.status !== 'pending') throw new ConflictException('Yalnızca açık talepler iptal edilebilir');

    await this.database.db
      .update(documentRequests)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(documentRequests.id, id));
    return { ok: true };
  }
}
