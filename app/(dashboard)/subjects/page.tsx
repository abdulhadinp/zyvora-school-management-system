'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { BookOpen, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { normalizeGradeOptions } from '@/lib/grade-options';
import { subjectFormSchema, type SubjectFormValues } from '@/lib/validations/academic';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type SubjectRow = Database['public']['Tables']['subjects']['Row'];
type SubjectInsert = Database['public']['Tables']['subjects']['Insert'];

const defaultValues: SubjectFormValues = {
  name: '',
  code: '',
  grade: '',
  creditHours: 0
};

export default function SubjectsPage() {
  const { school } = useAuth();
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SubjectRow | null>(null);
  const [gradeFilter, setGradeFilter] = useState('all');
  const gradeOptions = useMemo(() => normalizeGradeOptions(school?.grades_offered), [school?.grades_offered]);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<SubjectFormValues>({
    resolver: zodResolver(subjectFormSchema),
    defaultValues
  });

  const fetchSubjects = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setSubjects([]);
      setLoading(false);
      return;
    }

    if (!silent) {
      setLoading(true);
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    try {
      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
      const payload = await fetchJsonWithCache<{ rows?: SubjectRow[]; error?: string }>(
        '/api/school/records?resource=subjects',
        { method: 'GET', headers },
        15_000
      );

      const rows = gradeFilter === 'all' ? (payload.rows ?? []) : (payload.rows ?? []).filter((subject) => subject.grade === gradeFilter);
      setSubjects(rows);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load subjects.');
      if (!silent) {
        setLoading(false);
      }
    }
  }, [gradeFilter, school?.id]);

  useEffect(() => {
    void fetchSubjects();
  }, [fetchSubjects]);

  const onSubmit = handleSubmit(async (values) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    setSaving(true);
    const payload: SubjectInsert = {
      school_id: school.id,
      name: values.name,
      code: values.code?.trim() || null,
      grade: values.grade?.trim() || null,
      credit_hours: values.creditHours ?? null
    };

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'subjects',
        operation: editing ? 'update' : 'insert',
        recordId: editing?.id,
        record: payload
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };

    if (!response.ok) {
      toast.error(payloadResponse.error ?? 'Unable to save subject.');
      setSaving(false);
      return;
    }

    toast.success(editing ? 'Subject updated.' : 'Subject created.');

    setSaving(false);
    setOpen(false);
    setEditing(null);
    reset(defaultValues);
    clearCachedGetResponses();
    void fetchSubjects({ silent: true });
  });

  const editSubject = (row: SubjectRow) => {
    setEditing(row);
    reset({
      name: row.name,
      code: row.code ?? '',
      grade: row.grade ?? '',
      creditHours: row.credit_hours ?? 0
    });
    setOpen(true);
  };

  const removeSubject = async (row: SubjectRow) => {
    if (!window.confirm(`Delete subject ${row.name}?`)) {
      return;
    }

    // Optimistic Update
    const previousSubjects = [...subjects];
    setSubjects((current) => current.filter((s) => s.id !== row.id));

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'subjects',
        operation: 'delete',
        recordId: row.id
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };
    if (!response.ok) {
      // Revert optimistic update
      setSubjects(previousSubjects);
      toast.error(payloadResponse.error ?? 'Unable to delete subject.');
      return;
    }

    toast.success('Subject deleted.');
    clearCachedGetResponses();
    void fetchSubjects({ silent: true });
  };

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-violet-50 p-6 lg:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <BookOpen className="h-4 w-4" />
              Subjects
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Subject Management</h1>
            <p className="mt-3 text-slate-600">Create and manage grade-wise subjects for your school.</p>
          </div>

          <div className="flex items-center gap-3">
            <select value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)} className="rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">
              <option value="all">All grades</option>
              {(school?.grades_offered ?? []).map((grade) => (
                <option key={grade} value={grade}>{grade}</option>
              ))}
            </select>
            <button type="button" onClick={() => { setEditing(null); reset(defaultValues); setOpen(true); }} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft">
              <Plus className="h-4 w-4" /> Add Subject
            </button>
          </div>
        </div>
      </section>

      <section className="panel-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Subject</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Code</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Grade</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Credit Hours</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading subjects...</span></td></tr>
              ) : subjects.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">No subjects found.</td></tr>
              ) : (
                subjects.map((row) => (
                  <tr key={row.id}>
                    <td className="px-5 py-4 font-semibold text-slate-900">{row.name}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.code ?? '-'}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.grade ?? '-'}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.credit_hours ?? '-'}</td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => editSubject(row)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                        <button type="button" onClick={() => void removeSubject(row)} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-2xl panel-surface p-6 lg:p-8">
            <h2 className="font-heading text-3xl font-semibold text-slate-950">{editing ? 'Edit Subject' : 'Add Subject'}</h2>
            <form onSubmit={onSubmit} className="mt-6 grid gap-4 md:grid-cols-2">
              <Field label="Name" error={errors.name?.message}><input className="input-base" {...register('name')} /></Field>
              <Field label="Code" error={errors.code?.message}><input className="input-base" {...register('code')} /></Field>
              <Field label="Grade" error={errors.grade?.message}>
                <select className="input-base" {...register('grade')}>
                  <option value="">Select grade</option>
                  {gradeOptions.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Credit Hours" error={errors.creditHours?.message}><input type="number" min={0} step="0.5" className="input-base" {...register('creditHours')} /></Field>
              <div className="md:col-span-2 flex items-center justify-end gap-3">
                <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {editing ? 'Save Subject' : 'Create Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-slate-700">{label}</span>
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-300">{children}</div>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </label>
  );
}
