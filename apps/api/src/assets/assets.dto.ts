import { z } from 'zod';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const createAssetSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  serialNumber: optionalText(100),
  notes: optionalText(500),
});

export const assignAssetSchema = z.object({
  employeeId: z.uuid(),
  note: optionalText(300),
});

export const returnAssetSchema = z.object({
  note: optionalText(300),
});

export type CreateAssetInput = z.infer<typeof createAssetSchema>;
export type AssignAssetInput = z.infer<typeof assignAssetSchema>;
export type ReturnAssetInput = z.infer<typeof returnAssetSchema>;
