'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, BookOpenCheck, CalendarRange, Copy, Loader2, Pencil, Plus, Trash2, WandSparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { SeedDataModal } from '@/components/SeedDataModal';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { normalizeGradeOptions } from '@/lib/grade-options';
import { getCurrentAcademicYearLabel, isAcademicYearForFormat } from '@/lib/school/date';
import { classFormSchema, type ClassFormValues } from '@/lib/validations/academic';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type ClassRow = Database['public']['Tables']['classes']['Row'];
type ClassInsert = Database['public']['Tables']['classes']['Insert'];
type TeacherRow = Database['public']['Tables']['teachers']['Row'];
type StudentRow = Database['public']['Tables']['students']['Row'];

const defaultValues: ClassFormValues = {
  grade: '',
  section: '',
  academicYear: new Date().getFullYear().toString(),
  classTeacherId: '',
  classCapacity: 40,
  warningThresholdPercent: 85
};

export default function ClassesPage() {
  const { school } = useAuth();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRow | null>(null);
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [rollingOver, setRollingOver] = useState(false);
  const [sourceAcademicYear, setSourceAcademicYear] = useState('');
  const [targetAcademicYear, setTargetAcademicYear] = useState('');
  const [assignedTeacherIds, setAssignedTeacherIds] = useState<string[]>([]);

  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);
  const [seedDataOpen, setSeedDataOpen] = useState(false);
  const [seedDataYear, setSeedDataYear] = useState('');
  const { register, handleSubmit, reset, formState: { errors } } = useForm<ClassFormValues>({
    resolver: zodResolver(classFormSchema),
    defaultValues
  });
  const currentAcademicYear = getCurrentAcademicYearLabel(school?.date_format ?? 'ad');

  const teacherOptions = useMemo(
    () => teachers.filter((teacher) => Boolean(teacher.user_id)).map((teacher) => ({ label: teacher.full_name, value: teacher.user_id as string })),
    [teachers]
  );
  const gradeOptions = useMemo(() => normalizeGradeOptions(school?.grades_offered), [school?.grades_offered]);

  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setClasses([]);
      setTeachers([]);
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
      const [classesPayload, teachersPayload, studentsPayload] = await Promise.all([
        fetchJsonWithCache<{ rows?: ClassRow[] }>('/api/school/records?resource=classes', { method: 'GET', headers }, 20_000),
        fetchJsonWithCache<{ rows?: TeacherRow[] }>('/api/school/records?resource=teachers', { method: 'GET', headers }, 20_000),
        fetchJsonWithCache<{ rows?: StudentRow[] }>('/api/school/records?resource=students', { method: 'GET', headers }, 20_000)
      ]);

      setClasses(classesPayload.rows ?? []);
      setTeachers(teachersPayload.rows ?? []);
      setStudents(studentsPayload.rows ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load class data.');
      setClasses([]);
      setTeachers([]);
      setStudents([]);
    }

    if (!silent) {
      setLoading(false);
    }
  }, [school?.id]);

  const buildClassLabel = useCallback((grade: string, section: string | null | undefined) => {
    return `${grade}${section ? `-${section}` : ''}`;
  }, []);

  const syncTeacherAssignments = useCallback(
    async (
      nextClassLabel: string,
      selectedTeacherUserIds: string[],
      previousClassLabel?: string
    ) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';

      const selectedSet = new Set(selectedTeacherUserIds.filter(Boolean));
      const relevantTeachers = teachers.filter((teacher) => Boolean(teacher.user_id));

      const updates = relevantTeachers
        .map((teacher) => {
          const userId = teacher.user_id as string;
          const current = teacher.classes_assigned ?? [];
          const trimmed = current.filter(Boolean);
          const withoutOld = trimmed.filter(
            (label) => label !== nextClassLabel && (!previousClassLabel || label !== previousClassLabel)
          );
          const shouldInclude = selectedSet.has(userId);
          const next = shouldInclude ? [...withoutOld, nextClassLabel] : withoutOld;

          if (next.join('|') === trimmed.join('|')) {
            return null;
          }

          return { teacherId: teacher.id, classesAssigned: next };
        })
        .filter((update): update is { teacherId: string; classesAssigned: string[] } => Boolean(update));

      if (!updates.length) {
        return;
      }

      await Promise.all(
        updates.map(async (update) => {
          const response = await fetch('/api/school/mutations', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
            },
            body: JSON.stringify({
              table: 'teachers',
              operation: 'update',
              recordId: update.teacherId,
              record: { classes_assigned: update.classesAssigned }
            })
          });

          const payload = (await response.json()) as { error?: string };
          if (!response.ok) {
            throw new Error(payload.error ?? 'Failed to sync teacher assignments.');
          }
        })
      );
    },
    [teachers]
  );

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const studentCountByClassId = useMemo(() => {
    const map = new Map<string, number>();

    for (const student of students) {
      if (!student.class_id) {
        continue;
      }

      map.set(student.class_id, (map.get(student.class_id) ?? 0) + 1);
    }

    return map;
  }, [students]);

  const academicYears = useMemo(() => {
    const values = Array.from(new Set(classes.map((row) => row.academic_year).filter((year) => isAcademicYearForFormat(year, school?.date_format ?? 'ad')))).sort((a, b) =>
      b.localeCompare(a, undefined, { sensitivity: 'base' })
    );
    return values;
  }, [classes, school?.date_format]);

  const duplicateClasses = useMemo(() => {
    const groups = new Map<string, ClassRow[]>();

    classes.forEach((row) => {
      const key = `${row.grade}|${row.section ?? ''}|${row.academic_year}`;
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    });

    return Array.from(groups.values())
      .filter((rows) => rows.length > 1)
      .flatMap((rows) => rows.slice(1));
  }, [classes]);

  useEffect(() => {
    if (!seedDataYear && academicYears.length > 0) {
      setSeedDataYear(academicYears[0]);
    }
  }, [academicYears, seedDataYear]);

  useEffect(() => {
    if (academicYears.length === 0) {
      return;
    }

    if (!sourceAcademicYear) {
      setSourceAcademicYear(academicYears[0]);
    }
  }, [academicYears, sourceAcademicYear]);

  const sourceYearClassStats = useMemo(() => {
    if (!sourceAcademicYear) {
      return { classes: 0, students: 0 };
    }

    const classRows = classes.filter((row) => row.academic_year === sourceAcademicYear);
    const studentsInScope = classRows.reduce((sum, row) => sum + (studentCountByClassId.get(row.id) ?? 0), 0);
    return { classes: classRows.length, students: studentsInScope };
  }, [classes, sourceAcademicYear, studentCountByClassId]);

  const executeYearRollover = async () => {
    if (!sourceAcademicYear || !targetAcademicYear) {
      toast.error('Select both source and target academic year.');
      return;
    }

    if (sourceAcademicYear === targetAcademicYear) {
      toast.error('Source and target year cannot be the same.');
      return;
    }

    const confirmed = window.confirm(
      `Promote all classes from ${sourceAcademicYear} to ${targetAcademicYear}? This updates student class mappings.`
    );
    if (!confirmed) {
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    setRollingOver(true);

    const response = await fetch('/api/school/class-actions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        action: 'promote-academic-year',
        sourceAcademicYear,
        targetAcademicYear,
        notifyRoles: ['school_admin', 'teacher', 'parent', 'student']
      })
    });

    const payload = (await response.json()) as {
      ok?: boolean;
      promotedClassesCount?: number;
      promotedStudentsCount?: number;
      skippedClasses?: string[];
      error?: string;
    };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to run year rollover.');
      setRollingOver(false);
      return;
    }

    toast.success(
      `Rollover complete: ${payload.promotedStudentsCount ?? 0} students across ${payload.promotedClassesCount ?? 0} classes.`
    );
    setRollingOver(false);
    setRolloverOpen(false);
    setTargetAcademicYear('');
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  const cleanupDuplicateClasses = async () => {
    if (duplicateClasses.length === 0) {
      toast.info('No duplicate classes found.');
      return;
    }

    const confirmed = window.confirm(
      `Delete ${duplicateClasses.length} duplicate class(es)? Only the oldest record for each grade-section-year will remain.`
    );
    if (!confirmed) {
      return;
    }

    setCleaningDuplicates(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    try {
      await Promise.all(
        duplicateClasses.map(async (row) => {
          const response = await fetch('/api/school/mutations', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
            },
            body: JSON.stringify({
              table: 'classes',
              operation: 'delete',
              recordId: row.id
            })
          });

          if (!response.ok) {
            throw new Error('Failed to delete duplicate class.');
          }
        })
      );

      toast.success(`Deleted ${duplicateClasses.length} duplicate classes.`);
      clearCachedGetResponses();
      void fetchData({ silent: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to clean duplicates.');
    } finally {
      setCleaningDuplicates(false);
    }
  };

  const openSeedDataWizard = () => {
    if (academicYears.length === 0) {
      toast.error('Create at least one class first.');
      return;
    }

    setSeedDataYear(seedDataYear || academicYears[0]);
    setSeedDataOpen(true);
  };

  const onSubmit = handleSubmit(async (values) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    setSaving(true);
    const payload: ClassInsert = {
      school_id: school.id,
      grade: values.grade,
      section: values.section?.trim() || null,
      academic_year: values.academicYear,
      class_teacher_id: values.classTeacherId?.trim() || null,
      class_capacity: values.classCapacity,
      warning_threshold_percent: values.warningThresholdPercent
    };

    const previousClasses = classes;
    const tempId = editing ? editing.id : `optimistic-${Date.now()}`;
    const optimisticClass: ClassRow = editing
      ? {
          ...editing,
          grade: values.grade,
          section: values.section?.trim() || null,
          academic_year: values.academicYear,
          class_teacher_id: values.classTeacherId?.trim() || null,
          class_capacity: values.classCapacity,
          warning_threshold_percent: values.warningThresholdPercent
        }
      : {
          id: tempId,
          school_id: school.id,
          grade: values.grade,
          section: values.section?.trim() || null,
          academic_year: values.academicYear,
          class_teacher_id: values.classTeacherId?.trim() || null,
          class_capacity: values.classCapacity,
          warning_threshold_percent: values.warningThresholdPercent,
          created_at: new Date().toISOString()
        };

    setClasses((current) => {
      if (editing) {
        return current.map((row) => (row.id === editing.id ? optimisticClass : row));
      }
      return [optimisticClass, ...current];
    });

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'classes',
        operation: editing ? 'update' : 'insert',
        recordId: editing?.id,
        record: payload
      })
    });

    const payloadResponse = (await response.json()) as { error?: string; insertedId?: string | null };

    if (!response.ok) {
      setClasses(previousClasses);
      toast.error(payloadResponse.error ?? 'Unable to save class.');
      setSaving(false);
      return;
    }

    if (!editing && payloadResponse.insertedId) {
      setClasses((current) => current.map((row) => (row.id === tempId ? { ...row, id: payloadResponse.insertedId as string } : row)));
    }

    const nextClassLabel = buildClassLabel(values.grade, values.section || null);
    const previousClassLabel = editing ? buildClassLabel(editing.grade, editing.section) : undefined;
    const selectedTeachers = Array.from(new Set([...(assignedTeacherIds ?? []), values.classTeacherId || ''].filter(Boolean)));

    try {
      await syncTeacherAssignments(nextClassLabel, selectedTeachers, previousClassLabel);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Class saved, but teacher assignment sync failed.');
    }

    toast.success(editing ? 'Class updated.' : 'Class created.');

    setSaving(false);
    setOpen(false);
    setEditing(null);
    setAssignedTeacherIds([]);
    reset({ ...defaultValues, academicYear: currentAcademicYear });
    clearCachedGetResponses();
    void fetchData({ silent: true });
  });

  const editClass = (row: ClassRow) => {
    setEditing(row);
    reset({
      grade: row.grade,
      section: row.section ?? '',
      academicYear: row.academic_year,
      classTeacherId: row.class_teacher_id ?? '',
      classCapacity: row.class_capacity,
      warningThresholdPercent: row.warning_threshold_percent
    });

    const currentClassLabel = buildClassLabel(row.grade, row.section);
    const linkedTeacherIds = teachers
      .filter((teacher) => Boolean(teacher.user_id) && (teacher.classes_assigned ?? []).includes(currentClassLabel))
      .map((teacher) => teacher.user_id as string);
    setAssignedTeacherIds(linkedTeacherIds);
    setOpen(true);
  };

  const removeClass = async (row: ClassRow) => {
    if (!window.confirm(`Delete class ${row.grade}${row.section ? `-${row.section}` : ''}?`)) {
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'classes',
        operation: 'delete',
        recordId: row.id
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(payloadResponse.error ?? 'Unable to delete class.');
      return;
    }

    toast.success('Class deleted.');
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  return (
    <div className="space-y-6 section-reveal">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <BookOpenCheck className="h-4 w-4" />
              Classes
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Class Management</h1>
            <p className="mt-3 text-slate-600">Manage grade-section combinations, class capacities, and year rollover operations.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {duplicateClasses.length > 0 ? (
              <button
                type="button"
                onClick={() => void cleanupDuplicateClasses()}
                disabled={cleaningDuplicates}
                className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-700 shadow-sm transition hover:bg-amber-100 disabled:opacity-70"
              >
                <Copy className="h-4 w-4" />
                Clean {duplicateClasses.length} Duplicates
              </button>
            ) : null}
            <button
              type="button"
              onClick={openSeedDataWizard}
              className="inline-flex items-center gap-2 rounded-full border border-blue-300 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 shadow-sm transition hover:bg-blue-100"
            >
              <Plus className="h-4 w-4" />
              Auto-Populate Data
            </button>
            <button
              type="button"
              onClick={() => setRolloverOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm"
            >
              <WandSparkles className="h-4 w-4" />
              Year Rollover Wizard
            </button>
            <button
              type="button"
              onClick={() => { setEditing(null); setAssignedTeacherIds([]); reset({ ...defaultValues, academicYear: currentAcademicYear }); setOpen(true); }}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft"
            >
              <Plus className="h-4 w-4" /> Add Class
            </button>
          </div>
        </div>
      </section>

      <section className="panel-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Grade</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Section</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Academic Year</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Teachers</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Capacity</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <>
                  {[...Array(6)].map((_, i) => (
                    <tr key={i}>
                      <td className="px-5 py-4"><div className="skeleton h-5 w-20" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-16" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-24" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-6 w-32 rounded-full" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-28" /></td>
                      <td className="px-5 py-4"><div className="flex justify-end gap-2"><div className="skeleton h-7 w-14 rounded-full" /><div className="skeleton h-7 w-12 rounded-full" /><div className="skeleton h-7 w-16 rounded-full" /></div></td>
                    </tr>
                  ))}
                </>
              ) : classes.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">No classes found.</td></tr>
              ) : (
                classes.map((row) => (
                  <tr key={row.id}>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      <Link href={`/classes/${row.id}`} className="transition hover:text-brand-700">
                        {row.grade}{row.section ? `-${row.section}` : ''}
                      </Link>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.section ?? '-'}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.academic_year}</td>
                    <td className="px-5 py-4 text-xs text-slate-500">
                      {(() => {
                        const label = buildClassLabel(row.grade, row.section);
                        const assigned = teachers
                          .filter((teacher) => (teacher.classes_assigned ?? []).includes(label))
                          .map((teacher) => teacher.full_name)
                          .filter(Boolean);

                        if (!assigned.length) {
                          return '-';
                        }

                        return (
                          <div className="flex flex-wrap gap-1.5">
                            {assigned.slice(0, 3).map((name) => (
                              <span key={name} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                {name}
                              </span>
                            ))}
                            {assigned.length > 3 ? <span className="text-[11px] text-slate-500">+{assigned.length - 3} more</span> : null}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {(() => {
                        const count = studentCountByClassId.get(row.id) ?? 0;
                        const capacity = row.class_capacity;
                        const usage = capacity > 0 ? Math.round((count / capacity) * 100) : 0;
                        const warning = usage >= row.warning_threshold_percent;
                        return (
                          <div className="space-y-1">
                            <p className="font-semibold text-slate-800">{count}/{capacity} ({usage}%)</p>
                            {warning ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                                <AlertTriangle className="h-3 w-3" />
                                Capacity warning
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                                Healthy
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <Link href={`/classes/${row.id}`} className="inline-flex items-center gap-1 rounded-full border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50">
                          View
                        </Link>
                        <button type="button" onClick={() => editClass(row)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                        <button type="button" onClick={() => void removeClass(row)} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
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
            <h2 className="font-heading text-3xl font-semibold text-slate-950">{editing ? 'Edit Class' : 'Add Class'}</h2>
            <form onSubmit={onSubmit} className="mt-6 grid gap-4 md:grid-cols-2">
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
              <Field label="Section" error={errors.section?.message}><input className="input-base" {...register('section')} /></Field>
              <Field label="Academic Year" error={errors.academicYear?.message}><input className="input-base" {...register('academicYear')} /></Field>
              <Field label="Class Teacher (optional)" error={errors.classTeacherId?.message}>
                <select className="input-base" {...register('classTeacherId')}>
                  <option value="">Select teacher user id</option>
                  {teacherOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Subject Teachers (multiple)">
                <select
                  multiple
                  value={assignedTeacherIds}
                  onChange={(event) => setAssignedTeacherIds(Array.from(event.target.selectedOptions).map((option) => option.value))}
                  className="input-base min-h-36"
                >
                  {teacherOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                <p className="mt-2 text-xs text-slate-500">Hold Cmd/Ctrl to select multiple teachers for the same class.</p>
              </Field>
              <Field label="Class Capacity" error={errors.classCapacity?.message}>
                <input type="number" min={1} max={200} className="input-base" {...register('classCapacity', { valueAsNumber: true })} />
              </Field>
              <Field label="Warning Threshold %" error={errors.warningThresholdPercent?.message}>
                <input type="number" min={50} max={100} className="input-base" {...register('warningThresholdPercent', { valueAsNumber: true })} />
              </Field>
              <div className="md:col-span-2 flex items-center justify-end gap-3">
                <button type="button" onClick={() => { setOpen(false); setEditing(null); setAssignedTeacherIds([]); reset({ ...defaultValues, academicYear: currentAcademicYear }); }} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {editing ? 'Save Class' : 'Create Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {rolloverOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-2xl panel-surface p-6 lg:p-8">
            <h2 className="font-heading text-3xl font-semibold text-slate-950">Academic Year Rollover</h2>
            <p className="mt-2 text-sm text-slate-600">
              Promote all eligible classes and enrolled students to the next academic year in one operation.
            </p>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Source Academic Year</span>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <select value={sourceAcademicYear} onChange={(event) => setSourceAcademicYear(event.target.value)} className="input-base">
                    <option value="">Select year</option>
                    {academicYears.map((year) => (
                      <option key={year} value={year}>{year}</option>
                    ))}
                  </select>
                </div>
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Target Academic Year</span>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <input
                    value={targetAcademicYear}
                    onChange={(event) => setTargetAcademicYear(event.target.value)}
                    placeholder="e.g. 2027"
                    className="input-base"
                  />
                </div>
              </label>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">Preview</p>
              <p className="mt-1 inline-flex items-center gap-2"><CalendarRange className="h-4 w-4" />{sourceYearClassStats.classes} classes selected</p>
              <p className="mt-1">{sourceYearClassStats.students} students will be evaluated for promotion.</p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button type="button" onClick={() => setRolloverOpen(false)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeYearRollover()}
                disabled={rollingOver}
                className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white"
              >
                {rollingOver ? <Loader2 className="h-4 w-4 animate-spin" /> : <WandSparkles className="h-4 w-4" />}
                Run rollover
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <SeedDataModal
        open={seedDataOpen}
        onClose={() => setSeedDataOpen(false)}
        schoolId={school?.id ?? ''}
        academicYear={seedDataYear}
      />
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