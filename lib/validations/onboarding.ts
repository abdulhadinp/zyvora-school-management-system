import { z } from 'zod';

export const onboardingSchema = z.object({
  schoolName: z.string().min(2, 'School name is required.'),
  address: z.string().min(2, 'Address is required.'),
  district: z.string().min(2, 'District is required.'),
  province: z.string().min(2, 'Province is required.'),
  principalName: z.string().min(2, 'Principal name is required.'),
  officialEmail: z.string().email('Enter a valid official email address.'),
  phone: z.string().min(6, 'Phone number is required.'),
  schoolType: z.enum(['public', 'private', 'community']),
  gradesOffered: z.string().min(2, 'Enter the grades offered.'),
  approximateStudents: z.coerce.number().int().min(1, 'Student count must be at least 1.'),
  academicYearStart: z.coerce.number().int().min(1).max(12),
  academicYearEnd: z.coerce.number().int().min(1).max(12),
  gradingSystem: z.enum(['percentage', 'gpa', 'letter_grade'])
});

export type OnboardingFormValues = z.infer<typeof onboardingSchema>;