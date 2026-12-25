import { z } from 'zod';

// Boş metin null olarak kaydedilir.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const educationLevels = [
  'primary',
  'middle_school',
  'high_school',
  'associate',
  'bachelor',
  'master',
  'doctorate',
] as const;

export const employeeDetailsSchema = z.object({
  birthDate: z.iso.date().nullable().optional().transform((v) => v ?? null),
  educationLevel: z.enum(educationLevels).nullable().optional().transform((v) => v ?? null),
  educationSchool: optionalText(200),
  personalPhone: optionalText(30),
  city: optionalText(100),
  district: optionalText(100),
  address: optionalText(500),
  // Tüm liste her kayıtta baştan yazılır (ekle/çıkar/düzenle tek istekte).
  emergencyContacts: z
    .array(
      z.object({
        fullName: z.string().trim().min(2).max(120),
        relation: z.string().trim().min(2).max(60),
        phone: z.string().trim().min(7).max(30),
      }),
    )
    .max(5)
    .default([]),
});

export type EmployeeDetailsInput = z.infer<typeof employeeDetailsSchema>;
