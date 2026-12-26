import { Body, Controller, Get, HttpCode, Param, Post, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import { memoryStorage } from 'multer';
import type { UploadedFileLike } from '../documents/documents.service.js';
import { MAX_PHOTO_BYTES } from '../employees/employee-photos.service.js';
import { z } from 'zod';
import { Audit } from '../audit/audit.decorator.js';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { assignAssetSchema, createAssetSchema, returnAssetSchema } from './assets.dto.js';
import { AssetsService } from './assets.service.js';
import { RequireModule } from '../modules/modules.decorator.js';

@RequireModule('assets')
@Controller('assets')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get()
  @Roles('hr', 'boss')
  list(@CurrentActor() actor: Actor) {
    return this.assets.list(actor);
  }

  // Çalışanın kendi zimmetleri. Sabit yol olduğu için ":id" rotasından önce tanımlanır.
  @Get('me')
  @Roles('employee', 'hr')
  listMine(@CurrentActor() actor: Actor) {
    return this.assets.listMine(actor);
  }

  @Post()
  @Roles('hr')
  @Audit({ action: 'asset.create', entityType: 'asset' })
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.assets.create(actor, parseOrBadRequest(createAssetSchema, body));
  }

  @Post(':id/photo')
  @Roles('hr')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
  uploadPhoto(@CurrentActor() actor: Actor, @Param('id') id: string, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.assets.uploadPhoto(actor, parseOrBadRequest(z.uuid(), id), file);
  }

  @Get(':id/photo')
  @Roles('employee', 'hr', 'boss')
  async getPhoto(@CurrentActor() actor: Actor, @Param('id') id: string) {
    const photo = await this.assets.getPhoto(actor, parseOrBadRequest(z.uuid(), id));
    return new StreamableFile(createReadStream(photo.path), { type: photo.mimeType, disposition: 'inline' });
  }

  @Post(':id/assign')
  @Roles('hr')
  @Audit({ action: 'asset.assign', entityType: 'asset', idParam: 'id' })
  assign(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.assets.assign(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(assignAssetSchema, body));
  }

  @Post(':id/return')
  @HttpCode(200)
  @Roles('hr')
  @Audit({ action: 'asset.return', entityType: 'asset', idParam: 'id' })
  returnAsset(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.assets.returnAsset(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(returnAssetSchema, body ?? {}));
  }
}
