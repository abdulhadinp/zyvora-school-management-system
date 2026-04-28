'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleDollarSign, History, Loader2, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { normalizeGradeOptions } from '@/lib/grade-options';
import { formatSchoolDate, isAcademicYearForFormat } from '@/lib/school/date';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type FeeRow = Database['public']['Tables']['fees']['Row'];
type FeeInsert = Database['public']['Tables']['fees']['Insert'];
type StudentRow = Database['public']['Tables']['students']['Row'];
type ClassRow = Database['public']['Tables']['classes']['Row'];

type DraftFee = {
  feeType: string;
  amount: string;
  dueDate: string;
  paidDate: string;
  status: Database['public']['Enums']['fee_status'];
  paymentMethod: string;
};

const defaultDraftFee: DraftFee = {
  feeType: 'tuition',
  amount: '',
  dueDate: '',
  paidDate: '',
  status: 'unpaid',
  paymentMethod: ''
};

export default function FeesPage() {
  const { school } = useAuth();

  const [rows, setRows] = useState<FeeRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [draftRows, setDraftRows] = useState<Record<string, DraftFee>>({});
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [historyStudent, setHistoryStudent] = useState<StudentRow | null>(null);
  // Bulk-fill state
  const [bulkFeeType, setBulkFeeType] = useState('tuition');
  const [bulkAmount, setBulkAmount] = useState('');
  const [bulkDueDate, setBulkDueDate] = useState('');

  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setRows([]);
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
      const [feesPayload, studentsPayload, classesPayload] = await Promise.all([
        fetchJsonWithCache<{ rows?: FeeRow[]; error?: string }>(
          '/api/school/records?resource=fees',
          { method: 'GET', headers },
          15_000
        ),
        fetchJsonWithCache<{ rows?: StudentRow[]; error?: string }>(
          '/api/school/records?resource=students',
          { method: 'GET', headers },
          15_000
        ),
        fetchJsonWithCache<{ rows?: ClassRow[]; error?: string }>(
          '/api/school/records?resource=classes',
          { method: 'GET', headers },
          15_000
        )
      ]);

      setRows(feesPayload.rows ?? []);
      setStudents(studentsPayload.rows ?? []);
      setClasses(classesPayload.rows ?? []);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load fees data.');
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

  // Latest fee per student (for the spreadsheet row)
  const latestFeeByStudent = useMemo(() => {
    const nextMap = new Map<string, FeeRow>();
    const filteredRows = [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    for (const row of filteredRows) {
      if (!nextMap.has(row.student_id)) nextMap.set(row.student_id, row);
    }
    return nextMap;
  }, [rows]);

  // All fee records per student (for history modal)
  const allFeesByStudent = useMemo(() => {
    const nextMap = new Map<string, FeeRow[]>();
    for (const row of rows) {
      const existing = nextMap.get(row.student_id) ?? [];
      existing.push(row);
      nextMap.set(row.student_id, existing);
    }
    return nextMap;
  }, [rows]);

  const today = new Date().toISOString().slice(0, 10);

  const isOverdue = useCallback(
    (row: FeeRow) => row.status !== 'paid' && !!row.due_date && row.due_date < today,
    [today]
  );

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
    const nextDraftRows: Record<string, DraftFee> = {};
    for (const student of filteredStudents) {
      const existing = latestFeeByStudent.get(student.id);
      nextDraftRows[student.id] = existing
        ? {
            feeType: existing.fee_type,
            amount: String(existing.amount),
            dueDate: existing.due_date ?? '',
            paidDate: existing.paid_date ?? '',
            status: existing.status,
            paymentMethod: existing.payment_method ?? ''
          }
        : { ...defaultDraftFee };
    }
    setDraftRows(nextDraftRows);
  }, [filteredStudents, latestFeeByStudent]);

  const applyBulkFill = () => {
    if (!bulkAmount || Number(bulkAmount) <= 0) {
      toast.error('Enter a valid bulk amount.');
      return;
    }
    setDraftRows((current) => {
      const next = { ...current };
      for (const student of filteredStudents) {
        next[student.id] = {
          ...( next[student.id] ?? defaultDraftFee),
          feeType: bulkFeeType || 'tuition',
          amount: bulkAmount,
          dueDate: bulkDueDate || (next[student.id]?.dueDate ?? ''),
          status: 'unpaid'
        };
      }
      return next;
    });
    toast.success('Bulk values applied to all students in this class.');
  };

  const setDraftField = (studentId: string, field: keyof DraftFee, value: string) => {
    setDraftRows((current) => ({
      ...current,
      [studentId]: {
        ...(current[studentId] ?? defaultDraftFee),
        [field]: value
      }
    }));
  };

  const saveRow = async (student: StudentRow) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    const draft = draftRows[student.id] ?? defaultDraftFee;
    const amount = Number(draft.amount);

    if (!draft.feeType.trim()) {
      toast.error(`Fee type is required for ${student.full_name}.`);
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error(`Enter a valid amount for ${student.full_name}.`);
      return;
    }

    const existing = latestFeeByStudent.get(student.id);
    setSavingStudentId(student.id);

    const payload: FeeInsert = {
      school_id: school.id,
      student_id: student.id,
      fee_type: draft.feeType.trim(),
      amount,
      due_date: draft.dueDate || null,
      paid_date: draft.paidDate || null,
      status: draft.status,
      payment_method: draft.paymentMethod.trim() || null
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
        table: 'fees',
        operation: existing ? 'update' : 'insert',
        recordId: existing?.id,
        record: payload
      })
    });

    const responsePayload = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(responsePayload.error ?? 'Unable to save fee record.');
      setSavingStudentId(null);
      return;
    }

    toast.success(existing ? `${student.full_name} fee updated.` : `${student.full_name} fee saved.`);
    setSavingStudentId(null);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  const deleteRow = async (student: StudentRow) => {
    const existing = latestFeeByStudent.get(student.id);
    if (!existing) {
      return;
    }

    if (!window.confirm(`Delete latest fee record for ${student.full_name}?`)) {
      return;
    }

    // Optimistic Update
    const previousRows = [...rows];
    setRows((current) => current.filter((f) => f.id !== existing.id));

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
        table: 'fees',
        operation: 'delete',
        recordId: existing.id
      })
    });

    const responsePayload = (await response.json()) as { error?: string };
    if (!response.ok) {
      // Revert optimistic update
      setRows(previousRows);
      toast.error(responsePayload.error ?? 'Unable to delete fee record.');
      setSavingStudentId(null);
      return;
    }

    toast.success(`${student.full_name} fee deleted.`);
    setSavingStudentId(null);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  const visibleStudents = useMemo(() => {
    if (!overdueOnly) return filteredStudents;
    return filteredStudents.filter((s) => {
      const fee = latestFeeByStudent.get(s.id);
      return fee ? isOverdue(fee) : false;
    });
  }, [filteredStudents, latestFeeByStudent, overdueOnly, isOverdue]);

  const feeStats = useMemo(() => {
    const latestFees = visibleStudents.map((student) => latestFeeByStudent.get(student.id)).filter((fee): fee is FeeRow => Boolean(fee));
    const paidCount = latestFees.filter((fee) => fee.status === 'paid').length;
    const overdueCount = latestFees.filter((fee) => fee.status !== 'paid' && !!fee.due_date && fee.due_date < today).length;
    const outstandingBalance = latestFees.filter((fee) => fee.status !== 'paid').reduce((sum, fee) => sum + Number(fee.amount), 0);

    return { total: latestFees.length, paidCount, overdueCount, outstandingBalance };
  }, [latestFeeByStudent, today, visibleStudents]);

  return (
    <div className="space-y-6 section-reveal">
      <section className="panel-surface bg-gradient-to-br from-white via-amber-50 to-white p-6 lg:p-8">
        <div className="space-y-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <CircleDollarSign className="h-4 w-4" />
              Fees
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Fee Management</h1>
            <p className="mt-3 text-slate-600">Select year and class, then manage student fee records in spreadsheet view.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="space-y-2 text-sm font-semibold text-slate-700">
              Academic Year
              <select value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                <option value="">Select year</option>
                {academicYearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label className="space-y-2 text-sm font-semibold text-slate-700">
              Class
              <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
                <option value="">Select class</option>
                {classOptions.map((row) => <option key={row.id} value={row.id}>{row.grade}{row.section ? `-${row.section}` : ''}</option>)}
              </select>
            </label>
            <div className="rounded-[1.5rem] border border-sky-200/70 bg-gradient-to-br from-sky-50 to-white p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Records</p>
              <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">{feeStats.total}</p>
              <p className="text-sm text-slate-600">Latest fee rows in the selected class</p>
            </div>
            <div className="rounded-[1.5rem] border border-emerald-200/70 bg-gradient-to-br from-emerald-50 to-white p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Paid</p>
              <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">{feeStats.paidCount}</p>
              <p className="text-sm text-slate-600">Completed payments</p>
            </div>
            <div className="rounded-[1.5rem] border border-rose-200/70 bg-gradient-to-br from-rose-50 to-white p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Overdue</p>
              <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">{feeStats.overdueCount}</p>
              <p className="text-sm text-slate-600">Needs follow-up</p>
            </div>
            <div className="rounded-[1.5rem] border border-amber-200/70 bg-gradient-to-br from-amber-50 to-white p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Outstanding</p>
              <p className="mt-2 font-heading text-3xl font-semibold text-slate-950">NPR {feeStats.outstandingBalance.toFixed(0)}</p>
              <p className="text-sm text-slate-600">Filtered class balance</p>
            </div>
          </div>

          {/* Bulk fill bar */}
          {filteredStudents.length > 0 && (
            <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-brand-100 bg-white/80 p-4 backdrop-blur">
              <p className="w-full text-xs font-semibold uppercase tracking-widest text-brand-700">Bulk Fill for All Students</p>
              <div className="flex flex-1 flex-wrap gap-3">
                <input value={bulkFeeType} onChange={(e) => setBulkFeeType(e.target.value)} placeholder="Fee type" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 w-32" />
                <input type="number" value={bulkAmount} onChange={(e) => setBulkAmount(e.target.value)} placeholder="Amount" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 w-28" />
                <input type="date" value={bulkDueDate} onChange={(e) => setBulkDueDate(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700" />
                <button type="button" onClick={applyBulkFill} className="rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-brand-700">Apply to All</button>
              </div>
            </div>
          )}

          {/* Overdue filter */}
          {filteredStudents.length > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
              <input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} className="rounded" />
              Show overdue only
            </label>
          )}
        </div>
      </section>

      <section className="panel-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Student</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Fee Type</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Amount</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Due Date</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Paid Date</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Status</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Method</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <>
                  {[...Array(8)].map((_, i) => (
                    <tr key={i}>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-32 mb-1" /><div className="skeleton h-3 w-20" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-28 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-24 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-28 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-28 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-24 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-24 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="flex justify-end gap-2"><div className="skeleton h-7 w-16 rounded-full" /><div className="skeleton h-7 w-16 rounded-full" /></div></td>
                    </tr>
                  ))}
                </>
              ) : !selectedClassId ? (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">Select year and class to begin fee entry.</td></tr>
              ) : visibleStudents.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">{overdueOnly ? 'No overdue fees in this class.' : 'No students found for this class.'}</td></tr>
              ) : (
                visibleStudents.map((student) => {
                  const draft = draftRows[student.id] ?? defaultDraftFee;
                  const existing = latestFeeByStudent.get(student.id);
                  const overdue = existing ? isOverdue(existing) : false;
                  const rowSaving = savingStudentId === student.id;
                  const historyCount = (allFeesByStudent.get(student.id) ?? []).length;

                  return (
                    <tr key={student.id} className={overdue ? 'bg-rose-50/40' : ''}>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">{student.full_name}</p>
                        <p className="text-xs text-slate-500">Grade {student.grade}{student.section ? `-${student.section}` : ''}</p>
                        {overdue && <span className="mt-1 inline-block rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-600">Overdue</span>}
                      </td>
                      <td className="px-5 py-4"><input value={draft.feeType} onChange={(e) => setDraftField(student.id, 'feeType', e.target.value)} className="w-36 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700" /></td>
                      <td className="px-5 py-4"><input type="number" step="0.01" value={draft.amount} onChange={(e) => setDraftField(student.id, 'amount', e.target.value)} className="w-32 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700" /></td>
                      <td className="px-5 py-4"><input type="date" value={draft.dueDate} onChange={(e) => setDraftField(student.id, 'dueDate', e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700" /></td>
                      <td className="px-5 py-4"><input type="date" value={draft.paidDate} onChange={(e) => setDraftField(student.id, 'paidDate', e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700" /></td>
                      <td className="px-5 py-4">
                        <select value={draft.status} onChange={(e) => setDraftField(student.id, 'status', e.target.value as Database['public']['Enums']['fee_status'])} className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">
                          <option value="unpaid">Unpaid</option>
                          <option value="partial">Partial</option>
                          <option value="paid">Paid</option>
                        </select>
                      </td>
                      <td className="px-5 py-4"><input value={draft.paymentMethod} onChange={(e) => setDraftField(student.id, 'paymentMethod', e.target.value)} className="w-32 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700" /></td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => setHistoryStudent(student)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-brand-200 hover:text-brand-700">
                            <History className="h-3.5 w-3.5" />{historyCount > 0 ? historyCount : ''}
                          </button>
                          <button type="button" onClick={() => void saveRow(student)} disabled={rowSaving} className="inline-flex items-center gap-1 rounded-full border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 disabled:opacity-60">
                            {rowSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}{existing ? 'Update' : 'Save'}
                          </button>
                          <button type="button" onClick={() => void deleteRow(student)} disabled={!existing || rowSaving} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50">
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

      {/* Fee History Modal */}
      {historyStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl panel-surface">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="font-heading text-xl font-semibold text-slate-950">Fee History</h2>
                <p className="text-sm text-slate-500">{historyStudent.full_name}</p>
              </div>
              <button type="button" onClick={() => setHistoryStudent(null)} className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:text-rose-600"><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-96 overflow-y-auto p-6">
              {(allFeesByStudent.get(historyStudent.id) ?? []).length === 0 ? (
                <p className="text-center text-sm text-slate-400">No fee records found.</p>
              ) : (
                <table className="min-w-full text-sm">
                  <thead><tr className="border-b border-slate-100">
                    <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Type</th>
                    <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Amount</th>
                    <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Due</th>
                    <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Status</th>
                    <th className="pb-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Paid</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {(allFeesByStudent.get(historyStudent.id) ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((fee) => (
                      <tr key={fee.id}>
                        <td className="py-2 pr-4 font-medium text-slate-800">{fee.fee_type}</td>
                        <td className="py-2 pr-4 text-slate-700">NPR {Number(fee.amount).toLocaleString()}</td>
                        <td className="py-2 pr-4 text-slate-500">{fee.due_date ? formatSchoolDate(fee.due_date, school?.date_format ?? 'ad') : '—'}</td>
                        <td className="py-2 pr-4">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ fee.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : fee.status === 'partial' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>{fee.status}</span>
                        </td>
                        <td className="py-2 text-slate-500">{fee.paid_date ? formatSchoolDate(fee.paid_date, school?.date_format ?? 'ad') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
