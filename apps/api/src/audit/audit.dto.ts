import { z } from 'zod';

export const listAuditQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    action: z.string().trim().min(1).max(60).optional(),
  })
  .refine((v) => v.from <= v.to, { message: 'from, to tarihinden önce olamaz', path: ['to'] })
  .refine(
    (v) => Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`) <= 92 * 24 * 60 * 60 * 1000,
    { message: 'Aralık en fazla 92 gün olabilir', path: ['to'] },
  );
