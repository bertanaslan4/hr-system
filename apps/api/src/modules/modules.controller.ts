import { Controller, Get } from '@nestjs/common';
import { type Actor, CurrentActor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { moduleStates } from './company-modules.js';
import { MODULE_KEYS } from './module-keys.js';

@Controller('modules')
export class ModulesController {
  constructor(private readonly database: DatabaseService) {}

  // Oturumdaki kullanıcının şirketinde hangi modüllerin açık olduğu (menü ve sayfa denetimi için).
  @Get()
  list(@CurrentActor() actor: Actor) {
    return moduleStates(this.database.db, actor.companyId, MODULE_KEYS);
  }
}
