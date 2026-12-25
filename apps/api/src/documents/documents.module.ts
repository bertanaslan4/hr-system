import { Module } from '@nestjs/common';
import { DocumentRequestsController, DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';

@Module({
  controllers: [DocumentsController, DocumentRequestsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
