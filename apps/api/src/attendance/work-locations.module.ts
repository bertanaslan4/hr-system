import { Module } from '@nestjs/common';
import { WorkLocationsController } from './work-locations.controller.js';
import { WorkLocationsService } from './work-locations.service.js';

@Module({
  controllers: [WorkLocationsController],
  providers: [WorkLocationsService],
  exports: [WorkLocationsService],
})
export class WorkLocationsModule {}
