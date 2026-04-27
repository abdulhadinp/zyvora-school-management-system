'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { parentFormSchema, type ParentFormValues } from '@/lib/validations/parent';
import type { Database } from '@/types/database.types';

type ParentRow = Pick<Database['public']['Tables']['users']['Row'], 'id' | 'full_name' | 'phone' | 'is_active' | 'created_at'>;
type StudentRow = Pick<Database['public']['Tables']['students']['Row'], 'id' | 'full_name' | 'grade' | 'section' | 'parent_id' | 'academic_year'>;

type ParentPayload = {
  parents: ParentRow[];
  linkedStudents: StudentRow[];
  students: StudentRow[];
  error?: string;
};

const supabase = createClient();

export default function ParentsPage() {
  const { user, loading } = useAuth();
  const [parents, setParents] = useState<ParentRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [linkedStudents, setLinkedStudents] = useState<StudentRow[]>([]);
  const [isFetching, setIsFetching] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [editingParent, setEditingParent] = useState<ParentRow | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editStudentIds, setEditStudentIds] = useState<string[]>([]);

  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<ParentFormValues>({
    resolver: zodResolver(parentFormSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      studentIds: []
    }
  });

  const fetchParents = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    if (!silent) {
      setIsFetching(true);
    }

    try {
      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
      const payload = await fetchJsonWithCache<ParentPayload>('/api/parents', { method: 'GET', headers }, 15_000);

      setParents(payload.parents ?? []);
      setLinkedStudents(payload.linkedStudents ?? []);
      setStudents(payload.students ?? []);
      if (!silent) {
        setIsFetching(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load parents.');
      if (!silent) {
        setIsFetching(false);
      }
    }
  }, []);

  useEffect(() => {
    if (loading || !user) {
      return;
    }

    void fetchParents();
  }, [fetchParents, loading, user]);

  const selectedStudentIds = watch('studentIds');

  const unassignedStudents = useMemo(() => students.filter((student) => !student.parent_id || selectedStudentIds.includes(student.id)), [selectedStudentIds, students]);

  const studentsByParent = useMemo(() => {
    return linkedStudents.reduce<Record<string, StudentRow[]>>((acc, student) => {
      if (!student.parent_id) {
        return acc;
      }

      if (!acc[student.parent_id]) {
        acc[student.parent_id] = [];
      }

      acc[student.parent_id].push(student);
      return acc;
    }, {});
  }, [linkedStudents]);

  const editAssignableStudents = useMemo(() => {
    if (!editingParent) {
      return [] as StudentRow[];
    }

    return students.filter((student) => !student.parent_id || student.parent_id === editingParent.id);
  }, [editingParent, students]);

  const openEditParent = (parent: ParentRow) => {
    setEditingParent(parent);
    setEditFullName(parent.full_name ?? '');
    setEditPhone(parent.phone ?? '');
    setEditIsActive(parent.is_active);
    setEditStudentIds((studentsByParent[parent.id] ?? []).map((student) => student.id));
  };

  const closeEditParent = () => {
    setEditingParent(null);
    setEditFullName('');
    setEditPhone('');
    setEditIsActive(true);
    setEditStudentIds([]);
  };

  const saveParentUpdates = async () => {
    if (!editingParent) {
      return;
    }

    if (editFullName.trim().length < 2) {
      toast.error('Parent name must be at least 2 characters.');
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    setIsUpdating(true);

    const response = await fetch('/api/parents', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        parentId: editingParent.id,
        fullName: editFullName.trim(),
        phone: editPhone.trim() || undefined,
        isActive: editIsActive,
        studentIds: editStudentIds
      })
    });

    const payload = (await response.json()) as { ok?: boolean; error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to update parent account.');
      setIsUpdating(false);
      return;
    }

    toast.success('Parent details updated.');
    setIsUpdating(false);
    closeEditParent();
    clearCachedGetResponses();
    void fetchParents({ silent: true });
  };

  const onSubmit = handleSubmit(async (values) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    setIsSubmitting(true);
    const response = await fetch('/api/parents', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify(values)
    });

    const payload = (await response.json()) as { ok?: boolean; error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to create parent account.');
      setIsSubmitting(false);
      return;
    }

    toast.success('Parent account created successfully.');
    setIsSubmitting(false);
    reset({
      fullName: '',
      email: '',
      phone: '',
      password: '',
      studentIds: []
    });
    clearCachedGetResponses();
    void fetchParents({ silent: true });
  });

  return (
    <div className="space-y-6 section-reveal">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-violet-50 p-6 lg:p-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
          <Users className="h-4 w-4" /> Parent Management
        </div>
        <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight text-slate-950">Parents & Guardians</h1>
        <p className="mt-3 max-w-3xl text-slate-600">Create parent login accounts and connect them with students in one place.</p>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="panel-surface p-6">
          <h2 className="font-heading text-2xl font-semibold text-slate-950">Create Parent Account</h2>
          <form onSubmit={onSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="fullName" className="mb-2 block text-sm font-semibold text-slate-700">Full Name</label>
              <input id="fullName" className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-400 focus:bg-white" placeholder="Parent full name" {...register('fullName')} />
              {errors.fullName && <p className="mt-2 text-sm text-red-600">{errors.fullName.message}</p>}
            </div>

            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-semibold text-slate-700">Email</label>
              <input id="email" type="email" className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-400 focus:bg-white" placeholder="parent@example.com" {...register('email')} />
              {errors.email && <p className="mt-2 text-sm text-red-600">{errors.email.message}</p>}
            </div>

            <div>
              <label htmlFor="phone" className="mb-2 block text-sm font-semibold text-slate-700">Phone</label>
              <input id="phone" className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-400 focus:bg-white" placeholder="98XXXXXXXX" {...register('phone')} />
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-semibold text-slate-700">Temporary Password</label>
              <input id="password" type="password" className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-400 focus:bg-white" placeholder="At least 8 characters" {...register('password')} />
              {errors.password && <p className="mt-2 text-sm text-red-600">{errors.password.message}</p>}
            </div>

            <div>
              <p className="mb-2 block text-sm font-semibold text-slate-700">Assign Students</p>
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3">
                {unassignedStudents.length ? (
                  unassignedStudents.map((student) => (
                    <label key={student.id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" value={student.id} {...register('studentIds')} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                      <span>{student.full_name} ({student.grade}{student.section ? `-${student.section}` : ''})</span>
                    </label>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">No unassigned students available.</p>
                )}
              </div>
            </div>

            <button type="submit" disabled={isSubmitting} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70">
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create Parent
            </button>
          </form>
        </div>

        <div className="panel-surface p-6">
          <h2 className="font-heading text-2xl font-semibold text-slate-950">Existing Parents</h2>
          <div className="mt-5 space-y-3">
            {isFetching ? (
              <div className="space-y-3">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <div className="skeleton h-5 w-40" />
                    <div className="skeleton h-4 w-28" />
                    <div className="skeleton h-7 w-24 rounded-full mt-2" />
                  </div>
                ))}
              </div>
            ) : parents.length === 0 ? (
              <p className="text-sm text-slate-500">No parent accounts yet.</p>
            ) : (
              parents.map((parent) => {
                const assigned = studentsByParent[parent.id] ?? [];
                return (
                  <article key={parent.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-slate-900">{parent.full_name ?? 'Unnamed parent'}</h3>
                        <p className="text-sm text-slate-600">{parent.phone ?? 'No phone'}</p>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${parent.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {parent.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditParent(parent)}
                      className="mt-3 inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand-200 hover:text-brand-700"
                    >
                      Edit parent
                    </button>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Students</p>
                    {assigned.length ? (
                      <ul className="mt-2 space-y-1 text-sm text-slate-700">
                        {assigned.map((student) => (
                          <li key={student.id}>{student.full_name} ({student.grade}{student.section ? `-${student.section}` : ''})</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">No students linked yet.</p>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      </section>

      {editingParent ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4">
          <div className="mx-auto w-full max-w-3xl panel-surface p-6 lg:p-8">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-2xl font-semibold text-slate-950">Edit Parent</h2>
                <p className="text-sm text-slate-500">Update guardian profile and student linkage.</p>
              </div>
              <button type="button" onClick={closeEditParent} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Close
              </button>
            </div>

            <div className="mt-6 space-y-4">
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">Full Name</label>
                <input value={editFullName} onChange={(event) => setEditFullName(event.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-400 focus:bg-white" />
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">Phone</label>
                <input value={editPhone} onChange={(event) => setEditPhone(event.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-brand-400 focus:bg-white" />
              </div>

              <label className="inline-flex items-center gap-3 text-sm font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(event) => setEditIsActive(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                Parent account is active
              </label>

              <div>
                <p className="mb-2 block text-sm font-semibold text-slate-700">Assigned Students</p>
                <div className="max-h-56 space-y-2 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  {editAssignableStudents.length > 0 ? (
                    editAssignableStudents.map((student) => (
                      <label key={student.id} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={editStudentIds.includes(student.id)}
                          onChange={(event) => {
                            setEditStudentIds((current) =>
                              event.target.checked ? [...current, student.id] : current.filter((id) => id !== student.id)
                            );
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span>
                          {student.full_name} ({student.grade}{student.section ? `-${student.section}` : ''}{student.academic_year ? ` • ${student.academic_year}` : ''})
                        </span>
                      </label>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">No students available for assignment.</p>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <button type="button" onClick={closeEditParent} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void saveParentUpdates()}
                  disabled={isUpdating}
                  className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white"
                >
                  {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Save changes
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
