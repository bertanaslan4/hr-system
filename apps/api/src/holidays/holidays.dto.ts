import { z } from 'zod';

export const createHolidaySchema = z.object({
  date: z.iso.date(),
  name: z.string().trim().min(1).max(100),
});
