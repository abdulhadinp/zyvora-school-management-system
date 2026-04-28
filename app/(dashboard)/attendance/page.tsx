'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, CheckCheck, ChevronDown, ChevronUp, Filter, Loader2, Save, Trash2, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { normalizeGradeOptions } from '@/lib/grade-options';
import { formatSchoolDate, isAcademicYearForFormat } from '@/lib/school/date';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type AttendanceRow = Database['public']['Tables']['attendance']['Row'];
type AttendanceInsert = Database['public']['Tables']['attendance']['Insert'];
type StudentRow = Database['public']['Tables']['students']['Row'];
type ClassRow = Database['public']['Tables']['classes']['Row'];

type AttendanceWithRelations = AttendanceRow & {
  students?: Pick<StudentRow, 'full_name' | 'grade' | 'section'> | null;
  classes?: Pick<ClassRow, 'grade' | 'section'> | null;
};

const statusBadge: Record<Database['public']['Enums']['attendance_status'], string> = {
  present: 'bg-emerald-50 text-emerald-700',
  absent: 'bg-rose-50 text-rose-700',
  late: 'bg-amber-50 text-amber-700',
  excused: 'bg-blue-50 text-blue-700'
};

export default function AttendancePage() {
  const { school, user } = useAuth();

  const [records, setRecords] = useState<AttendanceWithRelations[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [draftStatusByStudent, setDraftStatusByStudent] = useState<Record<string, Database['public']['Enums']['attendance_status']>>({});

  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setRecords([]);
      setStudents([]);
      setClasses([]);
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
      const payload = await fetchJsonWithCache<{
        rows?: AttendanceWithRelations[];
        students?: StudentRow[];
        classes?: ClassRow[];
        error?: string;
      }>('/api/school/records?resource=attendance', { method: 'GET', headers }, 15_000);

      setRecords(payload.rows ?? []);
      setStudents(payload.students ?? []);
      setClasses(payload.classes ?? []);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load attendance records.');
      if (!silent) {
        setLoading(false);
      }
    }
  }, [school?.id]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const academicYearOptions = useMemo(() => {
    return Array.from(new Set(classes.map((row) => row.academic_year).filter((year) => Boolean(year) && isAcademicYearForFormat(year, school?.date_format ?? 'ad')))).sort((a, b) => b.localeCompare(a));
  }, [classes, school?.date_format]);

  const classOptions = useMemo(() => {
    const offeredGrades = new Set(normalizeGradeOptions(school?.grades_offered));

    return classes
      .filter((row) => (!selectedYear || row.academic_year === selectedYear) && offeredGrades.has(row.grade))
      .sort((a, b) => {
        const gradeCompare = String(a.grade).localeCompare(String(b.grade), undefined, { numeric: true });
        if (gradeCompare !== 0) {
          return gradeCompare;
        }
        return String(a.section ?? '').localeCompare(String(b.section ?? ''));
      });
  }, [classes, school?.grades_offered, selectedYear]);

  const filteredStudents = useMemo(() => {
    if (!selectedClassId) {
      return [] as StudentRow[];
    }

    return students
      .filter((student) => student.class_id === selectedClassId)
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [selectedClassId, students]);

  const attendanceByStudent = useMemo(() => {
    const nextMap = new Map<string, AttendanceWithRelations>();

    for (const record of records) {
      if (record.class_id === selectedClassId && record.date === selectedDate) {
        nextMap.set(record.student_id, record);
      }
    }

    return nextMap;
  }, [records, selectedClassId, selectedDate]);

  useEffect(() => {
    if (!selectedYear && academicYearOptions.length > 0) {
      setSelectedYear(academicYearOptions[0]);
    }
  }, [academicYearOptions, selectedYear]);

  useEffect(() => {
    if (!classOptions.length) {
      setSelectedClassId('');
      return;
    }

    if (!selectedClassId || !classOptions.some((row) => row.id === selectedClassId)) {
      setSelectedClassId(classOptions[0].id);
    }
  }, [classOptions, selectedClassId]);

  useEffect(() => {
    const nextDraft: Record<string, Database['public']['Enums']['attendance_status']> = {};

    for (const student of filteredStudents) {
      const existing = attendanceByStudent.get(student.id);
      nextDraft[student.id] = existing?.status ?? 'present';
    }

    setDraftStatusByStudent(nextDraft);
  }, [attendanceByStudent, filteredStudents]);

  const saveRow = async (student: StudentRow) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    if (!selectedClassId || !selectedDate) {
      toast.error('Select class and date first.');
      return;
    }

    const status = draftStatusByStudent[student.id] ?? 'present';
    const existing = attendanceByStudent.get(student.id);

    setSavingStudentId(student.id);

    const payload: AttendanceInsert = {
      school_id: school.id,
      student_id: student.id,
      class_id: selectedClassId,
      date: selectedDate,
      status,
      marked_by: user?.id ?? null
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
        table: 'attendance',
        operation: existing ? 'update' : 'insert',
        recordId: existing?.id,
        record: payload
      })
    });

    const responsePayload = (await response.json()) as { error?: string };

    if (!response.ok) {
      toast.error(responsePayload.error ?? 'Unable to save attendance.');
      setSavingStudentId(null);
      return;
    }

    toast.success(existing ? `${student.full_name} attendance updated.` : `${student.full_name} attendance saved.`);
    setSavingStudentId(null);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  const markAllStatus = (status: Database['public']['Enums']['attendance_status']) => {
    const nextDraft: Record<string, Database['public']['Enums']['attendance_status']> = {};
    for (const student of filteredStudents) {
      nextDraft[student.id] = status;
    }
    setDraftStatusByStudent(nextDraft);
  };

  const resetFilters = () => {
    setSelectedYear(academicYearOptions[0] ?? '');
    setSelectedClassId('');
    setSelectedDate(new Date().toISOString().slice(0, 10));
  };

  const saveAll = async () => {
    if (!school?.id || !selectedClassId || !selectedDate) {
      toast.error('Select class and date first.');
      return;
    }
    if (filteredStudents.length === 0) return;

    setIsSavingAll(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    try {
      const results = await Promise.allSettled(
        filteredStudents.map((student) => {
          const status = draftStatusByStudent[student.id] ?? 'present';
          const existing = attendanceByStudent.get(student.id);
          const payload: AttendanceInsert = {
            school_id: school.id,
            student_id: student.id,
            class_id: selectedClassId,
            date: selectedDate,
            status,
            marked_by: user?.id ?? null
          };
          return fetch('/api/school/mutations', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
            },
            body: JSON.stringify({
              table: 'attendance',
              operation: existing ? 'update' : 'insert',
              recordId: existing?.id,
              record: payload
            })
          });
        })
      );

      const failures = results.filter((r) => r.status === 'rejected').length;
      if (failures > 0) {
        toast.error(`${failures} record(s) failed to save.`);
      } else {
        toast.success(`Attendance saved for all ${filteredStudents.length} students.`);
      }
    } catch {
      toast.error('Failed to save attendance.');
    }

    setIsSavingAll(false);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  const deleteRow = async (student: StudentRow) => {
    const existing = attendanceByStudent.get(student.id);
    if (!existing) {
      return;
    }

    if (!window.confirm(`Delete attendance for ${student.full_name}?`)) {
      return;
    }

    // Optimistic Update
    const previousRecords = [...records];
    setRecords((current) => current.filter((a) => a.id !== existing.id));

    setSavingStudentId(student.id);

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'attendance',
        operation: 'delete',
        recordId: existing.id
      })
    });

    const responsePayload = (await response.json()) as { error?: string };
    if (!response.ok) {
      // Revert optimistic update
      setRecords(previousRecords);
      toast.error(responsePayload.error ?? 'Unable to delete attendance.');
      setSavingStudentId(null);
      return;
    }

    toast.success(`${student.full_name} attendance deleted.`);
    setSavingStudentId(null);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  return (
    <div className="space-y-6 section-reveal">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
        <div className="space-y-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <CalendarCheck2 className="h-4 w-4" />
              Attendance
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Attendance Management</h1>
            <p className="mt-3 text-slate-600">Select year and class, then mark attendance for all students like a spreadsheet.</p>
          </div>

          {/* Bulk action buttons */}
          {filteredStudents.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => markAllStatus('present')}
                className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
              >
                <UserCheck className="h-3.5 w-3.5" /> All Present
              </button>
              <button
                type="button"
                onClick={() => markAllStatus('absent')}
                className="inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
              >
                All Absent
              </button>
              <button
                type="button"
                onClick={() => markAllStatus('late')}
                className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-100"
              >
                All Late
              </button>
              <button
                type="button"
                onClick={() => void saveAll()}
                disabled={isSavingAll}
                className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:opacity-70"
              >
                {isSavingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}
                Save All
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              <Filter className="h-3.5 w-3.5" />
              Attendance Filters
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
                onClick={resetFilters}
                className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm font-semibold text-slate-700">
              Academic Year
              <select
                value={selectedYear}
                onChange={(event) => setSelectedYear(event.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700"
              >
                <option value="">Select year</option>
                {academicYearOptions.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-2 text-sm font-semibold text-slate-700">
              Class
              <select
                value={selectedClassId}
                onChange={(event) => setSelectedClassId(event.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700"
              >
                <option value="">Select class</option>
                {classOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.grade}
                    {row.section ? `-${row.section}` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {showAdvancedFilters ? (
            <label className="space-y-2 text-sm font-semibold text-slate-700">
              Date
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => setSelectedDate(event.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700"
              />
              <p className="text-xs text-slate-500">
                Displayed as {formatSchoolDate(selectedDate, school?.date_format ?? 'ad')} in school pages.
              </p>
            </label>
          ) : null}

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600">{filteredStudents.length} students</span>
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600">{selectedDate || 'No date selected'}</span>
          </div>
        </div>
      </section>

      <section className="panel-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Student</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Status</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Current</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <>
                  {[...Array(8)].map((_, i) => (
                    <tr key={i}>
                      <td className="px-5 py-4">
                        <div className="skeleton h-4 w-36 mb-1" />
                        <div className="skeleton h-3 w-20" />
                      </td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-28 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-6 w-20 rounded-full" /></td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          <div className="skeleton h-7 w-16 rounded-full" />
                          <div className="skeleton h-7 w-16 rounded-full" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </>
              ) : !selectedClassId ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-sm text-slate-500">
                    Select year and class to begin attendance entry.
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-sm text-slate-500">
                    No students found for this class.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const existing = attendanceByStudent.get(student.id);
                  const currentStatus = draftStatusByStudent[student.id] ?? 'present';
                  const rowSaving = savingStudentId === student.id;

                  return (
                    <tr key={student.id}>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">{student.full_name}</p>
                        <p className="text-xs text-slate-500">
                          Grade {student.grade}
                          {student.section ? `-${student.section}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <select
                          value={currentStatus}
                          onChange={(event) =>
                            setDraftStatusByStudent((current) => ({
                              ...current,
                              [student.id]: event.target.value as Database['public']['Enums']['attendance_status']
                            }))
                          }
                          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        >
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                          <option value="late">Late</option>
                          <option value="excused">Excused</option>
                        </select>
                      </td>
                      <td className="px-5 py-4 text-sm text-slate-600">
                        {existing ? <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge[existing.status]}`}>{existing.status}</span> : '-'}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void saveRow(student)}
                            disabled={rowSaving}
                            className="inline-flex items-center gap-1 rounded-full border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 disabled:opacity-60"
                          >
                            {rowSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                            {existing ? 'Update' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteRow(student)}
                            disabled={!existing || rowSaving}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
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
  );
}
