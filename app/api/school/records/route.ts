import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSchoolRoles } from '@/lib/school/auth';
import { sortClasses } from '@/lib/school/sort';
import type { Database } from '@/types/database.types';

type ResultRow = Database['public']['Tables']['results']['Row'];
type StudentRow = Database['public']['Tables']['students']['Row'];
type ClassRow = Database['public']['Tables']['classes']['Row'];

const studentSelect = 'id, school_id, full_name, grade, section, academic_year, class_id, parent_id, student_code, dob, gender, blood_group, email, phone, address, transport_route, emergency_contact_name, emergency_contact_phone, admission_date, medical_notes, notes, is_active, created_at';
const classSelect = 'id, school_id, grade, section, academic_year, class_teacher_id, class_capacity, warning_threshold_percent, created_at';
const teacherSelect = 'id, school_id, full_name, phone, email, gender, specialization, classes_assigned, subjects, user_id, is_active, created_at';
const subjectSelect = 'id, school_id, name, code, grade, created_at';
const attendanceSelect = 'id, school_id, student_id, class_id, date, status, created_at';
const resultSelect = 'id, school_id, student_id, exam_id, subject_id, marks_obtained, full_marks, created_at';
const feeSelect = 'id, school_id, student_id, amount, status, due_date, paid_at, created_at';
const noticeSelect = 'id, school_id, title, target_role, content, created_at, is_pinned';
const examSelect = 'id, school_id, name, academic_year, term, created_at';
const timetableSelect = 'id, school_id, class_id, subject_id, teacher_id, day_of_week, period_number, start_time, end_time, room, created_at';

const resourceSchema = z.enum([
  'students',
  'student-detail',
  'class-detail',
  'teachers',
  'classes',
  'subjects',
  'attendance',
  'exams',
  'results',
  'timetable',
  'fees',
  'notices'
]);

