import { z } from 'zod';

const coordinate = (min: number, max: number) => z.number().min(min).max(max).optional();

export const clockSchema = z.object({
  latitude: coordinate(-90, 90),
  longitude: coordinate(-180, 180),
});

export const monthQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-AA biçiminde olmalı'),
});

export const listQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    employeeId: z.uuid().optional(),
  })
  .refine((v) => v.from <= v.to, { message: 'from, to tarihinden önce olamaz', path: ['to'] })
  .refine(
    (v) => Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`) <= 31 * 24 * 60 * 60 * 1000,
    { message: 'Aralık en fazla 31 gün olabilir', path: ['to'] },
  );

const note = z.string().trim().min(3, 'Düzeltme için en az 3 karakterlik not gerekli').max(500);

export const manualRecordSchema = z
  .object({
    employeeId: z.uuid(),
    workDate: z.iso.date(),
    clockInAt: z.iso.datetime({ offset: true }),
    clockOutAt: z.iso.datetime({ offset: true }).nullable().optional(),
    note,
  })
  .refine((v) => !v.clockOutAt || Date.parse(v.clockOutAt) >= Date.parse(v.clockInAt), {
    message: 'Çıkış girişten önce olamaz',
    path: ['clockOutAt'],
  });

export const updateRecordSchema = z.object({
  clockInAt: z.iso.datetime({ offset: true }).optional(),
  clockOutAt: z.iso.datetime({ offset: true }).nullable().optional(),
  note,
});

export type ClockInput = z.infer<typeof clockSchema>;
export type ManualRecordInput = z.infer<typeof manualRecordSchema>;
export type UpdateRecordInput = z.infer<typeof updateRecordSchema>;
