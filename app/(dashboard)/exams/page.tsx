'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ClipboardList, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { normalizeGradeOptions } from '@/lib/grade-options';
import { formatSchoolDate } from '@/lib/school/date';
import { getCurrentAcademicYearLabel } from '@/lib/school/date';
import { examFormSchema, type ExamFormValues } from '@/lib/validations/academic';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type ExamRow = Database['public']['Tables']['exams']['Row'];
type ExamInsert = Database['public']['Tables']['exams']['Insert'];

const defaultValues: ExamFormValues = {
  name: '',
  grade: '',
  startDate: '',
  endDate: '',
  academicYear: new Date().getFullYear().toString()
};

export default function ExamsPage() {
  const { school } = useAuth();
  const dateFormat = school?.date_format ?? 'ad';
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ExamRow | null>(null);
  const gradeOptions = useMemo(() => normalizeGradeOptions(school?.grades_offered), [school?.grades_offered]);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<ExamFormValues>({
    resolver: zodResolver(examFormSchema),
    defaultValues
  });
  const currentAcademicYear = getCurrentAcademicYearLabel(school?.date_format ?? 'ad');

  const fetchExams = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setExams([]);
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
      const payload = await fetchJsonWithCache<{ rows?: ExamRow[]; error?: string }>(
        '/api/school/records?resource=exams',
        { method: 'GET', headers },
        15_000
      );

      setExams(payload.rows ?? []);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load exams.');
      if (!silent) {
        setLoading(false);
      }
    }
  }, [school?.id]);

  useEffect(() => {
    void fetchExams();
  }, [fetchExams]);

  const onSubmit = handleSubmit(async (values) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    setSaving(true);

    const payload: ExamInsert = {
      school_id: school.id,
      name: values.name,
      grade: values.grade?.trim() || null,
      start_date: values.startDate || null,
      end_date: values.endDate || null,
      academic_year: values.academicYear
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
        table: 'exams',
        operation: editing ? 'update' : 'insert',
        recordId: editing?.id,
        record: payload
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };

    if (!response.ok) {
      toast.error(payloadResponse.error ?? 'Unable to save exam.');
      setSaving(false);
      return;
    }

    toast.success(editing ? 'Exam updated.' : 'Exam created.');

    setSaving(false);
    setOpen(false);
    setEditing(null);
    reset({ ...defaultValues, academicYear: currentAcademicYear });
    clearCachedGetResponses();
    void fetchExams({ silent: true });
  });

  const editExam = (row: ExamRow) => {
    setEditing(row);
    reset({
      name: row.name,
      grade: row.grade ?? '',
      startDate: row.start_date ?? '',
      endDate: row.end_date ?? '',
      academicYear: row.academic_year
    });
    setOpen(true);
  };

  const deleteExam = async (row: ExamRow) => {
    if (!window.confirm(`Delete exam ${row.name}?`)) {
      return;
    }

    // Optimistic Update
    const previousExams = [...exams];
    setExams((current) => current.filter((e) => e.id !== row.id));

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'exams',
        operation: 'delete',
        recordId: row.id
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };
    if (!response.ok) {
      // Revert optimistic update
      setExams(previousExams);
      toast.error(payloadResponse.error ?? 'Unable to delete exam.');
      return;
    }

    toast.success('Exam deleted.');
    clearCachedGetResponses();
    void fetchExams({ silent: true });
  };

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-amber-50 to-white p-6 lg:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <ClipboardList className="h-4 w-4" />
              Exams
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Examination Management</h1>
            <p className="mt-3 text-slate-600">Define exam sessions by grade and academic year.</p>
          </div>
          <button type="button" onClick={() => { setEditing(null); reset({ ...defaultValues, academicYear: currentAcademicYear }); setOpen(true); }} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft">
            <Plus className="h-4 w-4" /> Add Exam
          </button>
        </div>
      </section>

      <section className="panel-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Exam</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Grade</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Start Date</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">End Date</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Academic Year</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading exams...</span></td></tr>
              ) : exams.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">No exams found.</td></tr>
              ) : (
                exams.map((row) => (
                  <tr key={row.id}>
                    <td className="px-5 py-4 font-semibold text-slate-900">{row.name}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.grade ?? '-'}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.start_date ? formatSchoolDate(row.start_date, dateFormat) : '-'}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.end_date ? formatSchoolDate(row.end_date, dateFormat) : '-'}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.academic_year}</td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => editExam(row)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                        <button type="button" onClick={() => void deleteExam(row)} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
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
            <h2 className="font-heading text-2xl font-semibold text-slate-950">{editing ? 'Edit Exam' : 'Create Exam'}</h2>

            <form className="mt-6 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
              <label className="space-y-2 text-sm font-semibold text-slate-700">
                Exam Name
                <input {...register('name')} placeholder="First Terminal" className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />
                {errors.name ? <span className="text-xs text-rose-600">{errors.name.message}</span> : null}
              </label>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm font-semibold text-slate-700">
                  Grade
                  <select {...register('grade')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                    <option value="">Select grade</option>
                    {gradeOptions.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                  {errors.grade ? <span className="text-xs text-rose-600">{errors.grade.message}</span> : null}
                </label>

                <label className="space-y-2 text-sm font-semibold text-slate-700">
                  Academic Year
                  <input {...register('academicYear')} placeholder="2082" className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />
                  {errors.academicYear ? <span className="text-xs text-rose-600">{errors.academicYear.message}</span> : null}
                </label>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm font-semibold text-slate-700">
                  Start Date
                  <input type="date" {...register('startDate')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />
                  {errors.startDate ? <span className="text-xs text-rose-600">{errors.startDate.message}</span> : null}
                </label>

                <label className="space-y-2 text-sm font-semibold text-slate-700">
                  End Date
                  <input type="date" {...register('endDate')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />
                  {errors.endDate ? <span className="text-xs text-rose-600">{errors.endDate.message}</span> : null}
                </label>
              </div>

              <div className="mt-2 flex items-center justify-end gap-3">
                <button type="button" onClick={() => { setOpen(false); setEditing(null); reset({ ...defaultValues, academicYear: currentAcademicYear }); }} className="rounded-full border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-70">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {editing ? 'Update' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
