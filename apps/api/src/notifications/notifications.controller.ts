import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { registerPushTokenSchema } from './push-tokens.dto.js';
import { NotificationsService } from './notifications.service.js';
import { PushTokensService } from './push-tokens.service.js';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly pushTokens: PushTokensService,
  ) {}

  @Get()
  @Roles('employee', 'hr', 'boss')
  list(@CurrentActor() actor: Actor) {
    return this.notifications.list(actor);
  }

  @Post('read-all')
  @Roles('employee', 'hr', 'boss')
  markAllRead(@CurrentActor() actor: Actor) {
    return this.notifications.markAllRead(actor);
  }

  @Patch(':id/read')
  @Roles('employee', 'hr', 'boss')
  markRead(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.notifications.markRead(actor, parseOrBadRequest(z.uuid(), id));
  }

  // Mobil ve web istemcisi açılışta / oturum açınca belirtecini kaydeder.
  @Post('push-tokens')
  @Roles('employee', 'hr', 'boss')
  registerPushToken(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.pushTokens.register(actor, parseOrBadRequest(registerPushTokenSchema, body));
  }

  // Oturum kapatılırken çağrılır.
  @Delete('push-tokens/:token')
  @Roles('employee', 'hr', 'boss')
  unregisterPushToken(@CurrentActor() actor: Actor, @Param('token') token: string) {
    return this.pushTokens.unregister(actor, token);
  }
}
