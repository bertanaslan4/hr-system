import { z } from 'zod';

export const listBalancesQuerySchema = z.object({
  employeeId: z.uuid(),
  year: z.coerce.number().int().min(2000).max(2100),
});

export const myBalancesQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});

export const upsertBalanceSchema = z.object({
  employeeId: z.uuid(),
  leaveTypeId: z.uuid(),
  year: z.number().int().min(2000).max(2100),
  totalDays: z.number().int().min(0).max(365),
});

export type UpsertBalanceInput = z.infer<typeof upsertBalanceSchema>;
