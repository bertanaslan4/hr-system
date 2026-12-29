import { z } from 'zod';

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const radius = z.number().int().min(20).max(5000);

export const createWorkLocationSchema = z.object({
  name: z.string().trim().min(1).max(100),
  latitude,
  longitude,
  radiusMeters: radius.default(150),
});

export const updateWorkLocationSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    radiusMeters: radius.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Güncellenecek alan yok' });

export const assignWorkLocationSchema = z.object({
  workLocationId: z.uuid().nullable(),
});

export type CreateWorkLocationInput = z.infer<typeof createWorkLocationSchema>;
export type UpdateWorkLocationInput = z.infer<typeof updateWorkLocationSchema>;
