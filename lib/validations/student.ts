import { z } from 'zod';

export const studentFormSchema = z.object({
  fullName: z.string().min(2, 'Full name is required.'),
  classId: z.string().uuid('Class is required.'),
  studentCode: z.string().max(32, 'Student code is too long.').optional(),
  rollNo: z.string().optional(),
  grade: z.string().optional(),
  section: z.string().optional(),
  dob: z.string().optional(),
  gender: z.string().optional(),
  email: z.string().email('Enter a valid email address.').optional().or(z.literal('')),
  phone: z.string().max(20, 'Phone number is too long.').optional(),
  address: z.string().max(240, 'Address is too long.').optional(),
  bloodGroup: z.string().max(8, 'Blood group is too long.').optional(),
  parentId: z.string().uuid('Parent ID must be a UUID.').optional().or(z.literal('')),
  admissionDate: z.string().optional(),
  medicalNotes: z.string().max(600, 'Medical notes are too long.').optional(),
  transportRoute: z.string().max(120, 'Transport route is too long.').optional(),
  emergencyContactName: z.string().max(120, 'Emergency contact name is too long.').optional(),
  emergencyContactPhone: z.string().max(20, 'Emergency contact phone is too long.').optional(),
  notes: z.string().max(1000, 'Notes are too long.').optional(),
  isActive: z.boolean().default(true)
});

export type StudentFormValues = z.infer<typeof studentFormSchema>;
