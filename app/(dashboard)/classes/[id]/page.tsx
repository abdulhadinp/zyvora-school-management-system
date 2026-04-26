'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Loader2,
  School,
  ShieldCheck,
  Users
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type ClassRow = Database['public']['Tables']['classes']['Row'];
type StudentRow = Database['public']['Tables']['students']['Row'];
type SubjectRow = Database['public']['Tables']['subjects']['Row'];
type TimetableRow = Database['public']['Tables']['timetable']['Row'];
type AttendanceRow = Database['public']['Tables']['attendance']['Row'];
type ResultRow = Database['public']['Tables']['results']['Row'];
type UserRow = Database['public']['Tables']['users']['Row'];

type ResultWithRelations = ResultRow & {
  students?: Pick<StudentRow, 'full_name' | 'grade' | 'section'> | null;
  exams?: { name?: string | null; academic_year?: string | null } | null;
  subjects?: Pick<SubjectRow, 'name' | 'code'> | null;
};

type ClassDetailPayload = {
  class?: ClassRow;
  teacher?: Pick<UserRow, 'id' | 'full_name' | 'phone' | 'avatar_url'> | null;
  students?: StudentRow[];
  subjects?: SubjectRow[];
  timetable?: TimetableRow[];
  attendance?: AttendanceRow[];
  results?: ResultWithRelations[];
  error?: string;
};

const dayLabels: Record<number, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat'
};

