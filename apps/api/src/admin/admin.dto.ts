import { z } from 'zod';

const kurus = z.number().int().min(0).max(1_000_000_000);

export const createPlanSchema = z.object({
  code: z.string().regex(/^[a-z0-9-]{2,30}$/, 'Kod yalnızca küçük harf, rakam ve tire içerebilir'),
  name: z.string().trim().min(1).max(60),
  monthlyPriceKurus: kurus,
  yearlyPriceKurus: kurus,
  maxEmployees: z.number().int().min(1).max(100_000).nullable().default(null),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});

export const updatePlanSchema = createPlanSchema.omit({ code: true }).partial();

export const updateCompanySchema = z
  .object({
    planId: z.uuid().nullable().optional(),
    subscriptionStatus: z.enum(['trial', 'active', 'suspended']).optional(),
  })
  .refine((v) => v.planId !== undefined || v.subscriptionStatus !== undefined, {
    message: 'En az bir alan gönderilmeli',
  });

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export const hrPasswordSchema = z.string().min(8).max(128);

const hrAccountSchema = z.object({
  email: z.email().max(254).transform((v) => v.trim().toLowerCase()),
  password: hrPasswordSchema,
});

// Yeni şirket: ad, paket ve isteğe bağlı ilk İK yöneticisi.
export const createCompanySchema = z.object({
  name: z.string().trim().min(2).max(120),
  planId: z.uuid().nullable().default(null),
  hr: hrAccountSchema.nullable().default(null),
});

export const updateCompanyModulesSchema = z.object({
  modules: z
    .record(z.string(), z.boolean())
    .refine((v) => Object.keys(v).length > 0, { message: 'En az bir modül gönderilmeli' }),
});

export const createHrUserSchema = hrAccountSchema;

export const updateCompanyUserSchema = z
  .object({ isActive: z.boolean().optional() })
  .refine((v) => v.isActive !== undefined, { message: 'En az bir alan gönderilmeli' });

export const resetHrPasswordSchema = z.object({ password: hrPasswordSchema });

export type CreateCompanyInput = z.infer<typeof createCompanySchema>;
export type UpdateCompanyModulesInput = z.infer<typeof updateCompanyModulesSchema>;
export type CreateHrUserInput = z.infer<typeof createHrUserSchema>;
export type UpdateCompanyUserInput = z.infer<typeof updateCompanyUserSchema>;
