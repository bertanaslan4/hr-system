import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { assignAssetSchema, createAssetSchema, returnAssetSchema } from './assets.dto.js';
import { AssetsService } from './assets.service.js';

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
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.assets.create(actor, parseOrBadRequest(createAssetSchema, body));
  }

  @Post(':id/assign')
  @Roles('hr')
  assign(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.assets.assign(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(assignAssetSchema, body));
  }

  @Post(':id/return')
  @HttpCode(200)
  @Roles('hr')
  returnAsset(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.assets.returnAsset(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(returnAssetSchema, body ?? {}));
  }
}
