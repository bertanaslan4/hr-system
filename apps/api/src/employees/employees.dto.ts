import { z } from 'zod';

export const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  title: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v ? v : null)),
  workType: z.enum(['shift', 'office']),
  managerId: z.uuid().nullable().optional().transform((v) => v ?? null),
  hiredAt: z.iso.date(),
  // Verilirse giriş hesabı da oluşturulur; parolayı İK belirler.
  account: z
    .object({
      password: z.string().min(8).max(128),
    })
    .optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

// Kısmi güncelleme: en az bir alan gerekir. Boş title null olarak kaydedilir; managerId null yöneticiyi kaldırır.
export const updateEmployeeSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    email: z
      .email()
      .max(254)
      .transform((v) => v.toLowerCase())
      .optional(),
    title: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null)),
    workType: z.enum(['shift', 'office']).optional(),
    managerId: z.uuid().nullable().optional(),
    hiredAt: z.iso.date().optional(),
    // Pasife alma yalnızca işten çıkış ucuyla yapılır; buradan yalnızca yeniden aktifleştirme yapılabilir.
    status: z.literal('active').optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'En az bir alan gerekli' });

export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export const offboardEmployeeSchema = z.object({
  terminatedAt: z.iso.date(),
  reason: z.string().trim().max(200).optional().transform((v) => (v ? v : null)),
});

export type OffboardEmployeeInput = z.infer<typeof offboardEmployeeSchema>;

export const resetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});
