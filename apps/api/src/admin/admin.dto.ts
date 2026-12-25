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
