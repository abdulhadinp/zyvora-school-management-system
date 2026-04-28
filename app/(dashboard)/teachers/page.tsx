'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  GraduationCap,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCog
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { teacherFormSchema, type TeacherFormValues } from '@/lib/validations/academic';
import type { TeacherManagementPayload, TeacherManagementRecord } from '@/lib/school/contracts';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type TeacherInsert = Database['public']['Tables']['teachers']['Insert'];

const defaultValues: TeacherFormValues = {
  fullName: '',
  employeeId: '',
  email: '',
  phone: '',
  qualification: '',
  specialization: '',
  joiningDate: '',
  status: 'active',
  subjects: '',
  classesAssigned: '',
  notes: '',
  userId: ''
};

function splitCsv(value: string | undefined) {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function TeachersPage() {
  const { school } = useAuth();
  const [payload, setPayload] = useState<TeacherManagementPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherManagementRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'on_leave' | 'inactive'>('all');
  const [workloadFilter, setWorkloadFilter] = useState<'all' | 'balanced' | 'busy' | 'overloaded'>('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [linkedFilter, setLinkedFilter] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors }
  } = useForm<TeacherFormValues>({
    resolver: zodResolver(teacherFormSchema),
    defaultValues
  });

  const selectedSubjects = watch('subjects')?.split(',').map((item) => item.trim()).filter(Boolean) ?? [];
  const selectedClasses = watch('classesAssigned')?.split(',').map((item) => item.trim()).filter(Boolean) ?? [];

  const fetchTeachers = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setPayload(null);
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
      const nextPayload = await fetchJsonWithCache<TeacherManagementPayload & { error?: string }>(
        '/api/school/insights?resource=teachers',
        { method: 'GET', headers },
        20_000
      );

      setPayload(nextPayload);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load teachers.');
      setPayload(null);
      if (!silent) {
        setLoading(false);
      }
    }
  }, [school?.id]);

  useEffect(() => {
    void fetchTeachers();
  }, [fetchTeachers]);

  const teachers = useMemo(() => payload?.teachers ?? [], [payload?.teachers]);

  const subjectOptions = useMemo(
    () => payload?.availableSubjects.map((subject) => subject.label) ?? [],
    [payload?.availableSubjects]
  );
  const classOptions = useMemo(
    () => payload?.availableClasses.map((classRow) => classRow.label) ?? [],
    [payload?.availableClasses]
  );

  const filteredTeachers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return teachers.filter((teacher) => {
      if (query) {
        const haystack = [
          teacher.full_name,
          teacher.employee_id ?? '',
          teacher.email ?? '',
          teacher.phone ?? '',
          teacher.specialization ?? '',
          teacher.subjects.join(' '),
          teacher.classLabels.join(' ')
        ]
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(query)) {
          return false;
        }
      }

      if (statusFilter !== 'all' && teacher.status !== statusFilter) {
        return false;
      }

      if (workloadFilter !== 'all' && teacher.workloadLevel !== workloadFilter) {
        return false;
      }

      if (subjectFilter !== 'all' && !teacher.subjects.includes(subjectFilter)) {
        return false;
      }

      if (classFilter !== 'all' && !teacher.classLabels.includes(classFilter)) {
        return false;
      }

      if (linkedFilter === 'linked' && !teacher.linkedAccountName) {
        return false;
      }

      if (linkedFilter === 'unlinked' && teacher.linkedAccountName) {
        return false;
      }

      return true;
    });
  }, [classFilter, linkedFilter, searchQuery, statusFilter, subjectFilter, teachers, workloadFilter]);

  const resetAllFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setWorkloadFilter('all');
    setSubjectFilter('all');
    setClassFilter('all');
    setLinkedFilter('all');
  };

  const exportFilteredCsv = () => {
    if (!filteredTeachers.length) {
      toast.error('No teachers match the current filters.');
      return;
    }

    const headers = ['full_name', 'employee_id', 'email', 'phone', 'status', 'workload', 'subjects', 'classes_assigned', 'linked_account'];
    const escapeCell = (value: string | number | null | undefined) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const rows = filteredTeachers.map((teacher) => [
      teacher.full_name,
      teacher.employee_id,
      teacher.email,
      teacher.phone,
      teacher.status,
      teacher.workloadLevel,
      teacher.subjects.join(', '),
      teacher.classLabels.join(', '),
      teacher.linkedAccountName ?? ''
    ]);

    const csv = [headers.join(','), ...rows.map((row) => row.map((value) => escapeCell(value)).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `teachers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success('Teacher report exported.');
  };

  const onSubmit = handleSubmit(async (values) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    setSaving(true);

    const record: TeacherInsert = {
      school_id: school.id,
      user_id: values.userId?.trim() || null,
      full_name: values.fullName,
      employee_id: values.employeeId?.trim() || null,
      email: values.email?.trim() || null,
      phone: values.phone?.trim() || null,
      qualification: values.qualification?.trim() || null,
      specialization: values.specialization?.trim() || null,
      joining_date: values.joiningDate || null,
      status: values.status,
      subjects: splitCsv(values.subjects),
      classes_assigned: splitCsv(values.classesAssigned),
      notes: values.notes?.trim() || null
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
        table: 'teachers',
        operation: editing ? 'update' : 'insert',
        recordId: editing?.id,
        record
      })
    });

    const result = (await response.json()) as { error?: string };

    if (!response.ok) {
      toast.error(result.error ?? 'Unable to save teacher.');
      setSaving(false);
      return;
    }

    toast.success(editing ? 'Teacher updated.' : 'Teacher created.');
    setSaving(false);
    setOpen(false);
    setEditing(null);
    reset(defaultValues);
    clearCachedGetResponses();
    void fetchTeachers({ silent: true });
  });

  const editTeacher = (teacher: TeacherManagementRecord) => {
    setEditing(teacher);
    reset({
      fullName: teacher.full_name,
      employeeId: teacher.employee_id ?? '',
      email: teacher.email ?? '',
      phone: teacher.phone ?? '',
      qualification: teacher.qualification ?? '',
      specialization: teacher.specialization ?? '',
      joiningDate: teacher.joining_date ?? '',
      status: teacher.status,
      subjects: teacher.subjects.join(', '),
      classesAssigned: teacher.classes_assigned.join(', '),
      notes: teacher.notes ?? '',
      userId: teacher.user_id ?? ''
    });
    setOpen(true);
  };

  const removeTeacher = async (teacher: TeacherManagementRecord) => {
    if (!window.confirm(`Delete ${teacher.full_name}?`)) {
      return;
    }

    // Optimistic Update
    const previousPayload = payload;
    setPayload((current) => 
      current ? { ...current, teachers: current.teachers.filter((t) => t.id !== teacher.id) } : null
    );

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'teachers',
        operation: 'delete',
        recordId: teacher.id
      })
    });

    const result = (await response.json()) as { error?: string };

    if (!response.ok) {
      // Revert optimistic update
      setPayload(previousPayload);
      toast.error(result.error ?? 'Unable to delete teacher.');
      return;
    }

    toast.success('Teacher deleted.');
    clearCachedGetResponses();
    void fetchTeachers({ silent: true });
  };

  return (
    <div className="space-y-6 section-reveal">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-violet-50 p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <UserCog className="h-4 w-4" />
              Teacher Management
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Teachers</h1>
            <p className="mt-3 max-w-3xl text-slate-600">
              Track teacher workload, class allocation, account linkage, and staffing readiness in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={exportFilteredCsv} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700">
              <Download className="h-4 w-4" />
              Export View
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                reset(defaultValues);
                setOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" />
              Add Teacher
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <SummaryCard title="Teachers" value={payload?.summary.totalTeachers.toString() ?? '0'} note={`${payload?.summary.activeTeachers ?? 0} active`} tone="sky" />
          <SummaryCard title="Linked Accounts" value={payload?.summary.linkedAccounts.toString() ?? '0'} note="Teachers with user access" tone="emerald" />
          <SummaryCard title="Overloaded" value={payload?.summary.overloadedTeachers.toString() ?? '0'} note="Needs workload balancing" tone="rose" />
          <SummaryCard title="Avg Student Load" value={payload ? payload.summary.averageStudentLoad.toString() : '0'} note="Students per teacher" tone="amber" />
        </div>
      </section>

      <section className="panel-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
            <Filter className="h-4 w-4" />
            Smart filters
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((current) => !current)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              {showAdvancedFilters ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showAdvancedFilters ? 'Hide advanced' : 'Show advanced'}
            </button>
            <button
              type="button"
              onClick={resetAllFilters}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              Reset all
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search by name, employee ID, contact, subject, or class"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-brand-300"
            />
          </div>

          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="on_leave">On leave</option>
            <option value="inactive">Inactive</option>
          </select>

          <select value={workloadFilter} onChange={(event) => setWorkloadFilter(event.target.value as typeof workloadFilter)} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none">
            <option value="all">All workload levels</option>
            <option value="overloaded">Overloaded</option>
            <option value="busy">Busy</option>
            <option value="balanced">Balanced</option>
          </select>
        </div>

        {showAdvancedFilters ? (
          <div className="mt-4 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2 xl:grid-cols-3">
            <select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All subjects</option>
              {subjectOptions.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>

            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All classes</option>
              {classOptions.map((classLabel) => (
                <option key={classLabel} value={classLabel}>
                  {classLabel}
                </option>
              ))}
            </select>

            <select value={linkedFilter} onChange={(event) => setLinkedFilter(event.target.value as typeof linkedFilter)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All account linkage</option>
              <option value="linked">Linked account</option>
              <option value="unlinked">No linked account</option>
            </select>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600">{filteredTeachers.length} matched teachers</span>
          {showAdvancedFilters ? <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-700">Advanced filters enabled</span> : null}
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        {loading ? (
          <>
            {[...Array(4)].map((_, i) => (
              <div key={i} className="panel-surface p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="skeleton h-7 w-48" />
                    <div className="skeleton h-4 w-64" />
                    <div className="skeleton h-4 w-48" />
                  </div>
                  <div className="flex gap-2">
                    <div className="skeleton h-8 w-16 rounded-full" />
                    <div className="skeleton h-8 w-16 rounded-full" />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="skeleton h-20 rounded-[1.25rem]" />
                  <div className="skeleton h-20 rounded-[1.25rem]" />
                  <div className="skeleton h-20 rounded-[1.25rem]" />
                </div>
                <div className="skeleton h-16 rounded-[1.5rem]" />
              </div>
            ))}
          </>
        ) : filteredTeachers.length === 0 ? (
          <div className="rounded-[2rem] border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center text-sm text-slate-500 xl:col-span-2">
            No teachers match the selected filters.
          </div>
        ) : (
          filteredTeachers.map((teacher) => (
            <article key={teacher.id} className="panel-surface p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-2xl font-semibold text-slate-950">{teacher.full_name}</h2>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        teacher.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : teacher.status === 'on_leave'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {teacher.status}
                    </span>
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
                  <p className="mt-2 text-sm text-slate-500">
                    {teacher.employee_id ?? 'No employee ID'} · {teacher.email ?? teacher.phone ?? 'No contact details'}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {teacher.specialization ?? teacher.qualification ?? 'Specialization not added'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => editTeacher(teacher)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button type="button" onClick={() => void removeTeacher(teacher)} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700">
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <MetricCard title="Student Load" value={teacher.studentLoad.toString()} />
                <MetricCard title="Classes" value={teacher.classCount.toString()} />
                <MetricCard title="Subjects" value={teacher.subjectCount.toString()} />
              </div>

              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.16em] text-slate-500">Assigned classes</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {teacher.classLabels.length ? (
                      teacher.classLabels.map((classLabel) => (
                        <span key={classLabel} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                          {classLabel}
                        </span>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500">No classes assigned.</p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.16em] text-slate-500">Subjects</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {teacher.subjects.length ? (
                      teacher.subjects.map((subject) => (
                        <span key={subject} className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                          {subject}
                        </span>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500">No subjects assigned.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-[1.5rem] border border-slate-200/70 bg-white/80 px-4 py-4 backdrop-blur">
                <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
                  <span>Linked account: {teacher.linkedAccountName ?? 'Not linked'}</span>
                  {teacher.joining_date ? <span>Joining date: {teacher.joining_date}</span> : null}
                  {teacher.homeroomLabels.length ? <span>Homeroom: {teacher.homeroomLabels.join(', ')}</span> : null}
                </div>
              </div>
            </article>
          ))
        )}
      </section>

      {open ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4">
          <div className="mx-auto w-full max-w-4xl panel-surface p-6 lg:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-heading text-3xl font-semibold text-slate-950">{editing ? 'Edit Teacher' : 'Add Teacher'}</h2>
                <p className="mt-2 text-sm text-slate-500">Manage contact details, staffing status, workload assignments, and account linkage.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Close
              </button>
            </div>

            <form onSubmit={onSubmit} className="mt-6 grid gap-4 md:grid-cols-2">
              <Field label="Full Name" error={errors.fullName?.message}>
                <input className="input-base" {...register('fullName')} />
              </Field>
              <Field label="Employee ID" error={errors.employeeId?.message}>
                <input className="input-base" placeholder="EMP-102" {...register('employeeId')} />
              </Field>
              <Field label="Email" error={errors.email?.message}>
                <input type="email" className="input-base" {...register('email')} />
              </Field>
              <Field label="Phone" error={errors.phone?.message}>
                <input className="input-base" {...register('phone')} />
              </Field>
              <Field label="Qualification" error={errors.qualification?.message}>
                <input className="input-base" {...register('qualification')} />
              </Field>
              <Field label="Specialization" error={errors.specialization?.message}>
                <input className="input-base" {...register('specialization')} />
              </Field>
              <Field label="Joining Date" error={errors.joiningDate?.message}>
                <input type="date" className="input-base" {...register('joiningDate')} />
              </Field>
              <Field label="Status" error={errors.status?.message}>
                <select className="input-base" {...register('status')}>
                  <option value="active">Active</option>
                  <option value="on_leave">On leave</option>
                  <option value="inactive">Inactive</option>
                </select>
              </Field>
              <Field label="Linked User ID" error={errors.userId?.message}>
                <input className="input-base" placeholder="Optional Supabase user id" {...register('userId')} />
              </Field>
              <Field label="Subjects" error={errors.subjects?.message}>
                <select
                  multiple
                  value={selectedSubjects}
                  onChange={(event) => {
                    const values = Array.from(event.target.selectedOptions).map((option) => option.value);
                    setValue('subjects', values.join(', '), { shouldValidate: true, shouldDirty: true });
                  }}
                  className="input-base min-h-44"
                >
                  {subjectOptions.map((subject) => (
                    <option key={subject} value={subject}>
                      {subject}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Classes Assigned" error={errors.classesAssigned?.message}>
                <select
                  multiple
                  value={selectedClasses}
                  onChange={(event) => {
                    const values = Array.from(event.target.selectedOptions).map((option) => option.value);
                    setValue('classesAssigned', values.join(', '), { shouldValidate: true, shouldDirty: true });
                  }}
                  className="input-base min-h-44"
                >
                  {classOptions.map((classLabel) => (
                    <option key={classLabel} value={classLabel}>
                      {classLabel}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Notes" error={errors.notes?.message} className="md:col-span-2">
                <textarea className="input-base min-h-28" {...register('notes')} />
              </Field>

              <div className="flex items-center justify-end gap-3 md:col-span-2">
                <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {editing ? 'Save Teacher' : 'Create Teacher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SummaryCard({ title, value, note, tone = 'sky' }: { title: string; value: string; note: string; tone?: 'sky' | 'emerald' | 'amber' | 'rose' }) {
  const toneClass =
    tone === 'emerald'
      ? 'from-emerald-50 to-emerald-100/70 border-emerald-200/70'
      : tone === 'amber'
        ? 'from-amber-50 to-amber-100/70 border-amber-200/70'
        : tone === 'rose'
          ? 'from-rose-50 to-rose-100/70 border-rose-200/70'
          : 'from-sky-50 to-blue-100/70 border-sky-200/70';

  return (
    <div className={`rounded-[1.5rem] border bg-gradient-to-br p-5 ${toneClass}`}>
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">{title}</p>
      <p className="mt-3 font-heading text-3xl font-semibold text-slate-950">{value}</p>
      <p className="mt-2 text-sm text-slate-600">{note}</p>
    </div>
  );
}

function MetricCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-[1.25rem] border border-slate-200/70 bg-white/80 p-4 backdrop-blur">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{title}</p>
      <p className="mt-2 font-heading text-2xl font-semibold text-slate-950">{value}</p>
    </div>
  );
}

function Field({
  label,
  error,
  className,
  children
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={className}>
      <span className="mb-2 block text-sm font-semibold text-slate-700">{label}</span>
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-300">{children}</div>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </label>
  );
}
