import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import type {
  AttendanceTrendPoint,
  ClassSnapshot,
  DashboardInsightsPayload,
  FeeStatusPoint,
  SchoolOverview,
  StudentManagementPayload,
  StudentManagementRecord,
  TeacherManagementPayload,
  TeacherManagementRecord,
  TeacherWorkloadLevel
} from '@/lib/school/contracts';
import { sortClasses } from '@/lib/school/sort';

type StudentRow = Database['public']['Tables']['students']['Row'];
type TeacherRow = Database['public']['Tables']['teachers']['Row'];
type ClassRow = Database['public']['Tables']['classes']['Row'];
type SubjectRow = Database['public']['Tables']['subjects']['Row'];
type AttendanceRow = Database['public']['Tables']['attendance']['Row'];
type ResultRow = Database['public']['Tables']['results']['Row'];
type FeeRow = Database['public']['Tables']['fees']['Row'];
type NoticeRow = Database['public']['Tables']['notices']['Row'];
type UserRow = Database['public']['Tables']['users']['Row'];

const insightStudentSelect = 'id, school_id, full_name, grade, section, academic_year, class_id, parent_id, created_at';
const insightTeacherSelect = 'id, school_id, full_name, phone, email, gender, specialization, classes_assigned, subjects, user_id, is_active, created_at';
const insightClassSelect = 'id, school_id, grade, section, academic_year, class_teacher_id, class_capacity, warning_threshold_percent, created_at';
const insightSubjectSelect = 'id, school_id, name, code, grade, created_at';
const insightAttendanceSelect = 'id, school_id, student_id, date, status';
const insightResultSelect = 'id, school_id, student_id, marks_obtained, full_marks, created_at';
const insightFeeSelect = 'id, school_id, student_id, amount, status, created_at';

export type InsightDatasets = {
  students: StudentRow[];
  teachers: TeacherRow[];
  classes: ClassRow[];
  subjects: SubjectRow[];
  attendance: AttendanceRow[];
  results: ResultRow[];
  fees: FeeRow[];
  users: Pick<UserRow, 'id' | 'full_name' | 'phone' | 'role' | 'is_active'>[];
  notices: Pick<NoticeRow, 'id' | 'title' | 'target_role' | 'created_at' | 'is_pinned'>[];
};

const ATTENDANCE_LOOKBACK_DAYS = 45;
const RESULT_LOOKBACK_DAYS = 180;

function round(value: number, decimals = 1) {
  return Number(value.toFixed(decimals));
}

function formatClassLabel(grade: string, section: string | null) {
  return `${grade}${section ? `-${section}` : ''}`;
}

function formatClassWithYear(grade: string, section: string | null, academicYear: string | null) {
  const base = formatClassLabel(grade, section);
  return academicYear ? `${base} (${academicYear})` : base;
}

function compareRisk(left: StudentManagementRecord, right: StudentManagementRecord) {
  const weight = { high: 0, medium: 1, low: 2 } as const;
  const riskDelta = weight[left.riskLevel] - weight[right.riskLevel];

  if (riskDelta !== 0) {
    return riskDelta;
  }

  if (left.outstandingBalance !== right.outstandingBalance) {
    return right.outstandingBalance - left.outstandingBalance;
  }

  if (left.attendanceRate !== right.attendanceRate) {
    return left.attendanceRate - right.attendanceRate;
  }

  return left.full_name.localeCompare(right.full_name, undefined, { sensitivity: 'base' });
}

function compareTeacherWorkload(left: TeacherManagementRecord, right: TeacherManagementRecord) {
  const weight: Record<TeacherWorkloadLevel, number> = { overloaded: 0, busy: 1, balanced: 2 };
  const levelDelta = weight[left.workloadLevel] - weight[right.workloadLevel];

  if (levelDelta !== 0) {
    return levelDelta;
  }

  if (left.studentLoad !== right.studentLoad) {
    return right.studentLoad - left.studentLoad;
  }

  return left.full_name.localeCompare(right.full_name, undefined, { sensitivity: 'base' });
}

