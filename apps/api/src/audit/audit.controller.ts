import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { AuditService } from './audit.service.js';
import { listAuditQuerySchema } from './audit.dto.js';
import { RequireModule } from '../modules/modules.decorator.js';

@RequireModule('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Roles('hr')
  list(@CurrentActor() actor: Actor, @Query() query: unknown) {
    const { from, to, action } = parseOrBadRequest(listAuditQuerySchema, query);
    return this.audit.list(actor, from, to, action);
  }
}
