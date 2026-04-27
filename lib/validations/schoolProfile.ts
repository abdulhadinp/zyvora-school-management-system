import { z } from 'zod';

export const schoolProfileSchema = z.object({
  schoolName: z.string().min(2, 'School name is required.'),
  address: z.string().min(2, 'Address is required.'),
  district: z.string().min(2, 'District is required.'),
  province: z.string().min(2, 'Province is required.'),
  schoolType: z.enum(['public', 'private', 'community']),
  dateFormat: z.enum(['ad', 'bs']),
  gradesOffered: z.string().min(2, 'Enter the grades offered.'),
  principalName: z.string().min(2, 'Principal name is required.'),
  phone: z.string().min(6, 'Phone number is required.'),
  academicYearStart: z.coerce.number().int().min(1).max(12),
  academicYearEnd: z.coerce.number().int().min(1).max(12),
  gradingSystem: z.enum(['percentage', 'gpa', 'letter_grade'])
});

export type SchoolProfileFormValues = z.infer<typeof schoolProfileSchema>;
