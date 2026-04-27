import type { Database } from '@/types/database.types';

type StudentRow = Database['public']['Tables']['students']['Row'];
type TeacherRow = Database['public']['Tables']['teachers']['Row'];
type NoticeRow = Database['public']['Tables']['notices']['Row'];

export type RiskLevel = 'low' | 'medium' | 'high';
export type FeeStanding = 'clear' | 'attention' | 'critical';
export type TeacherWorkloadLevel = 'balanced' | 'busy' | 'overloaded';

export type StudentManagementRecord = StudentRow & {
  parentName: string | null;
  parentPhone: string | null;
  classLabel: string;
  classAcademicYear: string | null;
  attendanceRate: number;
  attendanceTotal: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  averageScore: number | null;
  resultsCount: number;
  outstandingBalance: number;
  unpaidFeeCount: number;
  feeStanding: FeeStanding;
  riskLevel: RiskLevel;
  flags: string[];
};

export type TeacherManagementRecord = TeacherRow & {
  linkedAccountName: string | null;
  linkedAccountActive: boolean | null;
  subjectCount: number;
  classCount: number;
  homeroomCount: number;
  studentLoad: number;
  workloadLevel: TeacherWorkloadLevel;
  classLabels: string[];
  homeroomLabels: string[];
};

export type AttendanceTrendPoint = {
  date: string;
  label: string;
  attendanceRate: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  total: number;
};

export type GradeDistributionPoint = {
  label: string;
  total: number;
};

export type FeeStatusPoint = {
  status: Database['public']['Enums']['fee_status'];
  total: number;
  amount: number;
};

export type ClassSnapshot = {
  classLabel: string;
  totalStudents: number;
  attendanceRate: number;
  averageScore: number | null;
  homeroomTeacher: string | null;
};

export type SchoolOverview = {
  totals: {
    students: number;
    activeStudents: number;
    teachers: number;
    activeTeachers: number;
    classes: number;
    subjects: number;
    notices: number;
    parentsLinked: number;
    outstandingBalance: number;
    overdueFeeRecords: number;
    dueToday: number;
  };
  todayAttendanceRate: number;
  averageScore: number | null;
  riskDistribution: Record<RiskLevel, number>;
  attendanceTrend: AttendanceTrendPoint[];
  gradeDistribution: GradeDistributionPoint[];
  feeStatusBreakdown: FeeStatusPoint[];
  topStudents: StudentManagementRecord[];
  atRiskStudents: StudentManagementRecord[];
  teacherWorkloads: TeacherManagementRecord[];
  classSnapshots: ClassSnapshot[];
  recentNotices: Pick<NoticeRow, 'id' | 'title' | 'target_role' | 'created_at' | 'is_pinned'>[];
};

export type DashboardInsightsPayload = {
  overview: SchoolOverview;
};

export type StudentManagementPayload = {
  students: StudentManagementRecord[];
  classes: {
    id: string;
    label: string;
    grade: string;
    section: string | null;
    academicYear: string;
  }[];
  academicYears: string[];
  summary: {
    totalStudents: number;
    activeStudents: number;
    linkedParents: number;
    highRiskStudents: number;
    mediumRiskStudents: number;
    averageAttendance: number;
    averageScore: number | null;
    outstandingBalance: number;
  };
  pagination?: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
};

export type TeacherManagementPayload = {
  teachers: TeacherManagementRecord[];
  summary: {
    totalTeachers: number;
    activeTeachers: number;
    linkedAccounts: number;
    overloadedTeachers: number;
    averageStudentLoad: number;
  };
  availableSubjects: { id: string; label: string }[];
  availableClasses: { id: string; label: string }[];
  pagination?: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
};

export type AnalyticsPayload = {
  overview: SchoolOverview;
};

export type AIConversationMessage = {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
};

export type AIConversationListItem = {
  id: string;
  title: string;
  updatedAt: string;
  preview: string;
  messageCount: number;
};

export type AIConversationPayload = {
  conversationId: string | null;
  title: string;
  messages: AIConversationMessage[];
  conversations: AIConversationListItem[];
  overview: Pick<
    SchoolOverview,
    'totals' | 'todayAttendanceRate' | 'averageScore' | 'riskDistribution' | 'atRiskStudents' | 'teacherWorkloads' | 'attendanceTrend'
  >;
};