function unwrapRows<T>(label: string, result: { data: T[] | null; error: { message: string } | null }) {
  if (result.error) {
    throw new Error(`Failed to load ${label}: ${result.error.message}`);
  }

  return result.data ?? [];
}

function resolveStudentRisk(record: {
  attendanceRate: number;
  attendanceTotal: number;
  averageScore: number | null;
  outstandingBalance: number;
  unpaidFeeCount: number;
  parentLinked: boolean;
}) {
  const flags: string[] = [];

  if (record.attendanceTotal > 0 && record.attendanceRate < 75) {
    flags.push('Attendance below 75%');
  } else if (record.attendanceTotal > 0 && record.attendanceRate < 85) {
    flags.push('Attendance needs follow-up');
  }

  if (record.averageScore !== null && record.averageScore < 50) {
    flags.push('Average score below 50%');
  } else if (record.averageScore !== null && record.averageScore < 65) {
    flags.push('Average score below 65%');
  }

  if (record.outstandingBalance >= 20000 || record.unpaidFeeCount >= 2) {
    flags.push('Outstanding fee follow-up required');
  } else if (record.outstandingBalance > 0) {
    flags.push('Outstanding fee balance');
  }

  if (!record.parentLinked) {
    flags.push('Parent account not linked');
  }

  if (
    (record.attendanceTotal > 0 && record.attendanceRate < 75) ||
    (record.averageScore !== null && record.averageScore < 50) ||
    record.outstandingBalance >= 20000 ||
    flags.length >= 3
  ) {
    return { riskLevel: 'high' as const, flags };
  }

  if (flags.length > 0) {
    return { riskLevel: 'medium' as const, flags };
  }

  return { riskLevel: 'low' as const, flags };
}

function resolveFeeStanding(outstandingBalance: number, unpaidFeeCount: number) {
  if (outstandingBalance === 0) {
    return 'clear' as const;
  }

  if (outstandingBalance >= 20000 || unpaidFeeCount >= 2) {
    return 'critical' as const;
  }

  return 'attention' as const;
}

