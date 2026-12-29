import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { employees, workLocations } from '../db/schema.js';
import type { CreateWorkLocationInput, UpdateWorkLocationInput } from './work-locations.dto.js';

@Injectable()
export class WorkLocationsService {
  constructor(private readonly database: DatabaseService) {}

  list(actor: Actor) {
    return this.database.db
      .select()
      .from(workLocations)
      .where(eq(workLocations.companyId, actor.companyId))
      .orderBy(asc(workLocations.name));
  }

  async create(actor: Actor, input: CreateWorkLocationInput) {
    const [created] = await this.database.db
      .insert(workLocations)
      .values({ companyId: actor.companyId, ...input })
      .returning({ id: workLocations.id, name: workLocations.name, radiusMeters: workLocations.radiusMeters });
    return created;
  }

  async update(actor: Actor, id: string, input: UpdateWorkLocationInput) {
    const [updated] = await this.database.db
      .update(workLocations)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(workLocations.id, id), eq(workLocations.companyId, actor.companyId)))
      .returning({ id: workLocations.id, name: workLocations.name, radiusMeters: workLocations.radiusMeters });
    if (!updated) throw new NotFoundException('Konum bulunamadı');
    return updated;
  }

  // Konumu siler; bu konuma atanmış çalışanların ataması (FK set null ile) kaldırılır.
  async remove(actor: Actor, id: string) {
    const [deleted] = await this.database.db
      .delete(workLocations)
      .where(and(eq(workLocations.id, id), eq(workLocations.companyId, actor.companyId)))
      .returning({ id: workLocations.id, name: workLocations.name });
    if (!deleted) throw new NotFoundException('Konum bulunamadı');
    return deleted;
  }

  // Çalışanı konuma atar; null verilirse atama kaldırılır (konum doğrulaması uygulanmaz).
  async assign(actor: Actor, employeeId: string, workLocationId: string | null) {
    if (workLocationId) {
      const [location] = await this.database.db
        .select({ id: workLocations.id })
        .from(workLocations)
        .where(and(eq(workLocations.id, workLocationId), eq(workLocations.companyId, actor.companyId)))
        .limit(1);
      if (!location) throw new NotFoundException('Konum bulunamadı');
    }
    const [updated] = await this.database.db
      .update(employees)
      .set({ workLocationId, updatedAt: new Date() })
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
      .returning({ id: employees.id, workLocationId: employees.workLocationId });
    if (!updated) throw new ConflictException('Çalışan bulunamadı');
    return updated;
  }
}
