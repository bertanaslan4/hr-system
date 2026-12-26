import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { mergeMap, type Observable } from 'rxjs';
import type { Actor } from '../common/actor.js';
import { AUDIT_KEY, type AuditMeta } from './audit.decorator.js';
import { AuditService } from './audit.service.js';

// Başarılı işlemler yanıt dönmeden önce kaydedilir. Kayıt yazılamazsa istek başarısız olur:
// kişisel veriye erişim izsiz kalmaz.
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditMeta | undefined>(AUDIT_KEY, context.getHandler());
    if (!meta) return next.handle();

    const req = context.switchToHttp().getRequest<{ actor?: Actor; params: Record<string, string>; ip?: string }>();
    return next.handle().pipe(
      mergeMap(async (result: unknown) => {
        if (req.actor) {
          const entityId = meta.idParam
            ? (req.params[meta.idParam] ?? null)
            : ((result as { id?: string } | null)?.id ?? null);
          await this.audit.record({
            actor: req.actor,
            action: meta.action,
            entityType: meta.entityType,
            entityId,
            ip: req.ip ?? null,
          });
        }
        return result;
      }),
    );
  }
}