function buildStudentManagementRecords(data: InsightDatasets) {
  const classesById = new Map(data.classes.map((classRow) => [classRow.id, classRow]));
  const classesByComposite = new Map(
    data.classes.map((classRow) => [
      `${classRow.grade}::${classRow.section ?? ''}::${classRow.academic_year}`,
      classRow
    ])
  );

  const parentMap = new Map(
    data.users
      .filter((user) => user.role === 'parent')
      .map((user) => [user.id, user])
  );

  const attendanceByStudent = new Map<
    string,
    {
      total: number;
      present: number;
      absent: number;
      late: number;
      excused: number;
    }
  >();

  for (const row of data.attendance) {
    const current = attendanceByStudent.get(row.student_id) ?? {
      total: 0,
      present: 0,
      absent: 0,
      late: 0,
      excused: 0
    };

    current.total += 1;

    if (row.status === 'present') {
      current.present += 1;
    } else if (row.status === 'absent') {
      current.absent += 1;
    } else if (row.status === 'late') {
      current.late += 1;
    } else if (row.status === 'excused') {
      current.excused += 1;
    }

    attendanceByStudent.set(row.student_id, current);
  }

  const resultsByStudent = new Map<string, { totalObtained: number; totalFullMarks: number; count: number }>();

  for (const row of data.results) {
    const current = resultsByStudent.get(row.student_id) ?? {
      totalObtained: 0,
      totalFullMarks: 0,
      count: 0
    };

    current.totalObtained += Number(row.marks_obtained);
    current.totalFullMarks += Number(row.full_marks);
    current.count += 1;
    resultsByStudent.set(row.student_id, current);
  }

  const today = new Date().toISOString().slice(0, 10);
  const feesByStudent = new Map<string, { outstandingBalance: number; unpaidFeeCount: number }>();

  for (const row of data.fees) {
    const current = feesByStudent.get(row.student_id) ?? { outstandingBalance: 0, unpaidFeeCount: 0 };

    if (row.status !== 'paid') {
      current.outstandingBalance += Number(row.amount);
      current.unpaidFeeCount += 1;
    }

    feesByStudent.set(row.student_id, current);
  }

  return data.students
    .map((student) => {
      const attendanceStats = attendanceByStudent.get(student.id) ?? {
        total: 0,
        present: 0,
        absent: 0,
        late: 0,
        excused: 0
      };
      const attendedCount = attendanceStats.present + attendanceStats.late + attendanceStats.excused;
      const attendanceRate = attendanceStats.total > 0 ? round((attendedCount / attendanceStats.total) * 100, 1) : 0;
      const resultStats = resultsByStudent.get(student.id);
      const averageScore =
        resultStats && resultStats.totalFullMarks > 0
          ? round((resultStats.totalObtained / resultStats.totalFullMarks) * 100, 1)
          : null;
      const feeStats = feesByStudent.get(student.id) ?? { outstandingBalance: 0, unpaidFeeCount: 0 };
      const parent = student.parent_id ? parentMap.get(student.parent_id) ?? null : null;
      const resolvedClass =
        (student.class_id ? classesById.get(student.class_id) ?? null : null) ??
        (student.academic_year
          ? classesByComposite.get(`${student.grade}::${student.section ?? ''}::${student.academic_year}`) ?? null
          : null);
      const classAcademicYear = resolvedClass?.academic_year ?? student.academic_year ?? null;
      const risk = resolveStudentRisk({
        attendanceRate,
        attendanceTotal: attendanceStats.total,
        averageScore,
        outstandingBalance: round(feeStats.outstandingBalance, 2),
        unpaidFeeCount: feeStats.unpaidFeeCount,
        parentLinked: Boolean(parent)
      });

      return {
        ...student,
        parentName: parent?.full_name ?? null,
        parentPhone: parent?.phone ?? null,
        classLabel: formatClassWithYear(student.grade, student.section, classAcademicYear),
        classAcademicYear,
        attendanceRate,
        attendanceTotal: attendanceStats.total,
        presentCount: attendanceStats.present,
        absentCount: attendanceStats.absent,
        lateCount: attendanceStats.late,
        excusedCount: attendanceStats.excused,
        averageScore,
        resultsCount: resultStats?.count ?? 0,
        outstandingBalance: round(feeStats.outstandingBalance, 2),
        unpaidFeeCount: feeStats.unpaidFeeCount,
        feeStanding: resolveFeeStanding(feeStats.outstandingBalance, feeStats.unpaidFeeCount),
        riskLevel: risk.riskLevel,
        flags: risk.flags
      } satisfies StudentManagementRecord;
    })
    .sort(compareRisk);
}

