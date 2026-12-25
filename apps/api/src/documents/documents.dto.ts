import { z } from 'zod';

export const createDocumentRequestSchema = z.object({
  employeeId: z.uuid(),
  title: z.string().trim().min(2).max(120),
  description: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
});

// Çok parçalı (multipart) gövdedeki alanlar. Dosya ayrıca gelir.
export const uploadDocumentFieldsSchema = z.object({
  title: z.string().trim().min(2).max(120),
  employeeId: z.uuid().optional(),
  requestId: z.uuid().optional(),
});

export type CreateDocumentRequestInput = z.infer<typeof createDocumentRequestSchema>;
export type UploadDocumentFields = z.infer<typeof uploadDocumentFieldsSchema>;
