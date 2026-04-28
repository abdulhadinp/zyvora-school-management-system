'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  BookOpen,
  CircleDollarSign,
  GraduationCap,
  LayoutDashboard,
  ShieldCheck,
  TrendingUp,
  Users
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { formatSchoolDate } from '@/lib/school/date';
import type {
  DashboardInsightsPayload,
  FeeStatusPoint,
  StudentManagementRecord,
  TeacherManagementRecord
} from '@/lib/school/contracts';

const supabase = createClient();
const feeColors = ['#2563eb', '#f59e0b', '#ef4444'];

function StatCard({
  title,
  value,
  note,
  icon: Icon
}: {
  title: string;
  value: string;
  note: string;
  icon: typeof LayoutDashboard;
}) {
  return (
    <div className="rounded-[1.75rem] border border-slate-200 bg-white p-6 shadow-soft">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">{title}</p>
          <p className="mt-4 font-heading text-3xl font-semibold text-slate-950">{value}</p>
          <p className="mt-2 text-sm text-slate-600">{note}</p>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

function StudentRiskBadge({ student }: { student: StudentManagementRecord }) {
  const className =
    student.riskLevel === 'high'
      ? 'bg-rose-50 text-rose-700'
      : student.riskLevel === 'medium'
        ? 'bg-amber-50 text-amber-700'
        : 'bg-emerald-50 text-emerald-700';

  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${className}`}>{student.riskLevel}</span>;
}

function WorkloadBadge({ teacher }: { teacher: TeacherManagementRecord }) {
  const className =
    teacher.workloadLevel === 'overloaded'
      ? 'bg-rose-50 text-rose-700'
      : teacher.workloadLevel === 'busy'
        ? 'bg-amber-50 text-amber-700'
        : 'bg-emerald-50 text-emerald-700';

  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${className}`}>{teacher.workloadLevel}</span>;
}

function EmptyPanel({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-48 items-center justify-center rounded-[1.75rem] border border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center text-sm text-slate-500">
      {label}
    </div>
  );
}

export default function DashboardHomePage() {
  const { school, user } = useAuth();
  const [payload, setPayload] = useState<DashboardInsightsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [overviewDetail, setOverviewDetail] = useState<'compact' | 'full'>('compact');
  const [loadedOverviewDetail, setLoadedOverviewDetail] = useState<'compact' | 'full'>('compact');
  const [overviewLoading, setOverviewLoading] = useState(false);

  const fetchOverview = useCallback(async (detail: 'compact' | 'full' = 'compact', options?: { silent?: boolean }) => {
    if (!school?.id) {
      setPayload(null);
      setLoading(false);
      return;
    }

    if (!options?.silent) {
      setLoading(true);
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    try {
      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
      const nextPayload = await fetchJsonWithCache<DashboardInsightsPayload & { error?: string }>(
        `/api/school/insights?resource=dashboard&detail=${detail}`,
        { method: 'GET', headers },
        detail === 'full' ? 10_000 : 20_000
      );

      setPayload(nextPayload);
      setLoadedOverviewDetail(detail);
      setOverviewDetail(detail);
      if (!options?.silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load dashboard insights.');
      setPayload(null);
      if (!options?.silent) {
        setLoading(false);
      }
    }
  }, [school?.id]);

  useEffect(() => {
    void fetchOverview('compact');
  }, [fetchOverview]);

  const showMoreOverview = async () => {
    if (overviewDetail === 'full') {
      setOverviewDetail('compact');
      return;
    }

    if (loadedOverviewDetail === 'full') {
      setOverviewDetail('full');
      return;
    }

    if (payload && overviewDetail === 'compact') {
      setOverviewLoading(true);
      try {
        await fetchOverview('full', { silent: true });
        setOverviewDetail('full');
      } finally {
        setOverviewLoading(false);
      }
    }
  };

  const overview = payload?.overview;
  const visibleAttendanceTrend = useMemo(
    () => (overview ? (overviewDetail === 'full' ? overview.attendanceTrend : overview.attendanceTrend.slice(-7)) : []),
    [overview, overviewDetail]
  );
  const visibleTopStudents = useMemo(
    () => (overview ? (overviewDetail === 'full' ? overview.topStudents : overview.topStudents.slice(0, 3)) : []),
    [overview, overviewDetail]
  );
  const visibleAtRiskStudents = useMemo(
    () => (overview ? (overviewDetail === 'full' ? overview.atRiskStudents : overview.atRiskStudents.slice(0, 3)) : []),
    [overview, overviewDetail]
  );
  const visibleTeacherWorkloads = useMemo(
    () => (overview ? (overviewDetail === 'full' ? overview.teacherWorkloads : overview.teacherWorkloads.slice(0, 3)) : []),
    [overview, overviewDetail]
  );
  const visibleClassSnapshots = useMemo(
    () => (overview ? (overviewDetail === 'full' ? overview.classSnapshots : overview.classSnapshots.slice(0, 4)) : []),
    [overview, overviewDetail]
  );
  const visibleRecentNotices = useMemo(
    () => (overview ? (overviewDetail === 'full' ? overview.recentNotices : overview.recentNotices.slice(0, 3)) : []),
    [overview, overviewDetail]
  );
  const feeChartData = useMemo(
    () =>
      (overview?.feeStatusBreakdown ?? []).map((item: FeeStatusPoint) => ({
        ...item,
        label: item.status[0].toUpperCase() + item.status.slice(1)
      })),
    [overview?.feeStatusBreakdown]
  );

  if (loading) {
    return (
      <div className="space-y-6 section-reveal">
        {/* Hero skeleton */}
        <div className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div className="space-y-4">
              <div className="skeleton h-6 w-36" />
              <div className="skeleton h-12 w-80" />
              <div className="skeleton h-4 w-96 max-w-full" />
              <div className="flex gap-3 flex-wrap">
                <div className="skeleton h-8 w-40 rounded-full" />
                <div className="skeleton h-8 w-32 rounded-full" />
                <div className="skeleton h-8 w-36 rounded-full" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="skeleton h-32 rounded-[1.5rem]" />
              <div className="skeleton h-32 rounded-[1.5rem]" />
            </div>
          </div>
        </div>

        {/* Stat cards skeleton */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="skeleton-card stagger-card space-y-3">
              <div className="flex justify-between">
                <div className="skeleton h-3 w-20" />
                <div className="skeleton h-10 w-10 rounded-2xl" />
              </div>
              <div className="skeleton h-8 w-24" />
              <div className="skeleton h-3 w-32" />
            </div>
          ))}
        </div>

        {/* Chart skeletons */}
        <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <div className="panel-surface p-6 space-y-4">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton h-6 w-40" />
            <div className="skeleton h-80 w-full rounded-2xl" />
          </div>
          <div className="panel-surface p-6 space-y-4">
            <div className="skeleton h-4 w-28" />
            <div className="skeleton h-6 w-40" />
            <div className="skeleton h-80 w-full rounded-2xl" />
          </div>
        </div>

        {/* At-risk + workload skeletons */}
        <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          {[0, 1].map((col) => (
            <div key={col} className="panel-surface p-6 space-y-4">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-6 w-48" />
              <div className="space-y-3">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="skeleton h-20 w-full rounded-[1.5rem]" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!overview) {
    return <EmptyPanel label="School insights are unavailable right now." />;
  }

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
        <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <LayoutDashboard className="h-4 w-4" />
              Operations overview
            </div>
            <h1 className="mt-5 font-heading text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
              {school?.name ?? 'School Workspace'}
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-600">
              Real-time visibility across students, teachers, attendance, fees, and intervention priorities.
            </p>

            <div className="mt-6 flex flex-wrap gap-3 text-sm font-medium text-slate-600">
              <div className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2">Signed in as {user?.email ?? 'user'}</div>
              <div className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2">
                {overview.riskDistribution.high} high-risk students
              </div>
              <div className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2">
                {overview.totals.overdueFeeRecords} overdue fee records
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void showMoreOverview()}
                disabled={overviewLoading}
                className="inline-flex items-center gap-2 rounded-full bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {overviewLoading ? 'Loading more...' : overviewDetail === 'full' ? 'Show less overview' : 'Show more overview'}
              </button>
              <span className="text-sm text-slate-500">
                {overviewDetail === 'full'
                  ? 'Full overview loaded.'
                  : 'Compact overview loaded first to reduce initial bandwidth and delay.'}
              </span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-[1.5rem] bg-brand-600 p-5 text-white shadow-soft">
              <p className="text-sm font-medium text-brand-100">Attendance snapshot</p>
              <p className="mt-3 font-heading text-4xl font-semibold">{overview.todayAttendanceRate}%</p>
              <p className="mt-2 text-sm text-brand-100">Latest recorded school attendance rate</p>
            </div>
            <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-500">Outstanding balance</p>
              <p className="mt-3 font-heading text-4xl font-semibold text-slate-950">
                NPR {overview.totals.outstandingBalance.toFixed(0)}
              </p>
              <p className="mt-2 text-sm text-slate-500">{overview.totals.parentsLinked} students linked to parents</p>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Students"
          value={overview.totals.students.toString()}
          note={`${overview.totals.activeStudents} active right now`}
          icon={Users}
        />
        <StatCard
          title="Teachers"
          value={overview.totals.teachers.toString()}
          note={`${overview.totals.activeTeachers} active staff`}
          icon={GraduationCap}
        />
        <StatCard
          title="Average Score"
          value={overview.averageScore !== null ? `${overview.averageScore}%` : 'N/A'}
          note={`${overview.totals.subjects} tracked subjects`}
          icon={BookOpen}
        />
        <StatCard
          title="Due Today"
          value={overview.totals.dueToday.toString()}
          note={`${overview.totals.overdueFeeRecords} overdue records`}
          icon={CircleDollarSign}
        />
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <div className="panel-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Attendance trend</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Last recorded days</h2>
            </div>
            <div className="rounded-full bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700">
              {overview.todayAttendanceRate}% latest
            </div>
          </div>

          <div className="mt-6 h-80">
              {visibleAttendanceTrend.length === 0 ? (
              <EmptyPanel label="Attendance data will appear here after records are added." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={visibleAttendanceTrend}>
                  <defs>
                    <linearGradient id="attendanceFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} stroke="#94a3b8" />
                  <YAxis axisLine={false} tickLine={false} stroke="#94a3b8" domain={[0, 100]} />
                  <Tooltip
                    formatter={(value: number) => [`${value}%`, 'Attendance']}
                    contentStyle={{
                      borderRadius: '16px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 12px 30px rgba(15, 23, 42, 0.12)'
                    }}
                  />
                  <Area type="monotone" dataKey="attendanceRate" stroke="#2563eb" strokeWidth={3} fill="url(#attendanceFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="panel-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Fee standing</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Collection mix</h2>
            </div>
            <TrendingUp className="h-5 w-5 text-brand-600" />
          </div>

          <div className="mt-6 h-80">
            {feeChartData.length === 0 ? (
              <EmptyPanel label="Fee breakdown will appear once fee records exist." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={feeChartData}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} stroke="#94a3b8" />
                  <YAxis axisLine={false} tickLine={false} stroke="#94a3b8" />
                  <Tooltip
                    formatter={(value: number, name) =>
                      name === 'amount' ? [`NPR ${Number(value).toFixed(0)}`, 'Amount'] : [value, 'Records']
                    }
                    contentStyle={{
                      borderRadius: '16px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 12px 30px rgba(15, 23, 42, 0.12)'
                    }}
                  />
                  <Bar dataKey="total" radius={[10, 10, 0, 0]}>
                    {feeChartData.map((entry, index) => (
                      <Cell key={`${entry.status}-${index}`} fill={feeColors[index % feeColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <div className="panel-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Interventions</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Students needing attention</h2>
            </div>
            <Link href="/students" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700">
              Open students
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {visibleAtRiskStudents.length === 0 ? (
              <EmptyPanel label="No at-risk students detected from current attendance, result, and fee records." />
            ) : (
              visibleAtRiskStudents.map((student) => (
                <div key={student.id} className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <Link href={`/students/${student.id}`} className="font-semibold text-slate-900 transition hover:text-brand-700">
                        {student.full_name}
                      </Link>
                      <p className="text-sm text-slate-500">
                        {student.classLabel} · Attendance {student.attendanceRate}% · Score{' '}
                        {student.averageScore !== null ? `${student.averageScore}%` : 'N/A'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {student.flags.slice(0, 3).map((flag) => (
                          <span key={flag} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600">
                            {flag}
                          </span>
                        ))}
                      </div>
                    </div>
                    <StudentRiskBadge student={student} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="panel-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Staff load</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Teacher workload</h2>
            </div>
            <Link href="/teachers" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700">
              Open teachers
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {visibleTeacherWorkloads.length === 0 ? (
              <EmptyPanel label="Teacher workload metrics will appear after teacher records are added." />
            ) : (
              visibleTeacherWorkloads.map((teacher) => (
                <div key={teacher.id} className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-semibold text-slate-900">{teacher.full_name}</p>
                      <p className="text-sm text-slate-500">
                        {teacher.classCount} classes · {teacher.subjectCount} subjects · {teacher.studentLoad} students
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {teacher.classLabels.slice(0, 3).map((classLabel) => (
                          <span key={classLabel} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600">
                            {classLabel}
                          </span>
                        ))}
                      </div>
                    </div>
                    <WorkloadBadge teacher={teacher} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="panel-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Class snapshots</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Attendance and performance by class</h2>
            </div>
            <ShieldCheck className="h-5 w-5 text-brand-600" />
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Class</th>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Students</th>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Attendance</th>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Average Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleClassSnapshots.map((snapshot) => (
                  <tr key={snapshot.classLabel}>
                    <td className="py-3 text-sm font-semibold text-slate-900">{snapshot.classLabel}</td>
                    <td className="py-3 text-sm text-slate-600">{snapshot.totalStudents}</td>
                    <td className="py-3 text-sm text-slate-600">{snapshot.attendanceRate}%</td>
                    <td className="py-3 text-sm text-slate-600">
                      {snapshot.averageScore !== null ? `${snapshot.averageScore}%` : 'N/A'}
                    </td>
                  </tr>
                ))}
                {overview.classSnapshots.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-sm text-slate-500">
                      No class snapshots available.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Top performers</p>
                <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Recent score leaders</h2>
              </div>
              <TrendingUp className="h-5 w-5 text-brand-600" />
            </div>

            <div className="mt-5 space-y-3">
              {visibleTopStudents.length === 0 ? (
                <EmptyPanel label="Top performers will appear after result records are added." />
              ) : (
                visibleTopStudents.map((student) => (
                  <div key={student.id} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <div>
                      <Link href={`/students/${student.id}`} className="font-semibold text-slate-900 transition hover:text-brand-700">
                        {student.full_name}
                      </Link>
                      <p className="text-sm text-slate-500">{student.classLabel}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-emerald-700">{student.averageScore}%</p>
                      <p className="text-xs text-slate-500">{student.attendanceRate}% attendance</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Notices</p>
                <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Latest announcements</h2>
              </div>
              <BellRing className="h-5 w-5 text-brand-600" />
            </div>

            <div className="mt-5 space-y-3">
              {visibleRecentNotices.length === 0 ? (
                <EmptyPanel label="No notices have been posted yet." />
              ) : (
                visibleRecentNotices.map((notice) => (
                  <div key={notice.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-slate-900">{notice.title}</p>
                        <p className="text-sm text-slate-500">
                          {notice.target_role} · {formatSchoolDate(notice.created_at, school?.date_format ?? 'ad')}
                        </p>
                      </div>
                      {notice.is_pinned ? (
                        <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">Pinned</span>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <div className="panel-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Risk mix</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Student distribution</h2>
            </div>
            <AlertTriangle className="h-5 w-5 text-brand-600" />
          </div>

          <div className="mt-6 h-72">
            {overview.totals.students === 0 ? (
              <EmptyPanel label="Student risk distribution will appear after student records are added." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={[
                      { name: 'Low', value: overview.riskDistribution.low },
                      { name: 'Medium', value: overview.riskDistribution.medium },
                      { name: 'High', value: overview.riskDistribution.high }
                    ]}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={70}
                    outerRadius={100}
                    paddingAngle={4}
                  >
                    <Cell fill="#22c55e" />
                    <Cell fill="#f59e0b" />
                    <Cell fill="#ef4444" />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="panel-surface p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Grade distribution</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Enrollment by grade</h2>
            </div>
            <Users className="h-5 w-5 text-brand-600" />
          </div>

          <div className="mt-6 h-72">
            {overview.gradeDistribution.length === 0 ? (
              <EmptyPanel label="Grade distribution will appear after student records are added." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.gradeDistribution}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} stroke="#94a3b8" />
                  <YAxis axisLine={false} tickLine={false} stroke="#94a3b8" />
                  <Tooltip />
                  <Bar dataKey="total" radius={[10, 10, 0, 0]} fill="#2563eb" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
