import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { emergencyContacts, employeeDetails, employees } from '../db/schema.js';
import type { EmployeeDetailsInput } from './employee-details.dto.js';

@Injectable()
export class EmployeeDetailsService {
  constructor(private readonly database: DatabaseService) {}

  // İK her çalışanın detayını görür; çalışan yalnızca kendininkini görür.
  async get(actor: Actor, employeeId: string) {
    if (actor.role !== 'hr' && actor.employeeId !== employeeId) {
      throw new ForbiddenException('Bu bilgilere erişim yetkiniz yok');
    }
    const db = this.database.db;
    const [employee] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
      .limit(1);
    if (!employee) throw new NotFoundException('Çalışan bulunamadı');

    const [details] = await db
      .select({
        birthDate: employeeDetails.birthDate,
        educationLevel: employeeDetails.educationLevel,
        educationSchool: employeeDetails.educationSchool,
        personalPhone: employeeDetails.personalPhone,
        city: employeeDetails.city,
        district: employeeDetails.district,
        address: employeeDetails.address,
      })
      .from(employeeDetails)
      .where(eq(employeeDetails.employeeId, employeeId))
      .limit(1);

    const contacts = await db
      .select({
        id: emergencyContacts.id,
        fullName: emergencyContacts.fullName,
        relation: emergencyContacts.relation,
        phone: emergencyContacts.phone,
      })
      .from(emergencyContacts)
      .where(eq(emergencyContacts.employeeId, employeeId))
      .orderBy(asc(emergencyContacts.sortOrder), asc(emergencyContacts.createdAt));

    return {
      birthDate: details?.birthDate ?? null,
      educationLevel: details?.educationLevel ?? null,
      educationSchool: details?.educationSchool ?? null,
      personalPhone: details?.personalPhone ?? null,
      city: details?.city ?? null,
      district: details?.district ?? null,
      address: details?.address ?? null,
      emergencyContacts: contacts,
    };
  }

  // Yalnızca İK. Detay kaydı yoksa oluşturulur; acil durum kişileri tamamen yeniden yazılır.
  async save(actor: Actor, employeeId: string, input: EmployeeDetailsInput) {
    await this.database.db.transaction(async (tx) => {
      const [employee] = await tx
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
        .for('update')
        .limit(1);
      if (!employee) throw new NotFoundException('Çalışan bulunamadı');

      const values = {
        birthDate: input.birthDate,
        educationLevel: input.educationLevel,
        educationSchool: input.educationSchool,
        personalPhone: input.personalPhone,
        city: input.city,
        district: input.district,
        address: input.address,
        updatedAt: new Date(),
      };
      await tx
        .insert(employeeDetails)
        .values({ companyId: actor.companyId, employeeId, ...values })
        .onConflictDoUpdate({ target: employeeDetails.employeeId, set: values });

      await tx.delete(emergencyContacts).where(eq(emergencyContacts.employeeId, employeeId));
      if (input.emergencyContacts.length > 0) {
        await tx.insert(emergencyContacts).values(
          input.emergencyContacts.map((c, index) => ({
            companyId: actor.companyId,
            employeeId,
            fullName: c.fullName,
            relation: c.relation,
            phone: c.phone,
            sortOrder: index,
          })),
        );
      }
    });
    return this.get(actor, employeeId);
  }
}
