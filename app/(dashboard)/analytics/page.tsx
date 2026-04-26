'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  CircleDollarSign,
  FileBarChart2,
  GraduationCap,
  ShieldCheck,
  TrendingUp
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase/client';
import type { AnalyticsPayload } from '@/lib/school/contracts';

const supabase = createClient();
const riskColors = ['#22c55e', '#f59e0b', '#ef4444'];

function SectionCard({
  title,
  eyebrow,
  children
}: {
  title: string;
  eyebrow: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">{eyebrow}</p>
      <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">{title}</h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

export default function AnalyticsPage() {
  const { school } = useAuth();
  const [payload, setPayload] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchAnalytics = useCallback(async () => {
    if (!school?.id) {
      setPayload(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const response = await fetch('/api/school/insights?resource=analytics', {
      method: 'GET',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      cache: 'no-store'
    });

    const nextPayload = (await response.json()) as AnalyticsPayload & { error?: string };

    if (!response.ok) {
      toast.error(nextPayload.error ?? 'Unable to load analytics.');
      setPayload(null);
      setLoading(false);
      return;
    }

    setPayload(nextPayload);
    setLoading(false);
  }, [school?.id]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  if (loading) {
    return (
      <div className="rounded-[2rem] border border-slate-200 bg-white p-10 text-center shadow-soft">
        <p className="text-sm font-medium text-slate-500">Loading analytics...</p>
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="rounded-[2rem] border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-sm text-slate-500">
        Analytics are unavailable right now.
      </div>
    );
  }

  const { overview } = payload;

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
          <FileBarChart2 className="h-4 w-4" />
          Analytics & Reports
        </div>
        <h1 className="mt-5 font-heading text-4xl font-semibold text-slate-950">School Analytics</h1>
        <p className="mt-4 max-w-3xl text-slate-600">
          Consolidated school-wide performance, attendance, fees, and staffing signals to support weekly reviews and intervention planning.
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-6 shadow-soft">
          <ShieldCheck className="h-5 w-5 text-brand-700" />
          <p className="mt-4 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Attendance</p>
          <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">{overview.todayAttendanceRate}%</p>
          <p className="mt-2 text-sm text-slate-600">Latest recorded school attendance rate</p>
        </div>
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-6 shadow-soft">
          <TrendingUp className="h-5 w-5 text-brand-700" />
          <p className="mt-4 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Average Score</p>
          <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">
            {overview.averageScore !== null ? `${overview.averageScore}%` : 'N/A'}
          </p>
          <p className="mt-2 text-sm text-slate-600">Weighted from recent result entries</p>
        </div>
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-6 shadow-soft">
          <CircleDollarSign className="h-5 w-5 text-brand-700" />
          <p className="mt-4 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Outstanding Balance</p>
          <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">NPR {overview.totals.outstandingBalance.toFixed(0)}</p>
          <p className="mt-2 text-sm text-slate-600">{overview.totals.overdueFeeRecords} overdue fee records</p>
        </div>
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-6 shadow-soft">
          <AlertTriangle className="h-5 w-5 text-brand-700" />
          <p className="mt-4 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">High Risk</p>
          <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">{overview.riskDistribution.high}</p>
          <p className="mt-2 text-sm text-slate-600">Students needing immediate follow-up</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Attendance Trend" eyebrow="Attendance">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={overview.attendanceTrend}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} stroke="#94a3b8" />
                <YAxis axisLine={false} tickLine={false} stroke="#94a3b8" domain={[0, 100]} />
                <Tooltip />
                <Line type="monotone" dataKey="attendanceRate" stroke="#2563eb" strokeWidth={3} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="Risk Distribution" eyebrow="Intervention">
          <div className="h-80">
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
                  innerRadius={72}
                  outerRadius={108}
                  paddingAngle={4}
                >
                  {riskColors.map((color) => (
                    <Cell key={color} fill={color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <SectionCard title="Fee Status Breakdown" eyebrow="Finance">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.feeStatusBreakdown}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="status" axisLine={false} tickLine={false} stroke="#94a3b8" />
                <YAxis axisLine={false} tickLine={false} stroke="#94a3b8" />
                <Tooltip />
                <Bar dataKey="total" radius={[10, 10, 0, 0]} fill="#2563eb" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="Enrollment By Grade" eyebrow="Enrollment">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.gradeDistribution}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} stroke="#94a3b8" />
                <YAxis axisLine={false} tickLine={false} stroke="#94a3b8" />
                <Tooltip />
                <Bar dataKey="total" radius={[10, 10, 0, 0]} fill="#0f766e" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <SectionCard title="Class Performance" eyebrow="Classroom">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead>
                <tr>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Class</th>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Students</th>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Attendance</th>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Score</th>
                  <th className="py-3 text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Homeroom</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.classSnapshots.map((snapshot) => (
                  <tr key={snapshot.classLabel}>
                    <td className="py-3 text-sm font-semibold text-slate-900">{snapshot.classLabel}</td>
                    <td className="py-3 text-sm text-slate-600">{snapshot.totalStudents}</td>
                    <td className="py-3 text-sm text-slate-600">{snapshot.attendanceRate}%</td>
                    <td className="py-3 text-sm text-slate-600">
                      {snapshot.averageScore !== null ? `${snapshot.averageScore}%` : 'N/A'}
                    </td>
                    <td className="py-3 text-sm text-slate-600">{snapshot.homeroomTeacher ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <SectionCard title="Teacher Load Review" eyebrow="Staffing">
          <div className="space-y-3">
            {overview.teacherWorkloads.map((teacher) => (
              <div key={teacher.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-semibold text-slate-900">{teacher.full_name}</p>
                    <p className="text-sm text-slate-500">
                      {teacher.classCount} classes · {teacher.subjectCount} subjects · {teacher.studentLoad} students
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      teacher.workloadLevel === 'overloaded'
                        ? 'bg-rose-50 text-rose-700'
                        : teacher.workloadLevel === 'busy'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {teacher.workloadLevel}
                  </span>
                </div>
              </div>
            ))}
            {overview.teacherWorkloads.length === 0 ? <p className="text-sm text-slate-500">No teacher workload data yet.</p> : null}
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <SectionCard title="At-Risk Students" eyebrow="Intervention">
          <div className="space-y-3">
            {overview.atRiskStudents.map((student) => (
              <div key={student.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-semibold text-slate-900">{student.full_name}</p>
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
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      student.riskLevel === 'high'
                        ? 'bg-rose-50 text-rose-700'
                        : student.riskLevel === 'medium'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {student.riskLevel}
                  </span>
                </div>
              </div>
            ))}
            {overview.atRiskStudents.length === 0 ? <p className="text-sm text-slate-500">No at-risk students detected.</p> : null}
          </div>
        </SectionCard>

        <SectionCard title="Operational Notes" eyebrow="Highlights">
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-brand-700" />
                <div>
                  <p className="font-semibold text-slate-900">Attendance review</p>
                  <p className="text-sm text-slate-500">
                    Latest school attendance rate is {overview.todayAttendanceRate}% across recent recorded days.
                  </p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-3">
                <CircleDollarSign className="h-5 w-5 text-brand-700" />
                <div>
                  <p className="font-semibold text-slate-900">Fee follow-up</p>
                  <p className="text-sm text-slate-500">
                    Outstanding balance stands at NPR {overview.totals.outstandingBalance.toFixed(0)} with {overview.totals.overdueFeeRecords} overdue records.
                  </p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-3">
                <GraduationCap className="h-5 w-5 text-brand-700" />
                <div>
                  <p className="font-semibold text-slate-900">Staffing pressure</p>
                  <p className="text-sm text-slate-500">
                    {overview.teacherWorkloads.filter((teacher) => teacher.workloadLevel === 'overloaded').length} teachers are currently flagged as overloaded.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
