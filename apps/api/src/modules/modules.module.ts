import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ModuleGuard } from './module.guard.js';
import { ModulesController } from './modules.controller.js';

@Module({
  controllers: [ModulesController],
  providers: [{ provide: APP_GUARD, useClass: ModuleGuard }],
})
export class ModulesModule {}
