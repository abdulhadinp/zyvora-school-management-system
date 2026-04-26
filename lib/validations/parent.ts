import { z } from 'zod';

export const parentFormSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters.'),
  email: z.string().email('Enter a valid email address.'),
  phone: z.string().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  studentIds: z.array(z.string().uuid()).default([])
});

export const parentUpdateSchema = z.object({
  parentId: z.string().uuid('Parent ID is required.'),
  fullName: z.string().min(2, 'Full name must be at least 2 characters.'),
  phone: z.string().optional(),
  isActive: z.boolean().default(true),
  studentIds: z.array(z.string().uuid()).default([])
});

export type ParentFormValues = z.infer<typeof parentFormSchema>;
export type ParentUpdateValues = z.infer<typeof parentUpdateSchema>;
