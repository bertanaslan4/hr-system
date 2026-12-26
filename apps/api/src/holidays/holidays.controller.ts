import { Body, Controller, Get, Post } from '@nestjs/common';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { createHolidaySchema } from './holidays.dto.js';
import { HolidaysService } from './holidays.service.js';
import { RequireModule } from '../modules/modules.decorator.js';

@RequireModule('holidays')
@Controller('holidays')
export class HolidaysController {
  constructor(private readonly holidays: HolidaysService) {}

  @Get()
  @Roles('employee', 'hr', 'boss')
  list(@CurrentActor() actor: Actor) {
    return this.holidays.list(actor);
  }

  @Post()
  @Roles('hr')
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.holidays.create(actor, parseOrBadRequest(createHolidaySchema, body));
  }
}
