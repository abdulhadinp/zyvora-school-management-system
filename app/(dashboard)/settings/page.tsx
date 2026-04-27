'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckSquare, Loader2, Save, Settings, Square } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_GRADE_LEVELS } from '@/lib/grade-options';
import { schoolProfileSchema, type SchoolProfileFormValues } from '@/lib/validations/schoolProfile';
import { ImageUpload } from '@/app/components/ImageUpload';
import type { Database } from '@/types/database.types';

type SchoolRow = Database['public']['Tables']['schools']['Row'];

type SchoolProfilePayload = {
  school?: SchoolRow;
  profile?: {
    fullName: string | null;
    phone: string | null;
  };
  error?: string;
};

const supabase = createClient();

const defaultValues: SchoolProfileFormValues = {
  schoolName: '',
  address: '',
  district: '',
  province: '',
  schoolType: 'private',
  dateFormat: 'ad',
  gradesOffered: '',
  principalName: '',
  phone: '',
  academicYearStart: 4,
  academicYearEnd: 3,
  gradingSystem: 'percentage'
};

// Extended grade options including pre-school
const ALL_GRADE_OPTIONS = ['ECD', 'KG', 'Nursery', ...DEFAULT_GRADE_LEVELS];

export default function SettingsPage() {
  const { refreshAuth, school } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  // selectedGrades is the single source of truth — no sync from form watcher
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors }
  } = useForm<SchoolProfileFormValues>({
    resolver: zodResolver(schoolProfileSchema),
    defaultValues
  });

  const withAuthHeaders = useCallback(async (): Promise<Record<string, string> | undefined> => {
    const { data } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token ?? '';
    return accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
  }, []);

  const loadProfile = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!silent) {
      setLoading(true);
    }
    const authHeaders = await withAuthHeaders();

    try {
      const payload = await fetchJsonWithCache<SchoolProfilePayload>(
        '/api/school/profile',
        { method: 'GET', headers: authHeaders },
        15_000
      );

      if (!payload.school) {
        toast.error(payload.error ?? 'Unable to load school profile.');
        if (!silent) {
          setLoading(false);
        }
        return;
      }

      const grades = payload.school.grades_offered ?? [];
      setLogoUrl(payload.school.logo_url ?? null);
      reset({
        schoolName: payload.school.name ?? '',
        address: payload.school.address ?? '',
        district: payload.school.district ?? '',
        province: payload.school.province ?? '',
        schoolType: payload.school.type ?? 'private',
        dateFormat: payload.school.date_format ?? 'ad',
        gradesOffered: grades.join(', '),
        principalName: payload.profile?.fullName ?? '',
        phone: payload.profile?.phone ?? '',
        academicYearStart: payload.school.academic_year_start ?? 4,
        academicYearEnd: payload.school.academic_year_end ?? 3,
        gradingSystem: payload.school.grading_system ?? 'percentage'
      });

      setSelectedGrades(grades.length ? grades : []);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load school profile.');
      if (!silent) {
        setLoading(false);
      }
    }
  }, [reset, withAuthHeaders]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const toggleGrade = (grade: string) => {
    setSelectedGrades((current) => {
      const next = current.includes(grade)
        ? current.filter((g) => g !== grade)
        : [...current, grade];
      setValue('gradesOffered', next.join(', '), { shouldValidate: true, shouldDirty: true });
      return next;
    });
  };

  const selectAllGrades = () => {
    const all = DEFAULT_GRADE_LEVELS.slice();
    setSelectedGrades(all);
    setValue('gradesOffered', all.join(', '), { shouldValidate: true, shouldDirty: true });
  };

  const clearAllGrades = () => {
    setSelectedGrades([]);
    setValue('gradesOffered', '', { shouldValidate: true, shouldDirty: true });
  };

  const onSubmit = handleSubmit(async (values) => {
    setSaving(true);
    const authHeaders = await withAuthHeaders();

    const response = await fetch('/api/school/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeaders ?? {})
      },
      body: JSON.stringify({
        schoolName: values.schoolName,
        address: values.address,
        district: values.district,
        province: values.province,
        schoolType: values.schoolType,
        dateFormat: values.dateFormat,
        gradesOffered: selectedGrades,
        principalName: values.principalName,
        phone: values.phone,
        academicYearStart: values.academicYearStart,
        academicYearEnd: values.academicYearEnd,
        gradingSystem: values.gradingSystem
      })
    });

    const payload = (await response.json()) as { ok?: boolean; error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to save profile settings.');
      setSaving(false);
      return;
    }

    toast.success('School profile updated successfully.');
    clearCachedGetResponses();
    await refreshAuth();
    setSaving(false);
    void loadProfile({ silent: true });
  });

  if (loading) {
    return (
      <div className="space-y-6 section-reveal">
        <div className="panel-surface p-8 lg:p-10 space-y-4">
          <div className="skeleton h-8 w-28 rounded-full" />
          <div className="skeleton h-10 w-80" />
          <div className="skeleton h-4 w-96 max-w-full" />
        </div>
        <div className="panel-surface p-6 lg:p-8">
          <div className="grid gap-5 md:grid-cols-2">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="skeleton h-4 w-28" />
                <div className="skeleton h-12 rounded-2xl" />
              </div>
            ))}
            <div className="md:col-span-2 space-y-2">
              <div className="skeleton h-4 w-32" />
              <div className="skeleton h-24 rounded-2xl" />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <div className="skeleton h-12 w-36 rounded-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="panel-surface p-8 lg:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
          <Settings className="h-4 w-4" /> Settings
        </div>
        <h1 className="mt-5 font-heading text-4xl font-semibold text-slate-950">School Profile Settings</h1>
        <p className="mt-4 max-w-2xl text-slate-600">Update your school profile details anytime. These values drive dashboard labels, reports, and defaults.</p>
      </section>

      <section className="panel-surface p-6 lg:p-8">
        <form onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2">
          <Field label="School Name" error={errors.schoolName?.message}>
            <input className="input-base" {...register('schoolName')} />
          </Field>

          <Field label="School Type" error={errors.schoolType?.message}>
            <select className="input-base" {...register('schoolType')}>
              <option value="private">Private</option>
              <option value="public">Public</option>
              <option value="community">Community</option>
            </select>
          </Field>

          <Field label="Date Format" error={errors.dateFormat?.message}>
            <select className="input-base" {...register('dateFormat')}>
              <option value="ad">A.D. (English)</option>
              <option value="bs">B.S. (Nepali)</option>
            </select>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              This controls how dates are shown across school pages. Internal storage stays in A.D. so your data remains consistent.
            </p>
          </Field>

          <Field label="Address" error={errors.address?.message}>
            <input className="input-base" {...register('address')} />
          </Field>

          <Field label="District" error={errors.district?.message}>
            <input className="input-base" {...register('district')} />
          </Field>

          <Field label="Province" error={errors.province?.message}>
            <input className="input-base" {...register('province')} />
          </Field>

          {/* Grades Offered — Checkbox Grid (replaces multi-select) */}
          <div className="md:col-span-2">
            <span className="mb-3 block text-sm font-semibold text-slate-700">Grades Offered</span>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={selectAllGrades}
                  className="rounded-full border border-brand-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                >
                  Select All Grades 1–12
                </button>
                <button
                  type="button"
                  onClick={clearAllGrades}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
                >
                  Clear All
                </button>
                <span className="ml-auto text-xs font-semibold text-brand-700">
                  {selectedGrades.length} selected
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                {ALL_GRADE_OPTIONS.map((grade) => {
                  const checked = selectedGrades.includes(grade);
                  return (
                    <button
                      key={grade}
                      type="button"
                      onClick={() => toggleGrade(grade)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                        checked
                          ? 'border-brand-300 bg-brand-50 text-brand-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-brand-600" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span>Gr {grade}</span>
                    </button>
                  );
                })}
              </div>
              {errors.gradesOffered?.message && (
                <p className="mt-2 text-sm text-red-600">{errors.gradesOffered.message}</p>
              )}
              <p className="mt-3 text-xs leading-5 text-slate-500">
                Selecting a grade will automatically create a class row for that grade in the current academic year (if one does not already exist). Deselecting a grade will NOT delete existing classes.
              </p>
            </div>
          </div>

          <Field label="Principal Name" error={errors.principalName?.message}>
            <input className="input-base" {...register('principalName')} />
          </Field>

          <Field label="Phone" error={errors.phone?.message}>
            <input className="input-base" {...register('phone')} />
          </Field>

          <Field label="Academic Year Start (Month)" error={errors.academicYearStart?.message}>
            <input type="number" min={1} max={12} className="input-base" {...register('academicYearStart', { valueAsNumber: true })} />
          </Field>

          <Field label="Academic Year End (Month)" error={errors.academicYearEnd?.message}>
            <input type="number" min={1} max={12} className="input-base" {...register('academicYearEnd', { valueAsNumber: true })} />
          </Field>

          <div className="md:col-span-2">
            <Field label="Grading System" error={errors.gradingSystem?.message}>
              <select className="input-base" {...register('gradingSystem')}>
                <option value="percentage">Percentage</option>
                <option value="gpa">GPA</option>
                <option value="letter_grade">Letter Grade</option>
              </select>
            </Field>
          </div>

          {/* School Logo */}
          <div className="md:col-span-2">
            <span className="mb-3 block text-sm font-semibold text-slate-700">School Logo</span>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <ImageUpload
                currentUrl={logoUrl}
                bucket="school-assets"
                storagePath={`${school?.id ?? 'unknown'}/logo`}
                label=""
                shape="square"
                onUpload={async (url) => {
                  setLogoUrl(url);
                  const authHeaders = await withAuthHeaders();
                  await fetch('/api/school/profile', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', ...(authHeaders ?? {}) },
                    body: JSON.stringify({ logoUrl: url.split('?')[0] })
                  });
                  await refreshAuth();
                }}
                onDelete={async () => {
                  setLogoUrl(null);
                  const authHeaders = await withAuthHeaders();
                  await fetch('/api/school/profile', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', ...(authHeaders ?? {}) },
                    body: JSON.stringify({ logoUrl: null })
                  });
                  await refreshAuth();
                }}
              />
            </div>
          </div>

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Changes
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-slate-700">{label}</span>
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">{children}</div>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </label>
  );
}