function buildTeacherManagementRecords(data: InsightDatasets) {
  const linkedAccountMap = new Map(data.users.map((user) => [user.id, user]));
  const classStudentCounts = new Map<string, number>();

  for (const student of data.students) {
    const label = formatClassLabel(student.grade, student.section);
    classStudentCounts.set(label, (classStudentCounts.get(label) ?? 0) + 1);
  }

  const homeroomLabelsByUserId = new Map<string, string[]>();

  for (const classRow of data.classes) {
    if (!classRow.class_teacher_id) {
      continue;
    }

    const labels = homeroomLabelsByUserId.get(classRow.class_teacher_id) ?? [];
    labels.push(formatClassLabel(classRow.grade, classRow.section));
    homeroomLabelsByUserId.set(classRow.class_teacher_id, labels);
  }

  return data.teachers
    .map((teacher) => {
      const linkedAccount = teacher.user_id ? linkedAccountMap.get(teacher.user_id) ?? null : null;
      const classLabels = teacher.classes_assigned.filter(Boolean);
      const studentLoad = classLabels.reduce((sum, label) => sum + (classStudentCounts.get(label) ?? 0), 0);
      const homeroomLabels = teacher.user_id ? homeroomLabelsByUserId.get(teacher.user_id) ?? [] : [];
      const subjectCount = teacher.subjects.filter(Boolean).length;
      const classCount = classLabels.length;
      const homeroomCount = homeroomLabels.length;

      let workloadLevel: TeacherWorkloadLevel = 'balanced';
      if (classCount >= 5 || subjectCount >= 6 || studentLoad >= 120) {
        workloadLevel = 'overloaded';
      } else if (classCount >= 3 || subjectCount >= 4 || studentLoad >= 70) {
        workloadLevel = 'busy';
      }

      return {
        ...teacher,
        linkedAccountName: linkedAccount?.full_name ?? null,
        linkedAccountActive: linkedAccount?.is_active ?? null,
        subjectCount,
        classCount,
        homeroomCount,
        studentLoad,
        workloadLevel,
        classLabels,
        homeroomLabels
      } satisfies TeacherManagementRecord;
    })
    .sort(compareTeacherWorkload);
}

function buildAttendanceTrend(records: AttendanceRow[]) {
  const byDate = new Map<string, AttendanceTrendPoint>();

  for (const row of records) {
    const current = byDate.get(row.date) ?? {
      date: row.date,
      label: row.date.slice(5),
      attendanceRate: 0,
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      total: 0
    };

    current.total += 1;

    if (row.status === 'present') {
      current.present += 1;
    } else if (row.status === 'absent') {
      current.absent += 1;
    } else if (row.status === 'late') {
      current.late += 1;
    } else if (row.status === 'excused') {
      current.excused += 1;
    }

    byDate.set(row.date, current);
  }

  return Array.from(byDate.values())
    .sort((left, right) => left.date.localeCompare(right.date))
    .map((point) => {
      const attended = point.present + point.late + point.excused;
      return {
        ...point,
        attendanceRate: point.total > 0 ? round((attended / point.total) * 100, 1) : 0
      };
    });
}

function buildFeeStatusBreakdown(fees: FeeRow[]) {
  const byStatus = new Map<Database['public']['Enums']['fee_status'], FeeStatusPoint>();

  for (const row of fees) {
    const current = byStatus.get(row.status) ?? {
      status: row.status,
      total: 0,
      amount: 0
    };

    current.total += 1;
    current.amount += Number(row.amount);
    byStatus.set(row.status, current);
  }

  return Array.from(byStatus.values()).map((point) => ({
    ...point,
    amount: round(point.amount, 2)
  }));
}

function buildGradeDistribution(students: StudentRow[]) {
  const byGrade = new Map<string, number>();

  for (const student of students) {
    byGrade.set(student.grade, (byGrade.get(student.grade) ?? 0) + 1);
  }

  return Array.from(byGrade.entries())
    .sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }))
    .map(([label, total]) => ({ label, total }));
}

