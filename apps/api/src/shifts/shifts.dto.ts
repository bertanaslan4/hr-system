import { z } from 'zod';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM biçiminde olmalı');

export const createShiftTemplateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    startTime: hhmm,
    endTime: hhmm,
  })
  .refine((v) => v.startTime !== v.endTime, {
    message: 'Başlangıç ve bitiş aynı olamaz',
    path: ['endTime'],
  });

export const listAssignmentsQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine((v) => v.from <= v.to, { message: 'from, to tarihinden önce olamaz', path: ['to'] })
  .refine(
    (v) => Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`) <= 31 * 24 * 60 * 60 * 1000,
    { message: 'Aralık en fazla 31 gün olabilir', path: ['to'] },
  );

// templateId null ise o günkü atama kaldırılır.
export const upsertAssignmentSchema = z.object({
  employeeId: z.uuid(),
  workDate: z.iso.date(),
  templateId: z.uuid().nullable(),
});
