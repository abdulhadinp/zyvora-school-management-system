'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileUp,
  Loader2,
  Paintbrush,
  School,
  Shield,
  UserRound,
  Users
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_GRADE_LEVELS, parseDelimitedValues } from '@/lib/grade-options';
import { onboardingSchema, type OnboardingFormValues } from '@/lib/validations/onboarding';
import type { Database } from '@/types/database.types';

const supabase = createClient();

const appName = process.env.NEXT_PUBLIC_APP_NAME ?? 'EduNepal';

const stepTitles = [
  'School Basics',
  'Principal Contact',
  'School Type',
  'Grades & Students',
  'Logo Upload',
  'Academic Year',
  'Grading System'
] as const;

const defaultValues: OnboardingFormValues = {
  schoolName: '',
  address: '',
  district: '',
  province: '',
  principalName: '',
  officialEmail: '',
  phone: '',
  schoolType: 'private',
  gradesOffered: '',
  approximateStudents: 1,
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

function StepBadge({ active, completed, label, index }: { active: boolean; completed: boolean; label: string; index: number }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 transition ${active ? 'border-brand-200 bg-brand-50' : completed ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
      <div className="flex items-center gap-3">
        <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${active ? 'bg-brand-600 text-white' : completed ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
          {completed ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Step {index + 1}</p>
          <p className="text-sm font-semibold text-slate-900">{label}</p>
        </div>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { user, school, loading, refreshAuth } = useAuth();
  const [currentStep, setCurrentStep] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    trigger,
    reset,
    setValue,
    watch,
    formState: { errors }
  } = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues
  });

  const schoolType = watch('schoolType');
  const gradingSystem = watch('gradingSystem');
  const gradesOffered = watch('gradesOffered');
  const gradePickerOptions = useMemo(() => DEFAULT_GRADE_LEVELS, []);

  useEffect(() => {
    if (!school) {
      return;
    }

    if (school.onboarding_complete) {
      router.replace('/dashboard');
      return;
    }

    reset({
      ...defaultValues,
      schoolName: school.name ?? '',
      address: school.address ?? '',
      district: school.district ?? '',
      province: school.province ?? '',
      schoolType: school.type ?? 'private',
      gradesOffered: school.grades_offered.join(', '),
      academicYearStart: school.academic_year_start ?? 4,
      academicYearEnd: school.academic_year_end ?? 3,
      gradingSystem: school.grading_system ?? 'percentage'
    });

    if (school.logo_url) {
      setLogoPreview(school.logo_url);
    }

    setSelectedGrades(school.grades_offered.length ? school.grades_offered : DEFAULT_GRADE_LEVELS.slice(0, 6));
  }, [reset, router, school]);

  useEffect(() => {
    const parsedGrades = parseDelimitedValues(gradesOffered);
    if (parsedGrades.join(',') !== selectedGrades.join(',')) {
      setSelectedGrades(parsedGrades);
    }
  }, [gradesOffered, selectedGrades]);

  const progress = useMemo(() => ((currentStep + 1) / stepTitles.length) * 100, [currentStep]);

  useEffect(() => {
    if (!logoFile) {
      return;
    }

    const previewUrl = URL.createObjectURL(logoFile);
    setLogoPreview(previewUrl);

    return () => URL.revokeObjectURL(previewUrl);
  }, [logoFile]);

  const isLastStep = currentStep === stepTitles.length - 1;

  const nextStep = async () => {
    const fieldGroups: Array<Array<keyof OnboardingFormValues>> = [
      ['schoolName', 'address', 'district', 'province'],
      ['principalName', 'officialEmail', 'phone'],
      ['schoolType'],
      ['gradesOffered', 'approximateStudents'],
      [],
      ['academicYearStart', 'academicYearEnd'],
      ['gradingSystem']
    ];

    const valid = await trigger(fieldGroups[currentStep], { shouldFocus: true });

    if (!valid) {
      return;
    }

    setCurrentStep((step) => Math.min(step + 1, stepTitles.length - 1));
  };

  const previousStep = () => setCurrentStep((step) => Math.max(step - 1, 0));

  const onSubmit = handleSubmit(async (values) => {
    if (!user || !school?.id) {
      toast.error('Unable to load the school workspace.');
      return;
    }

    setIsSaving(true);

    let uploadedLogoUrl = school.logo_url;

    if (logoFile) {
      const fileExtension = logoFile.name.split('.').pop() ?? 'png';
      const filePath = `${school.id}/${Date.now()}.${fileExtension}`;

      const { error: uploadError } = await supabase.storage.from('school-logos').upload(filePath, logoFile, {
        cacheControl: '3600',
        upsert: true,
        contentType: logoFile.type || 'image/png'
      });

      if (uploadError) {
        toast.error(uploadError.message);
        setIsSaving(false);
        return;
      }

      const { data } = supabase.storage.from('school-logos').getPublicUrl(filePath);
      uploadedLogoUrl = data.publicUrl;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        schoolName: values.schoolName,
        address: values.address,
        district: values.district,
        province: values.province,
        schoolType: values.schoolType,
        gradesOffered: splitGrades(values.gradesOffered),
        academicYearStart: values.academicYearStart,
        academicYearEnd: values.academicYearEnd,
        gradingSystem: values.gradingSystem,
        logoUrl: uploadedLogoUrl,
        principalName: values.principalName,
        phone: values.phone,
        onboardingComplete: true,
        forceActive: true
      })
    });

    if (!response.ok) {
      const payload = (await response.json()) as { error?: string };
      toast.error(payload.error ?? 'Failed to save onboarding profile.');
      setIsSaving(false);
      return;
    }

    await refreshAuth();
    toast.success('Onboarding complete. Welcome to your dashboard.');
    router.push('/dashboard');
    router.refresh();
    setIsSaving(false);
  });

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="rounded-3xl border border-slate-200 bg-white px-6 py-5 text-sm font-medium text-slate-600 shadow-soft">
          Loading your school workspace...
        </div>
      </main>
    );
  }

  if (!school) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-soft">
          <h1 className="font-heading text-2xl font-semibold text-slate-900">School workspace unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            We could not load your school profile right now. Please refresh your session and try again.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void refreshAuth()}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              <Loader2 className="h-4 w-4" /> Retry
            </button>
            <button
              type="button"
              onClick={() => router.push('/pending-approval')}
              className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400"
            >
              Back to status
            </button>
          </div>
        </div>
      </main>
    );
  }

  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return (
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="School Name" error={errors.schoolName?.message} icon={<School className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" placeholder="Shree Nepal Secondary School" {...register('schoolName')} />
            </Field>
            <Field label="Address" error={errors.address?.message} icon={<Building2 className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" placeholder="Bharatpur, Chitwan" {...register('address')} />
            </Field>
            <Field label="District" error={errors.district?.message} icon={<Building2 className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" placeholder="Chitwan" {...register('district')} />
            </Field>
            <Field label="Province" error={errors.province?.message} icon={<Building2 className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" placeholder="Bagmati Province" {...register('province')} />
            </Field>
          </div>
        );
      case 1:
        return (
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Principal Name" error={errors.principalName?.message} icon={<UserRound className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" placeholder="Principal Name" {...register('principalName')} />
            </Field>
            <Field label="Official Email" error={errors.officialEmail?.message} icon={<School className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" type="email" placeholder="principal@school.edu.np" {...register('officialEmail')} />
            </Field>
            <Field label="Phone" error={errors.phone?.message} icon={<School className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" placeholder="+977-98XXXXXXXX" {...register('phone')} />
            </Field>
            <div className="rounded-3xl border border-slate-200 bg-brand-50 p-5 text-sm leading-7 text-slate-600">
              This contact is used for school verification and admin correspondence.
            </div>
          </div>
        );
      case 2:
        return (
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { value: 'public', title: 'Public', description: 'Community funded and government managed.', icon: <Users className="h-5 w-5" /> },
              { value: 'private', title: 'Private', description: 'Privately operated school.', icon: <Shield className="h-5 w-5" /> },
              { value: 'community', title: 'Community', description: 'Community-supported school model.', icon: <Building2 className="h-5 w-5" /> }
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setValue('schoolType', option.value as OnboardingFormValues['schoolType'])}
                className={`rounded-3xl border p-5 text-left transition ${schoolType === option.value ? 'border-brand-400 bg-brand-50 shadow-card' : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:shadow-soft'}`}
              >
                <div className={`flex h-11 w-11 items-center justify-center rounded-2xl ${schoolType === option.value ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {option.icon}
                </div>
                <h3 className="mt-4 font-heading text-xl font-semibold text-slate-950">{option.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{option.description}</p>
              </button>
            ))}
          </div>
        );
      case 3:
        return (
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Grades Offered" error={errors.gradesOffered?.message} icon={<School className="h-5 w-5 text-slate-400" />}>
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
            </Field>
            <Field label="Approximate Students" error={errors.approximateStudents?.message} icon={<Users className="h-5 w-5 text-slate-400" />}>
              <input className="input-base" type="number" min={1} placeholder="850" {...register('approximateStudents')} />
            </Field>
            <div className="md:col-span-2 rounded-3xl border border-slate-200 bg-slate-50 p-5 text-sm leading-7 text-slate-600">
              Enter the grades your school serves and an approximate student count. This helps tailor the dashboard and billing metrics.
            </div>
          </div>
        );
      case 4:
        return (
          <div className="grid gap-5 lg:grid-cols-[1fr_0.9fr] lg:items-center">
            <div className="rounded-[2rem] border border-slate-200 bg-slate-50 p-6">
              <div className="flex items-center gap-3 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
                <FileUp className="h-4 w-4" />
                Logo Upload
              </div>
              <p className="mt-4 text-base leading-7 text-slate-600">
                Upload the school logo for dashboard branding and reports. PNG or JPG works best.
              </p>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)} />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700"
              >
                <FileUp className="h-4 w-4" />
                Choose Logo
              </button>
            </div>

            <div className="flex min-h-[18rem] items-center justify-center rounded-[2rem] border border-dashed border-slate-300 bg-white p-6">
              {logoPreview ? (
                <div className="text-center">
                  <Image
                    src={logoPreview}
                    alt="School logo preview"
                    width={128}
                    height={128}
                    unoptimized
                    className="mx-auto h-32 w-32 rounded-3xl object-cover shadow-soft"
                  />
                  <p className="mt-4 text-sm font-medium text-slate-600">Logo preview</p>
                </div>
              ) : (
                <div className="text-center text-slate-400">
                  <School className="mx-auto h-12 w-12" />
                  <p className="mt-4 text-sm font-medium">No logo selected yet</p>
                </div>
              )}
            </div>
          </div>
        );
      case 5:
        return (
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Academic Year Start Month" error={errors.academicYearStart?.message} icon={<School className="h-5 w-5 text-slate-400" />}>
              <select className="input-base" {...register('academicYearStart')}>
                <option value={4}>Baisakh</option>
                <option value={5}>Jestha</option>
                <option value={6}>Ashadh</option>
                <option value={7}>Shrawan</option>
                <option value={8}>Bhadra</option>
                <option value={9}>Ashoj</option>
                <option value={10}>Kartik</option>
                <option value={11}>Mangsir</option>
                <option value={12}>Poush</option>
                <option value={1}>Magh</option>
                <option value={2}>Falgun</option>
                <option value={3}>Chaitra</option>
              </select>
            </Field>
            <Field label="Academic Year End Month" error={errors.academicYearEnd?.message} icon={<School className="h-5 w-5 text-slate-400" />}>
              <select className="input-base" {...register('academicYearEnd')}>
                <option value={3}>Chaitra</option>
                <option value={4}>Baisakh</option>
                <option value={5}>Jestha</option>
                <option value={6}>Ashadh</option>
                <option value={7}>Shrawan</option>
                <option value={8}>Bhadra</option>
                <option value={9}>Ashoj</option>
                <option value={10}>Kartik</option>
                <option value={11}>Mangsir</option>
                <option value={12}>Poush</option>
                <option value={1}>Magh</option>
                <option value={2}>Falgun</option>
              </select>
            </Field>
            <div className="md:col-span-2 rounded-3xl border border-slate-200 bg-slate-50 p-5 text-sm leading-7 text-slate-600">
              These months drive academic year labels, dashboards, and scheduling defaults.
            </div>
          </div>
        );
      case 6:
        return (
          <div className="grid gap-5 lg:grid-cols-[1fr_0.9fr] lg:items-start">
            <div className="grid gap-4">
              {[
                { value: 'percentage', label: 'Percentage', note: 'Simple score tracking' },
                { value: 'gpa', label: 'GPA', note: 'Grade point average' },
                { value: 'letter_grade', label: 'Letter Grade', note: 'A, B, C style grading' }
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setValue('gradingSystem', option.value as OnboardingFormValues['gradingSystem'])}
                  className={`flex items-center justify-between rounded-3xl border px-5 py-4 text-left transition ${gradingSystem === option.value ? 'border-brand-400 bg-brand-50 shadow-card' : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:shadow-soft'}`}
                >
                  <div>
                    <p className="font-heading text-lg font-semibold text-slate-950">{option.label}</p>
                    <p className="text-sm text-slate-600">{option.note}</p>
                  </div>
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full ${gradingSystem === option.value ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    <Paintbrush className="h-4 w-4" />
                  </div>
                </button>
              ))}
            </div>

            <div className="rounded-[2rem] border border-slate-200 bg-slate-50 p-6">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Review</p>
              <div className="mt-4 space-y-3 text-sm text-slate-600">
                <SummaryItem label="School" value={watch('schoolName') || 'Not set'} />
                <SummaryItem label="Type" value={schoolType} />
                <SummaryItem label="Grades" value={gradesOffered || 'Not set'} />
                <SummaryItem label="Students" value={String(watch('approximateStudents') || '1')} />
                <SummaryItem label="Grading" value={gradingSystem} />
              </div>
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft sm:p-8 lg:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
                <Shield className="h-4 w-4" />
                Onboarding for {appName}
              </div>
              <h1 className="mt-5 font-heading text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
                Complete your school setup
              </h1>
              <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-600">
                Fill in the school profile once, and we will customize your dashboard, reports, and defaults around it.
              </p>
            </div>

            <div className="w-full max-w-md rounded-[2rem] border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Progress</p>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-600">
                Step {currentStep + 1} of {stepTitles.length}: {stepTitles[currentStep]}
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-3 xl:grid-cols-7">
            {stepTitles.map((title, index) => (
              <StepBadge key={title} active={index === currentStep} completed={index < currentStep} label={title} index={index} />
            ))}
          </div>

          <form onSubmit={onSubmit} className="mt-8">
            {renderStepContent()}

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={previousStep}
                disabled={currentStep === 0 || isSaving}
                className="inline-flex items-center gap-2 rounded-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>

              <div className="flex items-center gap-3">
                {!isLastStep ? (
                  <button
                    type="button"
                    onClick={nextStep}
                    className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700"
                  >
                    Continue
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Finish Onboarding
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}

function Field({
  label,
  error,
  icon,
  children
}: {
  label: string;
  error?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-slate-700">{label}</span>
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
        {icon}
        <div className="w-full">{children}</div>
      </div>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </label>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <span className="font-medium text-slate-500">{label}</span>
      <span className="font-semibold text-slate-900">{value}</span>
    </div>
  );
}