function buildClassSnapshots(
  classes: ClassRow[],
  students: StudentManagementRecord[],
  teachers: TeacherManagementRecord[]
) {
  const teacherByUserId = new Map(
    teachers
      .filter((teacher) => teacher.user_id)
      .map((teacher) => [teacher.user_id as string, teacher.full_name])
  );

  const studentsByClass = new Map<string, StudentManagementRecord[]>();

  for (const student of students) {
    const current = studentsByClass.get(student.classLabel) ?? [];
    current.push(student);
    studentsByClass.set(student.classLabel, current);
  }

  return classes
    .map((classRow) => {
      const classLabel = formatClassLabel(classRow.grade, classRow.section);
      const classStudents = studentsByClass.get(classLabel) ?? [];
      const studentsWithAttendance = classStudents.filter((student) => student.attendanceTotal > 0);
      const studentsWithResults = classStudents.filter((student) => student.averageScore !== null);
      const attendanceRate =
        studentsWithAttendance.length > 0
          ? round(
              studentsWithAttendance.reduce((sum, student) => sum + student.attendanceRate, 0) / studentsWithAttendance.length,
              1
            )
          : 0;
      const averageScore =
        studentsWithResults.length > 0
          ? round(
              studentsWithResults.reduce((sum, student) => sum + (student.averageScore ?? 0), 0) / studentsWithResults.length,
              1
            )
          : null;

      return {
        classLabel,
        totalStudents: classStudents.length,
        attendanceRate,
        averageScore,
        homeroomTeacher: classRow.class_teacher_id ? teacherByUserId.get(classRow.class_teacher_id) ?? null : null
      } satisfies ClassSnapshot;
    })
    .sort((left, right) => left.classLabel.localeCompare(right.classLabel, undefined, { numeric: true, sensitivity: 'base' }));
}

export async function fetchSchoolInsightDatasets(admin: SupabaseClient<Database>, schoolId: string): Promise<InsightDatasets> {
  const attendanceStart = new Date();
  attendanceStart.setDate(attendanceStart.getDate() - ATTENDANCE_LOOKBACK_DAYS);

  const resultStart = new Date();
  resultStart.setDate(resultStart.getDate() - RESULT_LOOKBACK_DAYS);

  const [
    studentsResult,
    teachersResult,
    classesResult,
    subjectsResult,
    attendanceResult,
    resultsResult,
    feesResult,
    usersResult,
    noticesResult
  ] = await Promise.all([
    admin.from('students').select(insightStudentSelect).eq('school_id', schoolId).order('full_name', { ascending: true }),
    admin.from('teachers').select(insightTeacherSelect).eq('school_id', schoolId).order('full_name', { ascending: true }),
    admin.from('classes').select(insightClassSelect).eq('school_id', schoolId).order('grade', { ascending: true }),
    admin.from('subjects').select(insightSubjectSelect).eq('school_id', schoolId).order('name', { ascending: true }),
    admin
      .from('attendance')
      .select(insightAttendanceSelect)
      .eq('school_id', schoolId)
      .gte('date', attendanceStart.toISOString().slice(0, 10))
      .order('date', { ascending: true }),
    admin
      .from('results')
      .select(insightResultSelect)
      .eq('school_id', schoolId)
      .gte('created_at', resultStart.toISOString())
      .order('created_at', { ascending: false }),
    admin.from('fees').select(insightFeeSelect).eq('school_id', schoolId).order('created_at', { ascending: false }),
    admin
      .from('users')
      .select('id, full_name, phone, role, is_active')
      .eq('school_id', schoolId),
    admin
      .from('notices')
      .select('id, title, target_role, created_at, is_pinned')
      .eq('school_id', schoolId)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(8)
  ]);

  return {
    students: unwrapRows('students', studentsResult),
    teachers: unwrapRows('teachers', teachersResult),
    classes: sortClasses(unwrapRows('classes', classesResult)),
    subjects: unwrapRows('subjects', subjectsResult),
    attendance: unwrapRows('attendance', attendanceResult),
    results: unwrapRows('results', resultsResult),
    fees: unwrapRows('fees', feesResult),
    users: unwrapRows('users', usersResult) as InsightDatasets['users'],
    notices: unwrapRows('notices', noticesResult) as InsightDatasets['notices']
  } satisfies InsightDatasets;
}

