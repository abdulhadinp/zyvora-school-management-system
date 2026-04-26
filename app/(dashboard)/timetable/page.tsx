'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarRange, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase/client';
import { timetableFormSchema, type TimetableFormValues } from '@/lib/validations/academic';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type TimetableRow = Database['public']['Tables']['timetable']['Row'];
type TimetableInsert = Database['public']['Tables']['timetable']['Insert'];
type ClassRow = Database['public']['Tables']['classes']['Row'];
type SubjectRow = Database['public']['Tables']['subjects']['Row'];
type TeacherRow = Database['public']['Tables']['teachers']['Row'];

const weekdayLabel = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const defaultValues: TimetableFormValues = {
  classId: '',
  subjectId: '',
  teacherId: '',
  dayOfWeek: 1,
  periodNumber: 1,
  startTime: '10:00',
  endTime: '10:45'
};

export default function TimetablePage() {
  const { school } = useAuth();
  const [rows, setRows] = useState<TimetableRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TimetableRow | null>(null);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<TimetableFormValues>({
    resolver: zodResolver(timetableFormSchema),
    defaultValues
  });

  const fetchData = useCallback(async () => {
    if (!school?.id) {
      setRows([]);
      setClasses([]);
      setSubjects([]);
      setTeachers([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const [timetableResponse, classesResponse, subjectsResponse, teachersResponse] = await Promise.all([
      fetch('/api/school/records?resource=timetable', { method: 'GET', headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined, cache: 'no-store' }),
      fetch('/api/school/records?resource=classes', { method: 'GET', headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined, cache: 'no-store' }),
      fetch('/api/school/records?resource=subjects', { method: 'GET', headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined, cache: 'no-store' }),
      fetch('/api/school/records?resource=teachers', { method: 'GET', headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined, cache: 'no-store' })
    ]);

    const timetablePayload = (await timetableResponse.json()) as { rows?: TimetableRow[]; error?: string };
    const classesPayload = (await classesResponse.json()) as { rows?: ClassRow[]; error?: string };
    const subjectsPayload = (await subjectsResponse.json()) as { rows?: SubjectRow[]; error?: string };
    const teachersPayload = (await teachersResponse.json()) as { rows?: TeacherRow[]; error?: string };

    if (!timetableResponse.ok) toast.error(timetablePayload.error ?? 'Unable to load timetable.');
    if (!classesResponse.ok) toast.error(classesPayload.error ?? 'Unable to load classes.');
    if (!subjectsResponse.ok) toast.error(subjectsPayload.error ?? 'Unable to load subjects.');
    if (!teachersResponse.ok) toast.error(teachersPayload.error ?? 'Unable to load teachers.');

    setRows(timetablePayload.rows ?? []);
    setClasses(classesPayload.rows ?? []);
    setSubjects(subjectsPayload.rows ?? []);
    setTeachers(teachersPayload.rows ?? []);
    setLoading(false);
  }, [school?.id]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const onSubmit = handleSubmit(async (values) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    setSaving(true);
    const payload: TimetableInsert = {
      school_id: school.id,
      class_id: values.classId,
      subject_id: values.subjectId,
      teacher_id: values.teacherId?.trim() || null,
      day_of_week: values.dayOfWeek,
      period_number: values.periodNumber,
      start_time: values.startTime,
      end_time: values.endTime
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
        table: 'timetable',
        operation: editing ? 'update' : 'insert',
        recordId: editing?.id,
        record: payload
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };

    if (!response.ok) {
      toast.error(payloadResponse.error ?? 'Unable to save timetable entry.');
      setSaving(false);
      return;
    }

    toast.success(editing ? 'Timetable updated.' : 'Timetable entry created.');

    setSaving(false);
    setOpen(false);
    setEditing(null);
    reset(defaultValues);
    void fetchData();
  });

  const editRow = (row: TimetableRow) => {
    setEditing(row);
    reset({
      classId: row.class_id,
      subjectId: row.subject_id,
      teacherId: row.teacher_id ?? '',
      dayOfWeek: row.day_of_week,
      periodNumber: row.period_number,
      startTime: row.start_time,
      endTime: row.end_time
    });
    setOpen(true);
  };

  const deleteRow = async (row: TimetableRow) => {
    if (!window.confirm('Delete this timetable entry?')) {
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
        table: 'timetable',
        operation: 'delete',
        recordId: row.id
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(payloadResponse.error ?? 'Unable to delete timetable entry.');
      return;
    }

    toast.success('Timetable entry deleted.');
    void fetchData();
  };

  const classMap = new Map(classes.map((item) => [item.id, `${item.grade}${item.section ? `-${item.section}` : ''}`]));
  const subjectMap = new Map(subjects.map((item) => [item.id, item.name]));
  const teacherMap = new Map(teachers.map((item) => [item.user_id ?? item.id, item.full_name]));

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft lg:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <CalendarRange className="h-4 w-4" />
              Timetable
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Timetable Management</h1>
            <p className="mt-3 text-slate-600">Plan class routines by day and period.</p>
          </div>
          <button type="button" onClick={() => { setEditing(null); reset(defaultValues); setOpen(true); }} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft">
            <Plus className="h-4 w-4" /> Add Entry
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-soft">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Day</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Period</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Class</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Subject</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Teacher</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Time</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading timetable...</span></td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">No timetable entries found.</td></tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-5 py-4 text-sm text-slate-600">{weekdayLabel[row.day_of_week] ?? row.day_of_week}</td>
                    <td className="px-5 py-4 text-sm font-semibold text-slate-900">{row.period_number}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{classMap.get(row.class_id) ?? row.class_id}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{subjectMap.get(row.subject_id) ?? row.subject_id}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{(row.teacher_id ? teacherMap.get(row.teacher_id) : null) ?? '-'}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{row.start_time} - {row.end_time}</td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => editRow(row)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                        <button type="button" onClick={() => void deleteRow(row)} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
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
          <div className="w-full max-w-3xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft lg:p-8">
            <h2 className="font-heading text-2xl font-semibold text-slate-950">{editing ? 'Edit Timetable Entry' : 'Create Timetable Entry'}</h2>
            <form className="mt-6 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm font-semibold text-slate-700">Class
                  <select {...register('classId')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                    <option value="">Select class</option>
                    {classes.map((item) => <option key={item.id} value={item.id}>{item.grade}{item.section ? `-${item.section}` : ''}</option>)}
                  </select>
                  {errors.classId ? <span className="text-xs text-rose-600">{errors.classId.message}</span> : null}
                </label>

                <label className="space-y-2 text-sm font-semibold text-slate-700">Subject
                  <select {...register('subjectId')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                    <option value="">Select subject</option>
                    {subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  {errors.subjectId ? <span className="text-xs text-rose-600">{errors.subjectId.message}</span> : null}
                </label>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <label className="space-y-2 text-sm font-semibold text-slate-700">Teacher
                  <select {...register('teacherId')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                    <option value="">Unassigned</option>
                    {teachers.map((item) => <option key={item.id} value={item.user_id ?? ''}>{item.full_name}</option>)}
                  </select>
                  {errors.teacherId ? <span className="text-xs text-rose-600">{errors.teacherId.message}</span> : null}
                </label>

                <label className="space-y-2 text-sm font-semibold text-slate-700">Day of Week
                  <select {...register('dayOfWeek')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                    {weekdayLabel.map((label, index) => <option key={label} value={index}>{label}</option>)}
                  </select>
                  {errors.dayOfWeek ? <span className="text-xs text-rose-600">{errors.dayOfWeek.message}</span> : null}
                </label>

                <label className="space-y-2 text-sm font-semibold text-slate-700">Period
                  <input type="number" min={1} {...register('periodNumber')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />
                  {errors.periodNumber ? <span className="text-xs text-rose-600">{errors.periodNumber.message}</span> : null}
                </label>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm font-semibold text-slate-700">Start Time
                  <input type="time" {...register('startTime')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />
                </label>

                <label className="space-y-2 text-sm font-semibold text-slate-700">End Time
                  <input type="time" {...register('endTime')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />
                </label>
              </div>

              <div className="mt-2 flex items-center justify-end gap-3">
                <button type="button" onClick={() => { setOpen(false); setEditing(null); reset(defaultValues); }} className="rounded-full border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-70">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{editing ? 'Update' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
