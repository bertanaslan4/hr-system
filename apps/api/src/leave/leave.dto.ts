import { z } from 'zod';

export const createLeaveRequestSchema = z
  .object({
    leaveTypeId: z.uuid(),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'endDate startDate tarihinden önce olamaz',
    path: ['endDate'],
  });

export const listLeaveRequestsQuerySchema = z.object({
  status: z.enum(['pending', 'manager_approved', 'approved', 'rejected', 'cancelled']).optional(),
});

export const leaveRequestIdSchema = z.uuid();

export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;