export function buildSchoolOverview(data: InsightDatasets): SchoolOverview {
  const studentRecords = buildStudentManagementRecords(data);
  const teacherRecords = buildTeacherManagementRecords(data);
  const attendanceTrend = buildAttendanceTrend(data.attendance);
  const gradeDistribution = buildGradeDistribution(data.students);
  const feeStatusBreakdown = buildFeeStatusBreakdown(data.fees);
  const classSnapshots = buildClassSnapshots(data.classes, studentRecords, teacherRecords);
  const averageScore =
    data.results.length > 0
      ? (() => {
          const totalObtained = data.results.reduce((sum, row) => sum + Number(row.marks_obtained), 0);
          const totalFullMarks = data.results.reduce((sum, row) => sum + Number(row.full_marks), 0);
          return totalFullMarks > 0 ? round((totalObtained / totalFullMarks) * 100, 1) : null;
        })()
      : null;
  const today = new Date().toISOString().slice(0, 10);
  const outstandingBalance = round(
    data.fees.filter((row) => row.status !== 'paid').reduce((sum, row) => sum + Number(row.amount), 0),
    2
  );
  const riskDistribution = studentRecords.reduce<Record<'low' | 'medium' | 'high', number>>(
    (current, student) => {
      current[student.riskLevel] += 1;
      return current;
    },
    { low: 0, medium: 0, high: 0 }
  );

  return {
    totals: {
      students: data.students.length,
      activeStudents: data.students.filter((student) => student.is_active).length,
      teachers: data.teachers.length,
      activeTeachers: data.teachers.filter((teacher) => teacher.status === 'active').length,
      classes: data.classes.length,
      subjects: data.subjects.length,
      notices: data.notices.length,
      parentsLinked: studentRecords.filter((student) => Boolean(student.parentName)).length,
      outstandingBalance,
      overdueFeeRecords: data.fees.filter((fee) => fee.status !== 'paid' && fee.due_date && fee.due_date < today).length,
      dueToday: data.fees.filter((fee) => fee.status !== 'paid' && fee.due_date === today).length
    },
    todayAttendanceRate: attendanceTrend.at(-1)?.attendanceRate ?? 0,
    averageScore,
    riskDistribution,
    attendanceTrend,
    gradeDistribution,
    feeStatusBreakdown,
    topStudents: [...studentRecords]
      .filter((student) => student.averageScore !== null)
      .sort((left, right) => {
        const scoreDelta = (right.averageScore ?? 0) - (left.averageScore ?? 0);
        if (scoreDelta !== 0) {
          return scoreDelta;
        }
        return right.attendanceRate - left.attendanceRate;
      })
      .slice(0, 5),
    atRiskStudents: [...studentRecords].sort(compareRisk).slice(0, 6),
    teacherWorkloads: [...teacherRecords].sort(compareTeacherWorkload).slice(0, 6),
    classSnapshots,
    recentNotices: data.notices
  };
}

function buildCompactSchoolOverview(overview: SchoolOverview): SchoolOverview {
  return {
    ...overview,
    attendanceTrend: overview.attendanceTrend.slice(-7),
    topStudents: overview.topStudents.slice(0, 3),
    atRiskStudents: overview.atRiskStudents.slice(0, 3),
    teacherWorkloads: overview.teacherWorkloads.slice(0, 3),
    classSnapshots: overview.classSnapshots.slice(0, 4),
    recentNotices: overview.recentNotices.slice(0, 3)
  };
}

export function buildDashboardInsightsPayload(
  data: InsightDatasets,
  options?: { detail?: 'compact' | 'full' }
): DashboardInsightsPayload {
  const overview = buildSchoolOverview(data);

  return {
    overview: options?.detail === 'full' ? overview : buildCompactSchoolOverview(overview)
  };
}

