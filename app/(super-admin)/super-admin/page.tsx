'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, CheckCircle2, Clock3, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { formatSchoolDate } from '@/lib/school/date';
import type { Database } from '@/types/database.types';

type SchoolRow = Database['public']['Tables']['schools']['Row'];
type SchoolStatus = Database['public']['Enums']['school_status'];
const supabase = createClient();

function statusPill(status: SchoolStatus) {
  if (status === 'active') {
    return 'bg-emerald-50 text-emerald-700';
  }

  if (status === 'pending') {
    return 'bg-amber-50 text-amber-700';
  }

  if (status === 'suspended') {
    return 'bg-rose-50 text-rose-700';
  }

  return 'bg-slate-100 text-slate-700';
}

export default function SuperAdminPage() {
  const router = useRouter();
  const { role, user, loading } = useAuth();
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [isFetching, setIsFetching] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string> | undefined> => {
    const { data } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token ?? '';

    return accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
  }, []);

  const fetchSchools = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!silent) {
      setIsFetching(true);
    }
    const authHeaders = await getAuthHeaders();
    const response = await fetch('/api/super-admin/schools', {
      method: 'GET',
      headers: authHeaders,
      cache: 'no-store'
    });

    const payload = (await response.json()) as { schools?: SchoolRow[]; error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to load school requests.');
      if (!silent) {
        setIsFetching(false);
      }
      return;
    }

    setSchools(payload.schools ?? []);
    if (!silent) {
      setIsFetching(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    if (loading) {
      return;
    }

    if (!user) {
      router.replace('/login');
      return;
    }

    if (role !== 'super_admin') {
      router.replace('/dashboard');
      return;
    }

    void fetchSchools();
  }, [fetchSchools, loading, role, router, user]);

  const setSchoolStatus = async (schoolId: string, status: SchoolStatus) => {
    setUpdatingId(schoolId);
    const authHeaders = await getAuthHeaders();

    const response = await fetch('/api/super-admin/schools', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeaders ?? {})
      },
      body: JSON.stringify({ schoolId, status })
    });

    const payload = (await response.json()) as { ok?: boolean; error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to update school status.');
      setUpdatingId(null);
      return;
    }

    toast.success(`School status updated to ${status}.`);
    setUpdatingId(null);
    void fetchSchools({ silent: true });
  };

  const stats = useMemo(() => {
    const total = schools.length;
    const pending = schools.filter((school) => school.status === 'pending').length;
    const active = schools.filter((school) => school.status === 'active').length;
    const suspended = schools.filter((school) => school.status === 'suspended').length;

    return { total, pending, active, suspended };
  }, [schools]);

  if (loading || role !== 'super_admin') {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-7xl items-center justify-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-soft">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading admin workspace...
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft lg:p-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
            <ShieldCheck className="h-4 w-4" /> Super Admin
          </div>
          <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight text-slate-950">School Access Control</h1>
          <p className="mt-3 max-w-3xl text-slate-600">Approve pending schools so admins can continue onboarding, or suspend access when needed.</p>

          <div className="mt-6 grid gap-4 md:grid-cols-4">
            <StatCard title="Total Schools" value={stats.total.toString()} icon={<Building2 className="h-5 w-5" />} />
            <StatCard title="Pending" value={stats.pending.toString()} icon={<Clock3 className="h-5 w-5" />} />
            <StatCard title="Active" value={stats.active.toString()} icon={<CheckCircle2 className="h-5 w-5" />} />
            <StatCard title="Suspended" value={stats.suspended.toString()} icon={<XCircle className="h-5 w-5" />} />
          </div>
        </section>

        <section className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-soft">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">School</th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Type</th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Created</th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Status</th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Onboarding</th>
                  <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isFetching ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                      <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading schools...</span>
                    </td>
                  </tr>
                ) : schools.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">No schools found.</td>
                  </tr>
                ) : (
                  schools.map((school) => {
                    const working = updatingId === school.id;

                    return (
                      <tr key={school.id}>
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-900">{school.name}</p>
                          <p className="text-xs text-slate-500">{school.district ?? 'District N/A'} • {school.province ?? 'Province N/A'}</p>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-600">{school.type}</td>
                        <td className="px-5 py-4 text-sm text-slate-600">{formatSchoolDate(school.created_at, 'ad')}</td>
                        <td className="px-5 py-4 text-sm text-slate-600">
                          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusPill(school.status)}`}>{school.status}</span>
                        </td>
                        <td className="px-5 py-4 text-sm text-slate-600">{school.onboarding_complete ? 'Complete' : 'Incomplete'}</td>
                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={working || school.status === 'active'}
                              onClick={() => void setSchoolStatus(school.id, 'active')}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={working || school.status === 'suspended'}
                              onClick={() => void setSchoolStatus(school.id, 'suspended')}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Suspend
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

function StatCard({ title, value, icon }: { title: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">{title}</p>
          <p className="mt-3 font-heading text-3xl font-semibold text-slate-950">{value}</p>
        </div>
        <div className="rounded-2xl bg-white p-2 text-brand-600 shadow-sm">{icon}</div>
      </div>
    </div>
  );
}
