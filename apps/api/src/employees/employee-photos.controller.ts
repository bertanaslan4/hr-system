import { Controller, Get, Param, Post, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import type { UploadedFileLike } from '../documents/documents.service.js';
import { EmployeePhotosService, MAX_PHOTO_BYTES } from './employee-photos.service.js';

@Controller('employees')
export class EmployeePhotosController {
  constructor(private readonly photos: EmployeePhotosService) {}

  @Post(':id/photo')
  @Roles('hr')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
  upload(@CurrentActor() actor: Actor, @Param('id') id: string, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.photos.upload(actor, parseOrBadRequest(z.uuid(), id), file);
  }

  @Get(':id/photo')
  @Roles('employee', 'hr', 'boss')
  async get(@CurrentActor() actor: Actor, @Param('id') id: string) {
    const photo = await this.photos.getPhoto(actor, parseOrBadRequest(z.uuid(), id));
    return new StreamableFile(createReadStream(photo.path), { type: photo.mimeType, disposition: 'inline' });
  }
}
