import { z } from 'zod';

export const registerPushTokenSchema = z.object({
  token: z.string().trim().min(10).max(4096),
  platform: z.enum(['ios', 'android', 'web']),
});

export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;
