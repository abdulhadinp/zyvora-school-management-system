'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  CircleDollarSign,
  Loader2,
  MapPin,
  Phone,
  ShieldCheck,
  UserRound
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { formatSchoolDate } from '@/lib/school/date';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type StudentRow = Database['public']['Tables']['students']['Row'];
type AttendanceRow = Database['public']['Tables']['attendance']['Row'];
type FeeRow = Database['public']['Tables']['fees']['Row'];
type ParentRow = Pick<Database['public']['Tables']['users']['Row'], 'id' | 'full_name' | 'phone' | 'role' | 'is_active'>;
type ResultRow = Database['public']['Tables']['results']['Row'] & {
  exams?: { name: string; academic_year: string } | null;
  subjects?: { name: string; code: string | null } | null;
};

export default function StudentDetailPage() {
  const { school } = useAuth();
  const params = useParams<{ id: string }>();
  const studentId = params.id;
  const dateFormat = school?.date_format ?? 'ad';

  const [student, setStudent] = useState<StudentRow | null>(null);
  const [parent, setParent] = useState<ParentRow | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [fees, setFees] = useState<FeeRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchDetails = useCallback(async () => {
    if (!studentId) {
      return;
    }

    setIsLoading(true);

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    try {
      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
      const payload = await fetchJsonWithCache<{
        student?: StudentRow;
        parent?: ParentRow | null;
        attendance?: AttendanceRow[];
        results?: ResultRow[];
        fees?: FeeRow[];
        error?: string;
      }>(`/api/school/records?resource=student-detail&studentId=${studentId}`, { method: 'GET', headers }, 15_000);

      if (!payload.student) {
        toast.error(payload.error ?? 'Student not found.');
        setIsLoading(false);
        return;
      }

      setStudent(payload.student);
      setParent(payload.parent ?? null);
      setAttendance(payload.attendance ?? []);
      setResults(payload.results ?? []);
      setFees(payload.fees ?? []);
      setIsLoading(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load student details.');
      setIsLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void fetchDetails();
  }, [fetchDetails]);

  const attendanceSummary = useMemo(() => {
    const total = attendance.length;
    const present = attendance.filter((record) => record.status === 'present').length;
    const absent = attendance.filter((record) => record.status === 'absent').length;
    const late = attendance.filter((record) => record.status === 'late').length;
    const excused = attendance.filter((record) => record.status === 'excused').length;
    const attendanceRate = total > 0 ? Math.round(((present + late + excused) / total) * 100) : 0;

    return { total, present, absent, late, excused, attendanceRate };
  }, [attendance]);

  const resultSummary = useMemo(() => {
    const totalSubjects = results.length;
    const totalObtained = results.reduce((sum, record) => sum + Number(record.marks_obtained), 0);
    const totalFullMarks = results.reduce((sum, record) => sum + Number(record.full_marks), 0);
    const percentage = totalFullMarks > 0 ? Number(((totalObtained / totalFullMarks) * 100).toFixed(2)) : 0;

    return { totalSubjects, totalObtained, totalFullMarks, percentage };
  }, [results]);

  const feeSummary = useMemo(() => {
    const totalRecords = fees.length;
    const paidCount = fees.filter((fee) => fee.status === 'paid').length;
    const unpaidCount = fees.filter((fee) => fee.status !== 'paid').length;
    const totalDue = fees.filter((fee) => fee.status !== 'paid').reduce((sum, fee) => sum + Number(fee.amount), 0);

    return { totalRecords, paidCount, unpaidCount, totalDue };
  }, [fees]);

  if (isLoading) {
    return (
      <div className="panel-surface p-10 text-center">
        <div className="inline-flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading student details...
        </div>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="panel-surface p-10">
        <p className="text-sm text-slate-600">Student not found.</p>
        <Link href="/students" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-600">
          <ArrowLeft className="h-4 w-4" />
          Back to students
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
        <Link href="/students" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-600 transition hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" />
          Back to students
        </Link>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <UserRound className="h-4 w-4" />
              Student 360 Profile
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight text-slate-950">{student.full_name}</h1>
            <p className="mt-3 text-slate-600">
              {student.student_code ?? student.roll_no ?? 'No code'} · Grade {student.grade}
              {student.section ? `-${student.section}` : ''} · {student.is_active ? 'Active' : 'Inactive'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {student.gender ? <Pill>{student.gender}</Pill> : null}
              {student.blood_group ? <Pill>Blood group: {student.blood_group}</Pill> : null}
              {student.transport_route ? <Pill>Transport: {student.transport_route}</Pill> : null}
              {student.admission_date ? <Pill>Admitted: {formatSchoolDate(student.admission_date, dateFormat)}</Pill> : null}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <SummaryCard title="Attendance" value={`${attendanceSummary.attendanceRate}%`} note={`${attendanceSummary.total} records`} icon={ShieldCheck} />
            <SummaryCard title="Average Score" value={`${resultSummary.percentage}%`} note={`${resultSummary.totalSubjects} result entries`} icon={BookOpen} />
            <SummaryCard title="Outstanding Fees" value={`NPR ${feeSummary.totalDue.toFixed(0)}`} note={`${feeSummary.unpaidCount} unpaid`} icon={CircleDollarSign} />
            <SummaryCard title="Recent Activity" value={`${attendance.length}`} note="attendance entries" icon={CalendarDays} />
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <InfoPanel title="Contact & Guardian">
          <div className="space-y-3 text-sm text-slate-700">
            <InfoRow icon={Phone} label="Student phone" value={student.phone ?? '-'} />
            <InfoRow icon={Phone} label="Student email" value={student.email ?? '-'} />
            <InfoRow icon={UserRound} label="Guardian" value={parent?.full_name ?? 'No parent linked'} />
            <InfoRow icon={Phone} label="Guardian phone" value={parent?.phone ?? student.emergency_contact_phone ?? '-'} />
            <InfoRow icon={UserRound} label="Emergency contact" value={student.emergency_contact_name ?? '-'} />
          </div>
        </InfoPanel>

        <InfoPanel title="Profile Details">
          <div className="space-y-3 text-sm text-slate-700">
            <InfoRow icon={CalendarDays} label="Date of birth" value={student.dob ? formatSchoolDate(student.dob, dateFormat) : '-'} />
            <InfoRow icon={CalendarDays} label="Admission date" value={student.admission_date ? formatSchoolDate(student.admission_date, dateFormat) : '-'} />
            <InfoRow icon={MapPin} label="Address" value={student.address ?? '-'} />
            <InfoRow icon={ShieldCheck} label="Medical notes" value={student.medical_notes ?? '-'} />
          </div>
        </InfoPanel>

        <InfoPanel title="Operational Notes">
          <div className="space-y-3 text-sm text-slate-700">
            <p>{student.notes ?? 'No internal notes recorded.'}</p>
          </div>
        </InfoPanel>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="font-heading text-2xl font-semibold text-slate-950">Recent Attendance</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Date</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.slice(0, 12).map((record) => (
                  <tr key={record.id}>
                    <td className="py-2 text-sm text-slate-700">{formatSchoolDate(record.date, dateFormat)}</td>
                    <td className="py-2 text-sm">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{record.status}</span>
                    </td>
                  </tr>
                ))}
                {attendance.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="py-3 text-sm text-slate-500">
                      No attendance records found.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="font-heading text-2xl font-semibold text-slate-950">Recent Results</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Exam</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Subject</th>
                  <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Marks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.slice(0, 12).map((result) => (
                  <tr key={result.id}>
                    <td className="py-2 text-sm text-slate-700">{result.exams?.name ?? '-'}</td>
                    <td className="py-2 text-sm text-slate-700">{result.subjects?.name ?? '-'}</td>
                    <td className="py-2 text-sm text-slate-700">
                      {Number(result.marks_obtained).toFixed(1)} / {Number(result.full_marks).toFixed(1)} ({result.grade ?? '-'})
                    </td>
                  </tr>
                ))}
                {results.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-3 text-sm text-slate-500">
                      No result records found.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-soft">
        <h2 className="font-heading text-2xl font-semibold text-slate-950">Fee Records</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead>
              <tr>
                <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Type</th>
                <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Amount</th>
                <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Due Date</th>
                <th className="py-2 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fees.slice(0, 12).map((fee) => (
                <tr key={fee.id}>
                  <td className="py-2 text-sm text-slate-700">{fee.fee_type}</td>
                  <td className="py-2 text-sm text-slate-700">NPR {Number(fee.amount).toFixed(0)}</td>
                  <td className="py-2 text-sm text-slate-700">{fee.due_date ? formatSchoolDate(fee.due_date, dateFormat) : '-'}</td>
                  <td className="py-2 text-sm text-slate-700">{fee.status}</td>
                </tr>
              ))}
              {fees.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-3 text-sm text-slate-500">
                    No fee records found.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function SummaryCard({
  title,
  value,
  note,
  icon: Icon
}: {
  title: string;
  value: string;
  note: string;
  icon: typeof UserRound;
}) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200/70 bg-white/80 p-5 backdrop-blur">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">{title}</p>
          <p className="mt-3 font-heading text-3xl font-semibold text-slate-950">{value}</p>
          <p className="mt-2 text-sm text-slate-600">{note}</p>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-brand-700">
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

function InfoPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="panel-surface p-5">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">{title}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Phone;
  label: string;
  value: string;
}) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 text-brand-700">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{label}</p>
        <p className="text-sm text-slate-700">{value}</p>
      </div>
    </div>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{children}</span>;
}
