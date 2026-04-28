'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Megaphone, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { formatSchoolDateTime } from '@/lib/school/date';
import { noticeFormSchema, type NoticeFormValues } from '@/lib/validations/academic';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type NoticeRow = Database['public']['Tables']['notices']['Row'];
type NoticeInsert = Database['public']['Tables']['notices']['Insert'];

const defaultValues: NoticeFormValues = {
  title: '',
  content: '',
  targetRole: 'all',
  isPinned: false
};

export default function NoticesPage() {
  const { school, user } = useAuth();
  const [rows, setRows] = useState<NoticeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<NoticeRow | null>(null);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<NoticeFormValues>({
    resolver: zodResolver(noticeFormSchema),
    defaultValues
  });

  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setRows([]);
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
      const payload = await fetchJsonWithCache<{ rows?: NoticeRow[]; error?: string }>(
        '/api/school/records?resource=notices',
        { method: 'GET', headers },
        12_000
      );

      setRows(payload.rows ?? []);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load notices.');
      if (!silent) {
        setLoading(false);
      }
    }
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
    const payload: NoticeInsert = {
      school_id: school.id,
      title: values.title,
      content: values.content,
      target_role: values.targetRole,
      created_by: user?.id ?? null,
      is_pinned: values.isPinned ?? false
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
        table: 'notices',
        operation: editing ? 'update' : 'insert',
        recordId: editing?.id,
        record: payload
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };

    if (!response.ok) {
      toast.error(payloadResponse.error ?? 'Unable to save notice.');
      setSaving(false);
      return;
    }

    toast.success(editing ? 'Notice updated.' : 'Notice created.');

    setSaving(false);
    setOpen(false);
    setEditing(null);
    reset(defaultValues);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  });

  const editRow = (row: NoticeRow) => {
    setEditing(row);
    reset({
      title: row.title,
      content: row.content,
      targetRole: row.target_role,
      isPinned: row.is_pinned
    });
    setOpen(true);
  };

  const deleteRow = async (row: NoticeRow) => {
    if (!window.confirm('Delete this notice?')) {
      return;
    }

    // Optimistic Update
    const previousRows = [...rows];
    setRows((current) => current.filter((r) => r.id !== row.id));

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'notices',
        operation: 'delete',
        recordId: row.id
      })
    });

    const payloadResponse = (await response.json()) as { error?: string };
    if (!response.ok) {
      // Revert optimistic update
      setRows(previousRows);
      toast.error(payloadResponse.error ?? 'Unable to delete notice.');
      return;
    }

    toast.success('Notice deleted.');
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-amber-50 p-6 lg:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700"><Megaphone className="h-4 w-4" />Notices</div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Notice Management</h1>
            <p className="mt-3 text-slate-600">Publish announcements by target audience.</p>
          </div>
          <button type="button" onClick={() => { setEditing(null); reset(defaultValues); setOpen(true); }} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft"><Plus className="h-4 w-4" />Create Notice</button>
        </div>
      </section>

      <section className="grid gap-4">
        {loading ? (
          <div className="panel-surface p-10 text-center text-sm text-slate-500"><span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading notices...</span></div>
        ) : rows.length === 0 ? (
          <div className="panel-surface p-10 text-center text-sm text-slate-500">No notices found.</div>
        ) : (
          rows.map((row) => (
            <article key={row.id} className="panel-surface p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-heading text-2xl font-semibold text-slate-950">{row.title}</h2>
                    {row.is_pinned ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700"><Pin className="h-3.5 w-3.5" />Pinned</span> : null}
                  </div>
                  <p className="mt-2 text-sm text-slate-500">
                    Target: {row.target_role} • {formatSchoolDateTime(row.created_at, school?.date_format ?? 'ad')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => editRow(row)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                  <button type="button" onClick={() => void deleteRow(row)} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                </div>
              </div>
              <p className="mt-4 whitespace-pre-wrap text-slate-700">{row.content}</p>
            </article>
          ))
        )}
      </section>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-3xl panel-surface p-6 lg:p-8">
            <h2 className="font-heading text-2xl font-semibold text-slate-950">{editing ? 'Edit Notice' : 'Create Notice'}</h2>
            <form className="mt-6 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
              <label className="space-y-2 text-sm font-semibold text-slate-700">Title<input {...register('title')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />{errors.title ? <span className="text-xs text-rose-600">{errors.title.message}</span> : null}</label>

              <label className="space-y-2 text-sm font-semibold text-slate-700">Content<textarea rows={6} {...register('content')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700" />{errors.content ? <span className="text-xs text-rose-600">{errors.content.message}</span> : null}</label>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm font-semibold text-slate-700">Target Role<select {...register('targetRole')} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700"><option value="all">All</option><option value="school_admin">School Admin</option><option value="teacher">Teacher</option><option value="parent">Parent</option><option value="student">Student</option><option value="super_admin">Super Admin</option></select></label>
                <label className="flex items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700"><input type="checkbox" {...register('isPinned')} />Pin this notice</label>
              </div>

              <div className="mt-2 flex items-center justify-end gap-3"><button type="button" onClick={() => { setOpen(false); setEditing(null); reset(defaultValues); }} className="rounded-full border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700">Cancel</button><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-70">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{editing ? 'Update' : 'Save'}</button></div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
