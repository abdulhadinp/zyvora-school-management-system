'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Save, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_GRADE_LEVELS, parseDelimitedValues } from '@/lib/grade-options';
import { schoolProfileSchema, type SchoolProfileFormValues } from '@/lib/validations/schoolProfile';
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

function splitGrades(input: string) {
  return input
    .split(',')
    .map((grade) => grade.trim())
    .filter(Boolean);
}

export default function SettingsPage() {
  const { refreshAuth } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors }
  } = useForm<SchoolProfileFormValues>({
    resolver: zodResolver(schoolProfileSchema),
    defaultValues
  });

  const gradesOfferedValue = watch('gradesOffered');
  const gradePickerOptions = useMemo(() => DEFAULT_GRADE_LEVELS, []);

  const withAuthHeaders = useCallback(async (): Promise<Record<string, string> | undefined> => {
    const { data } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token ?? '';
    return accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    const authHeaders = await withAuthHeaders();

    const response = await fetch('/api/school/profile', {
      method: 'GET',
      headers: authHeaders,
      cache: 'no-store'
    });

    const payload = (await response.json()) as SchoolProfilePayload;

    if (!response.ok || !payload.school) {
      toast.error(payload.error ?? 'Unable to load school profile.');
      setLoading(false);
      return;
    }

    reset({
      schoolName: payload.school.name ?? '',
      address: payload.school.address ?? '',
      district: payload.school.district ?? '',
      province: payload.school.province ?? '',
      schoolType: payload.school.type ?? 'private',
      dateFormat: payload.school.date_format ?? 'ad',
      gradesOffered: payload.school.grades_offered.join(', '),
      principalName: payload.profile?.fullName ?? '',
      phone: payload.profile?.phone ?? '',
      academicYearStart: payload.school.academic_year_start ?? 4,
      academicYearEnd: payload.school.academic_year_end ?? 3,
      gradingSystem: payload.school.grading_system ?? 'percentage'
    });

    setSelectedGrades(payload.school.grades_offered.length ? payload.school.grades_offered : DEFAULT_GRADE_LEVELS.slice(0, 6));

    setLoading(false);
  }, [reset, withAuthHeaders]);

  useEffect(() => {
    const parsedGrades = parseDelimitedValues(gradesOfferedValue);
    if (parsedGrades.join(',') !== selectedGrades.join(',')) {
      setSelectedGrades(parsedGrades);
    }
  }, [gradesOfferedValue, selectedGrades]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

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
        gradesOffered: splitGrades(values.gradesOffered),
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
    await refreshAuth();
    setSaving(false);
    void loadProfile();
  });

  if (loading) {
    return (
      <div className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-8 lg:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading settings...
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

          <Field label="Grades Offered" error={errors.gradesOffered?.message}>
            <select
              multiple
              value={selectedGrades}
              onChange={(event) => {
                const grades = Array.from(event.target.selectedOptions).map((option) => option.value);
                setSelectedGrades(grades);
                setValue('gradesOffered', grades.join(', '), { shouldValidate: true, shouldDirty: true });
              }}
              className="input-base min-h-40"
            >
              {gradePickerOptions.map((grade) => (
                <option key={grade} value={grade}>
                  Grade {grade}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Saving this list will automatically create current-year class rows for these grades, so they are available in students, fees, attendance, and reports without manual class creation.
            </p>
          </Field>

          <Field label="Principal Name" error={errors.principalName?.message}>
            <input className="input-base" {...register('principalName')} />
          </Field>

          <Field label="Phone" error={errors.phone?.message}>
            <input className="input-base" {...register('phone')} />
          </Field>

          <Field label="Academic Year Start" error={errors.academicYearStart?.message}>
            <input type="number" min={1} max={12} className="input-base" {...register('academicYearStart', { valueAsNumber: true })} />
          </Field>

          <Field label="Academic Year End" error={errors.academicYearEnd?.message}>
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
