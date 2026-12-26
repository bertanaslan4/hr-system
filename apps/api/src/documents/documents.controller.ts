import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { Audit } from '../audit/audit.decorator.js';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { createDocumentRequestSchema, uploadDocumentFieldsSchema } from './documents.dto.js';
import { DocumentsService, type UploadedFileLike } from './documents.service.js';
import { MAX_UPLOAD_BYTES } from './storage.js';
import { RequireModule } from '../modules/modules.decorator.js';

@RequireModule('documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @Roles('employee', 'hr')
  list(@CurrentActor() actor: Actor, @Query('employeeId') employeeId?: string) {
    const parsed = employeeId ? parseOrBadRequest(z.uuid(), employeeId) : undefined;
    return this.documents.list(actor, parsed);
  }

  @Post()
  @Roles('employee', 'hr')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  @Audit({ action: 'document.upload', entityType: 'document' })
  upload(
    @CurrentActor() actor: Actor,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Body() body: unknown,
  ) {
    return this.documents.upload(actor, file, parseOrBadRequest(uploadDocumentFieldsSchema, body ?? {}));
  }

  @Get(':id/download')
  @Roles('employee', 'hr')
  @Audit({ action: 'document.download', entityType: 'document', idParam: 'id' })
  async download(@CurrentActor() actor: Actor, @Param('id') id: string) {
    const file = await this.documents.getForDownload(actor, parseOrBadRequest(z.uuid(), id));
    return new StreamableFile(createReadStream(file.path), {
      type: file.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @Delete(':id')
  @HttpCode(200)
  @Roles('hr')
  @Audit({ action: 'document.delete', entityType: 'document', idParam: 'id' })
  remove(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.documents.remove(actor, parseOrBadRequest(z.uuid(), id));
  }
}

@RequireModule('documents')
@Controller('document-requests')
export class DocumentRequestsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @Roles('employee', 'hr')
  list(@CurrentActor() actor: Actor) {
    return this.documents.listRequests(actor);
  }

  @Post()
  @Roles('hr')
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.documents.createRequest(actor, parseOrBadRequest(createDocumentRequestSchema, body));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles('hr')
  cancel(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.documents.cancelRequest(actor, parseOrBadRequest(z.uuid(), id));
  }
}