function StatCard({ title, value, icon: Icon }: { title: string; value: string; icon: typeof BookOpen }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
        </div>
        <div className="rounded-2xl bg-white p-3 text-brand-700 shadow-sm">
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export default function ClassDetailPage() {
  const params = useParams<{ id: string }>();
  const classId = params.id;

  const [classRow, setClassRow] = useState<ClassRow | null>(null);
  const [teacher, setTeacher] = useState<ClassDetailPayload['teacher']>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [timetable, setTimetable] = useState<TimetableRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [results, setResults] = useState<ResultWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [promoting, setPromoting] = useState(false);

  useEffect(() => {
    const loadClass = async () => {
      if (!classId) {
        setLoading(false);
        return;
      }

      setLoading(true);

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';
      const response = await fetch(`/api/school/records?resource=class-detail&classId=${classId}`, {
        method: 'GET',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        cache: 'no-store'
      });

      const payload = (await response.json()) as ClassDetailPayload;

      if (!response.ok || !payload.class) {
        toast.error(payload.error ?? 'Class not found.');
        setLoading(false);
        return;
      }

      setClassRow(payload.class);
      setTeacher(payload.teacher ?? null);
      setStudents(payload.students ?? []);
      setSubjects(payload.subjects ?? []);
      setTimetable(payload.timetable ?? []);
      setAttendance(payload.attendance ?? []);
      setResults(payload.results ?? []);
      setLoading(false);
    };

    void loadClass();
  }, [classId]);

  const classLabel = useMemo(() => {
    if (!classRow) {
      return '';
    }

    return `${classRow.grade}${classRow.section ? `-${classRow.section}` : ''}`;
  }, [classRow]);

  const attendanceSummary = useMemo(() => {
    const total = attendance.length;
    const present = attendance.filter((record) => record.status === 'present').length;
    const absent = attendance.filter((record) => record.status === 'absent').length;
    const late = attendance.filter((record) => record.status === 'late').length;

    return { total, present, absent, late };
  }, [attendance]);

  const resultSummary = useMemo(() => {
    const totalRecords = results.length;
    const totalObtained = results.reduce((sum, record) => sum + Number(record.marks_obtained), 0);
    const totalFullMarks = results.reduce((sum, record) => sum + Number(record.full_marks), 0);
    const average = totalFullMarks > 0 ? Number(((totalObtained / totalFullMarks) * 100).toFixed(2)) : 0;

    return { totalRecords, totalObtained, totalFullMarks, average };
  }, [results]);

  const nextGrade = useMemo(() => {
    const parsed = Number(classRow?.grade ?? '');

    if (!Number.isFinite(parsed)) {
      return null;
    }

    return String(parsed + 1);
  }, [classRow?.grade]);

  const occupancy = useMemo(() => {
    if (!classRow) {
      return { count: students.length, capacity: 0, usage: 0, warning: false };
    }

    const capacity = classRow.class_capacity;
    const usage = capacity > 0 ? Math.round((students.length / capacity) * 100) : 0;
    return {
      count: students.length,
      capacity,
      usage,
      warning: usage >= classRow.warning_threshold_percent
    };
  }, [classRow, students.length]);

  const promoteClass = async () => {
    if (!classRow || !nextGrade) {
      toast.error('This class cannot be promoted automatically.');
      return;
    }

    const confirmed = window.confirm(`Promote class ${classLabel} to grade ${nextGrade}?`);
    if (!confirmed) {
      return;
    }

    setPromoting(true);

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const response = await fetch('/api/school/class-actions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        action: 'promote-class',
        classId: classRow.id
      })
    });

    const payload = (await response.json()) as { ok?: boolean; promotedCount?: number; nextGrade?: string; nextAcademicYear?: string; error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to promote class.');
      setPromoting(false);
      return;
    }

    toast.success(`Promoted ${payload.promotedCount ?? 0} students to grade ${payload.nextGrade ?? nextGrade}.`);
    setPromoting(false);
    window.location.reload();
  };

  if (loading) {
    return (
      <div className="rounded-[2rem] border border-slate-200 bg-white p-10 text-center shadow-soft">
        <div className="inline-flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading class detail...
        </div>
      </div>
    );
  }

  if (!classRow) {
    return (
      <div className="rounded-[2rem] border border-slate-200 bg-white p-10 shadow-soft">
        <p className="text-sm text-slate-600">Class not found.</p>
        <Link href="/classes" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-600">
          <ArrowLeft className="h-4 w-4" />
          Back to classes
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft lg:p-8">
        <Link href="/classes" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-600 transition hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" />
          Back to classes
        </Link>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <School className="h-4 w-4" />
              Class Workspace
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight text-slate-950">Class {classLabel}</h1>
            <p className="mt-3 text-slate-600">
              Academic year {classRow.academic_year} • {students.length} students • {subjects.length} subjects
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                Teacher: {teacher?.full_name ?? classRow.class_teacher_id ?? 'Not assigned'}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {attendanceSummary.total} attendance records
              </span>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${occupancy.warning ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                Capacity {occupancy.count}/{occupancy.capacity} ({occupancy.usage}%)
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <StatCard title="Students" value={String(students.length)} icon={Users} />
            <StatCard title="Subjects" value={String(subjects.length)} icon={BookOpen} />
            <StatCard title="Attendance" value={String(attendanceSummary.total)} icon={ShieldCheck} />
            <StatCard title="Results" value={String(resultSummary.totalRecords)} icon={CalendarDays} />
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft xl:col-span-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Roster</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Students in this class</h2>
            </div>
            <Link href={`/students?classFilter=${encodeURIComponent(classRow.id)}&academicYearFilter=${encodeURIComponent(classRow.academic_year)}`} className="text-sm font-semibold text-brand-600 hover:text-brand-700">
              Open students
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Student</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Roll No</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((student) => (
                  <tr key={student.id}>
                    <td className="py-2 text-sm font-semibold text-slate-900">
                      <Link href={`/students/${student.id}`} className="transition hover:text-brand-700">
                        {student.full_name}
                      </Link>
                    </td>
                    <td className="py-2 text-sm text-slate-600">{student.roll_no ?? '-'}</td>
                    <td className="py-2 text-sm text-slate-600">{student.is_active ? 'Active' : 'Inactive'}</td>
                  </tr>
                ))}
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-3 text-sm text-slate-500">
                      No students mapped to this class yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Promotion</p>
          <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Advance this class</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Promote students into the next grade after the academic cycle is complete.
          </p>

          <button
            type="button"
            onClick={promoteClass}
            disabled={promoting || !nextGrade}
            className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {promoting ? 'Promoting...' : nextGrade ? `Promote to grade ${nextGrade}` : 'Cannot promote'}
          </button>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            This keeps the class workspace aligned with the annual promotion flow.
          </div>

          {occupancy.warning ? (
            <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="inline-flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Capacity warning triggered
              </p>
              <p className="mt-1">Occupancy is {occupancy.usage}% and crossed the configured threshold of {classRow.warning_threshold_percent}%.</p>
              <Link href="/classes" className="mt-2 inline-flex text-xs font-semibold text-amber-900 underline">
                Adjust capacity settings in class management
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft xl:col-span-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Report Card</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Academic performance summary</h2>
            </div>
            <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
              Average {resultSummary.average}%
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Result Records" value={String(resultSummary.totalRecords)} icon={BookOpen} />
            <StatCard title="Total Obtained" value={resultSummary.totalObtained.toFixed(0)} icon={ShieldCheck} />
            <StatCard title="Total Full Marks" value={resultSummary.totalFullMarks.toFixed(0)} icon={CalendarDays} />
            <StatCard title="Average" value={`${resultSummary.average}%`} icon={Users} />
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Exam</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Student</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Subject</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Marks</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.slice(0, 12).map((record) => {
                  const percentage = record.full_marks > 0 ? ((record.marks_obtained / record.full_marks) * 100).toFixed(2) : '0.00';

                  return (
                    <tr key={record.id}>
                      <td className="py-2 text-sm text-slate-700">{record.exams?.name ?? record.exam_id}</td>
                      <td className="py-2 text-sm text-slate-700">{record.students?.full_name ?? record.student_id}</td>
                      <td className="py-2 text-sm text-slate-700">{record.subjects?.name ?? record.subject_id}</td>
                      <td className="py-2 text-sm text-slate-700">
                        {record.marks_obtained}/{record.full_marks} ({percentage}%)
                      </td>
                      <td className="py-2 text-sm text-slate-700">{record.grade ?? '-'}</td>
                    </tr>
                  );
                })}
                {results.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-3 text-sm text-slate-500">
                      No results recorded for this class yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Mark Entry</p>
          <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Open class marks</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Jump straight into result entry for this class and keep marks tied to the exact grade and section.
          </p>

          <Link
            href={`/results?grade=${encodeURIComponent(classRow.grade)}&section=${encodeURIComponent(classRow.section ?? 'all')}`}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            Open marks entry
          </Link>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            Report cards summarize exam results by class while keeping RLS in place.
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Subjects</p>
          <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Assigned subjects</h2>
          <div className="mt-4 space-y-3">
            {subjects.map((subject) => (
              <div key={subject.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-semibold text-slate-900">{subject.name}</p>
                <p className="mt-1 text-sm text-slate-600">Code: {subject.code ?? 'N/A'}</p>
              </div>
            ))}
            {subjects.length === 0 ? <p className="text-sm text-slate-500">No subjects mapped yet.</p> : null}
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft xl:col-span-2">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Timetable</p>
          <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Weekly schedule</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Day</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Subject</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Teacher</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {timetable.map((slot) => (
                  <tr key={slot.id}>
                    <td className="py-2 text-sm text-slate-700">{dayLabels[slot.day_of_week ?? 0] ?? 'Day'}</td>
                    <td className="py-2 text-sm text-slate-700">{slot.subject_id ?? '-'}</td>
                    <td className="py-2 text-sm text-slate-700">{slot.teacher_id ?? '-'}</td>
                    <td className="py-2 text-sm text-slate-700">{slot.start_time ?? '-'} - {slot.end_time ?? '-'}</td>
                  </tr>
                ))}
                {timetable.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-3 text-sm text-slate-500">
                      No timetable slots defined for this class.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft xl:col-span-2">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Attendance</p>
          <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Attendance snapshot</h2>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Present" value={String(attendanceSummary.present)} icon={ShieldCheck} />
            <StatCard title="Absent" value={String(attendanceSummary.absent)} icon={Users} />
            <StatCard title="Late" value={String(attendanceSummary.late)} icon={CalendarDays} />
            <StatCard title="Total" value={String(attendanceSummary.total)} icon={BookOpen} />
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Student</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Date</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.slice(0, 10).map((record) => (
                  <tr key={record.id}>
                    <td className="py-2 text-sm text-slate-700">{record.student_id}</td>
                    <td className="py-2 text-sm text-slate-700">{record.date}</td>
                    <td className="py-2 text-sm text-slate-700">{record.status}</td>
                  </tr>
                ))}
                {attendance.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-3 text-sm text-slate-500">
                      No attendance records available.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Navigation</p>
          <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Next steps</h2>
          <div className="mt-4 space-y-3 text-sm">
            <Link href={`/results?grade=${encodeURIComponent(classRow.grade)}&section=${encodeURIComponent(classRow.section ?? 'all')}`} className="block rounded-2xl border border-slate-200 bg-slate-50 p-4 font-semibold text-brand-700 transition hover:border-brand-200 hover:bg-white">
              Open marks entry for this class
            </Link>
            <Link href={`/students?gradeFilter=${encodeURIComponent(classRow.grade)}&sectionFilter=${encodeURIComponent(classRow.section ?? 'all')}`} className="block rounded-2xl border border-slate-200 bg-slate-50 p-4 font-semibold text-brand-700 transition hover:border-brand-200 hover:bg-white">
              Review class students
            </Link>
            <Link href="/classes" className="block rounded-2xl border border-slate-200 bg-slate-50 p-4 font-semibold text-brand-700 transition hover:border-brand-200 hover:bg-white">
              Return to class list
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}