export function buildStudentManagementPayload(data: InsightDatasets): StudentManagementPayload {
  const students = buildStudentManagementRecords(data);
  const studentsWithAttendance = students.filter((student) => student.attendanceTotal > 0);
  const studentsWithResults = students.filter((student) => student.averageScore !== null);
  const classes = [...data.classes]
    .sort((left, right) => {
      const yearDelta = right.academic_year.localeCompare(left.academic_year, undefined, { sensitivity: 'base' });
      if (yearDelta !== 0) {
        return yearDelta;
      }

      const gradeDelta = left.grade.localeCompare(right.grade, undefined, { numeric: true, sensitivity: 'base' });
      if (gradeDelta !== 0) {
        return gradeDelta;
      }

      return (left.section ?? '').localeCompare(right.section ?? '', undefined, { sensitivity: 'base' });
    })
    .map((classRow) => ({
      id: classRow.id,
      label: formatClassWithYear(classRow.grade, classRow.section, classRow.academic_year),
      grade: classRow.grade,
      section: classRow.section,
      academicYear: classRow.academic_year
    }));
  const academicYears = Array.from(new Set(data.classes.map((classRow) => classRow.academic_year))).sort((a, b) =>
    b.localeCompare(a, undefined, { sensitivity: 'base' })
  );

  return {
    students,
    classes,
    academicYears,
    summary: {
      totalStudents: students.length,
      activeStudents: students.filter((student) => student.is_active).length,
      linkedParents: students.filter((student) => Boolean(student.parentName)).length,
      highRiskStudents: students.filter((student) => student.riskLevel === 'high').length,
      mediumRiskStudents: students.filter((student) => student.riskLevel === 'medium').length,
      averageAttendance:
        studentsWithAttendance.length > 0
          ? round(
              studentsWithAttendance.reduce((sum, student) => sum + student.attendanceRate, 0) / studentsWithAttendance.length,
              1
            )
          : 0,
      averageScore:
        studentsWithResults.length > 0
          ? round(
              studentsWithResults.reduce((sum, student) => sum + (student.averageScore ?? 0), 0) / studentsWithResults.length,
              1
            )
          : null,
      outstandingBalance: round(
        students.reduce((sum, student) => sum + student.outstandingBalance, 0),
        2
      )
    }
  };
}

export function buildTeacherManagementPayload(data: InsightDatasets): TeacherManagementPayload {
  const teachers = buildTeacherManagementRecords(data);

  return {
    teachers,
    summary: {
      totalTeachers: teachers.length,
      activeTeachers: teachers.filter((teacher) => teacher.status === 'active').length,
      linkedAccounts: teachers.filter((teacher) => Boolean(teacher.linkedAccountName)).length,
      overloadedTeachers: teachers.filter((teacher) => teacher.workloadLevel === 'overloaded').length,
      averageStudentLoad:
        teachers.length > 0 ? round(teachers.reduce((sum, teacher) => sum + teacher.studentLoad, 0) / teachers.length, 1) : 0
    },
    availableSubjects: data.subjects.map((subject) => ({
      id: subject.id,
      label: subject.name
    })),
    availableClasses: data.classes.map((classRow) => ({
      id: classRow.id,
      label: formatClassLabel(classRow.grade, classRow.section)
    }))
  };
}

export function createAIContextSummary(overview: SchoolOverview) {
  return JSON.stringify(
    {
      totals: overview.totals,
      todayAttendanceRate: overview.todayAttendanceRate,
      averageScore: overview.averageScore,
      riskDistribution: overview.riskDistribution,
      attendanceTrend: overview.attendanceTrend.slice(-7),
      atRiskStudents: overview.atRiskStudents.slice(0, 6).map((student) => ({
        studentCode: student.student_code,
        name: student.full_name,
        class: student.classLabel,
        attendanceRate: student.attendanceRate,
        averageScore: student.averageScore,
        outstandingBalance: student.outstandingBalance,
        flags: student.flags
      })),
      teacherWorkloads: overview.teacherWorkloads.slice(0, 6).map((teacher) => ({
        employeeId: teacher.employee_id,
        name: teacher.full_name,
        workloadLevel: teacher.workloadLevel,
        classCount: teacher.classCount,
        studentLoad: teacher.studentLoad,
        subjects: teacher.subjects
      })),
      classSnapshots: overview.classSnapshots.slice(0, 8),
      recentNotices: overview.recentNotices.slice(0, 5)
    },
    null,
    2
  );
}
