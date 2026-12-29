import { z } from 'zod';

// İK yöneticisi, kendi şirketine yalnızca İK ve yönetici (boss) hesabı açabilir.
// Çalışan hesapları çalışan kaydıyla birlikte oluşturulur (employees modülü).
export const createCompanyUserSchema = z.object({
  email: z.email().max(254).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8).max(128),
  role: z.enum(['hr', 'boss']),
});

export const updateCompanyUserSchema = z.object({
  isActive: z.boolean(),
});

export const resetCompanyUserPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});

export type CreateCompanyUserInput = z.infer<typeof createCompanyUserSchema>;
export type UpdateCompanyUserInput = z.infer<typeof updateCompanyUserSchema>;