export async function GET(request: Request) {
  try {
    const guard = await requireSchoolRoles(request);

    if ('error' in guard) {
      return guard.error;
    }

    const { admin, schoolId } = guard;
    const url = new URL(request.url);
    const resource = resourceSchema.safeParse(url.searchParams.get('resource'));
    const pageRaw = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
    const pageSizeRaw = Number.parseInt(url.searchParams.get('pageSize') ?? '0', 10);
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const pageSize = Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? Math.min(pageSizeRaw, 200) : 0;

    const withPagination = <T,>(rows: T[]) => {
      if (!pageSize) {
        return { rows };
      }

      const totalItems = rows.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * pageSize;
      const end = start + pageSize;

      return {
        rows: rows.slice(start, end),
        pagination: {
          page: safePage,
          pageSize,
          totalItems,
          totalPages,
          hasNextPage: safePage < totalPages,
          hasPreviousPage: safePage > 1
        }
      };
    };

    if (!resource.success) {
      return NextResponse.json({ error: 'Invalid resource' }, { status: 400 });
    }

    switch (resource.data) {
    case 'students': {
      const classId = url.searchParams.get('classId');
      const academicYear = url.searchParams.get('academicYear');

      let query = admin.from('students').select(studentSelect).eq('school_id', schoolId);

      if (classId) {
        query = query.eq('class_id', classId);
      }

      if (academicYear) {
        query = query.eq('academic_year', academicYear);
      }

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json(withPagination(data ?? []));
    }
    case 'student-detail': {
      const studentId = url.searchParams.get('studentId');

      if (!studentId) {
        return NextResponse.json({ error: 'studentId is required' }, { status: 400 });
      }

      const { data: studentData, error: studentError } = await admin
        .from('students')
        .select(studentSelect)
        .eq('id', studentId)
        .eq('school_id', schoolId)
        .maybeSingle();
      const student = (studentData ?? null) as StudentRow | null;

      if (studentError || !student) {
        return NextResponse.json({ error: studentError?.message ?? 'Student not found' }, { status: 404 });
      }

      const [attendanceResult, resultsResult, feesResult, parentResult] = await Promise.all([
        admin
          .from('attendance')
          .select(attendanceSelect)
          .eq('student_id', studentId)
          .eq('school_id', schoolId)
          .order('date', { ascending: false })
          .limit(120),
        admin
          .from('results')
          .select(`${resultSelect}, exams(name, academic_year), subjects(name, code)`)
          .eq('student_id', studentId)
          .eq('school_id', schoolId)
          .order('created_at', { ascending: false })
          .limit(50),
        admin
          .from('fees')
          .select(feeSelect)
          .eq('student_id', studentId)
          .eq('school_id', schoolId)
          .order('created_at', { ascending: false })
          .limit(50),
        student.parent_id
          ? admin
              .from('users')
              .select('id, full_name, phone, role, is_active')
              .eq('id', student.parent_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null })
      ]);

      return NextResponse.json({
        student,
        parent: parentResult.data ?? null,
        attendance: attendanceResult.data ?? [],
        results: resultsResult.data ?? [],
        fees: feesResult.data ?? []
      });
    }
    case 'class-detail': {
      const classId = url.searchParams.get('classId');

      if (!classId) {
        return NextResponse.json({ error: 'classId is required' }, { status: 400 });
      }

      const { data: classDataRaw, error: classError } = await admin
        .from('classes')
        .select(classSelect)
        .eq('id', classId)
        .eq('school_id', schoolId)
        .maybeSingle();
      const classData = (classDataRaw ?? null) as ClassRow | null;

      if (classError || !classData) {
        return NextResponse.json({ error: classError?.message ?? 'Class not found' }, { status: 404 });
      }

      const studentQuery = admin
        .from('students')
        .select(studentSelect)
        .eq('school_id', schoolId)
        .eq('class_id', classId)
        .order('full_name', { ascending: true });

      const [studentData, subjectData, timetableData, attendanceData, teacherData] = await Promise.all([
        studentQuery,
        admin.from('subjects').select(subjectSelect).eq('school_id', schoolId).eq('grade', classData.grade).order('name', { ascending: true }),
        admin
          .from('timetable')
          .select(`${timetableSelect}, subjects(name, code), teachers(full_name)`)
          .eq('school_id', schoolId)
          .eq('class_id', classId)
          .order('day_of_week', { ascending: true })
          .order('period_number', { ascending: true }),
        admin
          .from('attendance')
          .select(`id, school_id, student_id, class_id, date, status, created_at, students(full_name, grade, section)`)
          .eq('school_id', schoolId)
          .eq('class_id', classId)
          .order('date', { ascending: false })
          .limit(120),
        classData.class_teacher_id
          ? admin.from('users').select('id, full_name, phone, avatar_url').eq('id', classData.class_teacher_id).maybeSingle()
          : Promise.resolve({ data: null, error: null })
      ]);

      const students = (studentData.data ?? []) as StudentRow[];
      const studentIds = students.map((student) => student.id);
      const resultsResponse =
        studentIds.length > 0
          ? await admin
              .from('results')
              .select(`${resultSelect}, students(full_name, grade, section), exams(name, academic_year), subjects(name, code)`)
              .eq('school_id', schoolId)
              .in('student_id', studentIds)
              .order('created_at', { ascending: false })
              .limit(200)
          : ({ data: [], error: null } as { data: ResultRow[]; error: null });

      return NextResponse.json({
        class: classData,
        teacher: teacherData?.data ?? null,
        students,
        subjects: subjectData.data ?? [],
        timetable: timetableData.data ?? [],
        attendance: attendanceData.data ?? [],
        results: resultsResponse.data ?? []
      });
    }
    case 'teachers': {
      const { data, error } = await admin
        .from('teachers')
        .select(teacherSelect)
        .eq('school_id', schoolId)
        .order('created_at', { ascending: false });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json(withPagination(data ?? []));
    }
    case 'classes': {
      const { data, error } = await admin
        .from('classes')
        .select(classSelect)
        .eq('school_id', schoolId)
        .order('created_at', { ascending: false });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      const sortedClasses = sortClasses(data ?? []);
      return NextResponse.json({ rows: sortedClasses });
    }
    case 'subjects': {
      const { data, error } = await admin
        .from('subjects')
        .select('*')
        .eq('school_id', schoolId)
        .order('created_at', { ascending: false });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json({ rows: data ?? [] });
    }
    case 'attendance': {
      const [attendanceData, studentData, classData] = await Promise.all([
        admin
          .from('attendance')
          .select('*, students(full_name, grade, section), classes(grade, section)')
          .eq('school_id', schoolId)
          .order('date', { ascending: false })
          .limit(100),
        admin.from('students').select(studentSelect).eq('school_id', schoolId).order('full_name', { ascending: true }),
        admin.from('classes').select(classSelect).eq('school_id', schoolId).order('grade', { ascending: true })
      ]);

      if (attendanceData.error) {
        return NextResponse.json({ error: attendanceData.error.message }, { status: 400 });
      }

      if (studentData.error) {
        return NextResponse.json({ error: studentData.error.message }, { status: 400 });
      }

      if (classData.error) {
        return NextResponse.json({ error: classData.error.message }, { status: 400 });
      }

      return NextResponse.json({
        rows: attendanceData.data ?? [],
        students: studentData.data ?? [],
        classes: classData.data ?? []
      });
    }
    case 'exams': {
      const { data, error } = await admin
        .from('exams')
        .select(examSelect)
        .eq('school_id', schoolId)
        .order('created_at', { ascending: false });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json({ rows: data ?? [] });
    }
    case 'results': {
      const [resultData, studentData, examData, subjectData] = await Promise.all([
        admin
          .from('results')
          .select('*, students(full_name, grade, section), exams(name, academic_year), subjects(name, code)')
          .eq('school_id', schoolId)
          .order('created_at', { ascending: false })
          .limit(120),
        admin.from('students').select(studentSelect).eq('school_id', schoolId).order('full_name', { ascending: true }),
        admin.from('exams').select(examSelect).eq('school_id', schoolId).order('created_at', { ascending: false }),
        admin.from('subjects').select(subjectSelect).eq('school_id', schoolId).order('name', { ascending: true })
      ]);

      if (resultData.error) {
        return NextResponse.json({ error: resultData.error.message }, { status: 400 });
      }

      if (studentData.error) {
        return NextResponse.json({ error: studentData.error.message }, { status: 400 });
      }

      if (examData.error) {
        return NextResponse.json({ error: examData.error.message }, { status: 400 });
      }

      if (subjectData.error) {
        return NextResponse.json({ error: subjectData.error.message }, { status: 400 });
      }

      return NextResponse.json({
        rows: resultData.data ?? [],
        students: studentData.data ?? [],
        exams: examData.data ?? [],
        subjects: subjectData.data ?? []
      });
    }
    case 'timetable': {
      const [timetableData, classData, subjectData, teacherData] = await Promise.all([
        admin
          .from('timetable')
          .select(timetableSelect)
          .eq('school_id', schoolId)
          .order('day_of_week', { ascending: true })
          .order('period_number', { ascending: true }),
        admin.from('classes').select(classSelect).eq('school_id', schoolId).order('grade', { ascending: true }),
        admin.from('subjects').select(subjectSelect).eq('school_id', schoolId).order('name', { ascending: true }),
        admin.from('teachers').select(teacherSelect).eq('school_id', schoolId).order('full_name', { ascending: true })
      ]);

      if (timetableData.error) {
        return NextResponse.json({ error: timetableData.error.message }, { status: 400 });
      }

      if (classData.error) {
        return NextResponse.json({ error: classData.error.message }, { status: 400 });
      }

      if (subjectData.error) {
        return NextResponse.json({ error: subjectData.error.message }, { status: 400 });
      }

      if (teacherData.error) {
        return NextResponse.json({ error: teacherData.error.message }, { status: 400 });
      }

      return NextResponse.json({
        rows: timetableData.data ?? [],
        classes: classData.data ?? [],
        subjects: subjectData.data ?? [],
        teachers: teacherData.data ?? []
      });
    }
    case 'fees': {
      const [feeData, studentData] = await Promise.all([
        admin.from('fees').select(feeSelect).eq('school_id', schoolId).order('created_at', { ascending: false }),
        admin.from('students').select(studentSelect).eq('school_id', schoolId).order('full_name', { ascending: true })
      ]);

      if (feeData.error) {
        return NextResponse.json({ error: feeData.error.message }, { status: 400 });
      }

      if (studentData.error) {
        return NextResponse.json({ error: studentData.error.message }, { status: 400 });
      }

      return NextResponse.json({ rows: feeData.data ?? [], students: studentData.data ?? [] });
    }
    case 'notices': {
      const { data, error } = await admin
        .from('notices')
        .select(noticeSelect)
        .eq('school_id', schoolId)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json({ rows: data ?? [] });
    }
    default:
      return NextResponse.json({ error: 'Unsupported resource' }, { status: 400 });
    }
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error('API Error in records route:', error.message, error.stack);
    return NextResponse.json(
      { error: 'Internal server error', details: error.message },
      { status: 500 }
    );
  }
}
