import { z } from 'zod';

export const teacherFormSchema = z.object({
  fullName: z.string().min(2, 'Teacher name is required.'),
  employeeId: z.string().max(32, 'Employee ID is too long.').optional(),
  email: z.string().email('Enter a valid email address.').optional().or(z.literal('')),
  phone: z.string().optional(),
  qualification: z.string().optional(),
  specialization: z.string().max(120, 'Specialization is too long.').optional(),
  joiningDate: z.string().optional(),
  status: z.enum(['active', 'on_leave', 'inactive']).default('active'),
  subjects: z.string().optional(),
  classesAssigned: z.string().optional(),
  notes: z.string().max(1000, 'Notes are too long.').optional(),
  userId: z.string().uuid('User ID must be a UUID.').optional().or(z.literal(''))
});

export const classFormSchema = z.object({
  grade: z.string().min(1, 'Grade is required.'),
  section: z.string().optional(),
  academicYear: z.string().min(3, 'Academic year is required.'),
  classTeacherId: z.string().uuid('Class teacher ID must be a UUID.').optional().or(z.literal('')),
  classCapacity: z.coerce.number().int().min(1).max(200).default(40),
  warningThresholdPercent: z.coerce.number().int().min(50).max(100).default(85)
});

export const subjectFormSchema = z.object({
  name: z.string().min(2, 'Subject name is required.'),
  code: z.string().optional(),
  grade: z.string().optional(),
  creditHours: z.coerce.number().min(0).optional()
});

export const attendanceFormSchema = z.object({
  studentId: z.string().uuid('Student is required.'),
  classId: z.string().uuid('Class is required.'),
  date: z.string().min(1, 'Date is required.'),
  status: z.enum(['present', 'absent', 'late', 'excused'])
});

export const examFormSchema = z.object({
  name: z.string().min(2, 'Exam name is required.'),
  grade: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  academicYear: z.string().min(3, 'Academic year is required.')
});

export const resultFormSchema = z.object({
  studentId: z.string().uuid('Student is required.'),
  examId: z.string().uuid('Exam is required.'),
  subjectId: z.string().uuid('Subject is required.'),
  marksObtained: z.coerce.number().min(0, 'Marks obtained cannot be negative.'),
  fullMarks: z.coerce.number().positive('Full marks must be greater than zero.'),
  grade: z.string().optional(),
  remarks: z.string().optional()
});

export const timetableFormSchema = z.object({
  classId: z.string().uuid('Class is required.'),
  subjectId: z.string().uuid('Subject is required.'),
  teacherId: z.string().uuid('Teacher ID must be a UUID.').optional().or(z.literal('')),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  periodNumber: z.coerce.number().int().min(1),
  startTime: z.string().min(1, 'Start time is required.'),
  endTime: z.string().min(1, 'End time is required.')
});

export const feeFormSchema = z.object({
  studentId: z.string().uuid('Student is required.'),
  feeType: z.string().min(2, 'Fee type is required.'),
  amount: z.coerce.number().positive('Amount must be greater than zero.'),
  dueDate: z.string().optional(),
  paidDate: z.string().optional(),
  status: z.enum(['paid', 'unpaid', 'partial']),
  paymentMethod: z.string().optional()
});

export const noticeFormSchema = z.object({
  title: z.string().min(2, 'Title is required.'),
  content: z.string().min(10, 'Notice content is required.'),
  targetRole: z.enum(['all', 'super_admin', 'school_admin', 'teacher', 'parent', 'student']),
  isPinned: z.boolean().optional()
});

export type TeacherFormValues = z.infer<typeof teacherFormSchema>;
export type ClassFormValues = z.infer<typeof classFormSchema>;
export type SubjectFormValues = z.infer<typeof subjectFormSchema>;
export type AttendanceFormValues = z.infer<typeof attendanceFormSchema>;
export type ExamFormValues = z.infer<typeof examFormSchema>;
export type ResultFormValues = z.infer<typeof resultFormSchema>;
export type TimetableFormValues = z.infer<typeof timetableFormSchema>;
export type FeeFormValues = z.infer<typeof feeFormSchema>;
export type NoticeFormValues = z.infer<typeof noticeFormSchema>;
