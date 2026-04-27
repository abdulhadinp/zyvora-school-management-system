'use client';

import { useCallback, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Archive,
  CheckCircle,
  Database,
  Download,
  FileSpreadsheet,
  Filter,
  Loader2,
  Shield
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase/client';

const supabase = createClient();

type ExportScope =
  | 'all'
  | 'students'
  | 'teachers'
  | 'classes'
  | 'fees'
  | 'results'
  | 'attendance'
  | 'subjects'
  | 'exams'
  | 'notices';

const SCOPES: { value: ExportScope; label: string; description: string }[] = [
  { value: 'all', label: 'Master Export (All Data)', description: 'Every table — students, teachers, fees, results, attendance, notices & more' },
  { value: 'students', label: 'Students', description: 'All student records with contact and academic info' },
  { value: 'teachers', label: 'Teachers', description: 'All teacher records and assignments' },
  { value: 'classes', label: 'Classes', description: 'All class configurations across academic years' },
  { value: 'fees', label: 'Fees', description: 'All fee records and payment statuses' },
  { value: 'results', label: 'Results & Marks', description: 'All exam results and subject marks' },
  { value: 'attendance', label: 'Attendance', description: 'All attendance records' },
  { value: 'subjects', label: 'Subjects', description: 'Subject catalog' },
  { value: 'exams', label: 'Exams', description: 'Exam schedule and details' },
  { value: 'notices', label: 'Notices', description: 'All school notices and announcements' }
];

async function getAuthHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? '';
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

function flattenRows(rows: unknown[]): Record<string, unknown>[] {
  return (rows as Record<string, unknown>[]).map((row) => {
    const flat: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        flat[k] = JSON.stringify(v);
      } else if (Array.isArray(v)) {
        flat[k] = v.join(', ');
      } else {
        flat[k] = v;
      }
    }
    return flat;
  });
}

export default function ReportsPage() {
  const { school } = useAuth();
  const [selectedScope, setSelectedScope] = useState<ExportScope>('all');
  const [academicYearFilter, setAcademicYearFilter] = useState('');
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<{ scope: string; rows: number; ts: string } | null>(null);

  const runExport = useCallback(async () => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    setExporting(true);
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams({ scope: selectedScope });
      if (academicYearFilter.trim()) params.set('academicYear', academicYearFilter.trim());

      const response = await fetch(`/api/school/export?${params.toString()}`, {
        method: 'GET',
        headers,
        cache: 'no-store'
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        data?: Record<string, unknown[]>;
        meta?: Record<string, number>;
        exportedAt?: string;
      };

      if (!response.ok || !payload.data) {
        toast.error(payload.error ?? 'Export failed.');
        setExporting(false);
        return;
      }

      const wb = XLSX.utils.book_new();
      let totalRows = 0;

      for (const [tableName, rows] of Object.entries(payload.data)) {
        if (!rows || rows.length === 0) continue;
        const flat = flattenRows(rows);
        const ws = XLSX.utils.json_to_sheet(flat);

        // Auto-fit column widths
        const cols = Object.keys(flat[0] ?? {});
        ws['!cols'] = cols.map((col) => ({
          wch: Math.max(col.length + 2, 14)
        }));

        // Sheet name max 31 chars
        const sheetName = tableName.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 31);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        totalRows += rows.length;
      }

      if (wb.SheetNames.length === 0) {
        toast.error('No data found for the selected filters.');
        setExporting(false);
        return;
      }

      const ts = new Date().toISOString().slice(0, 10);
      const filename =
        selectedScope === 'all'
          ? `${school.name ?? 'school'}-FULL-EXPORT-${ts}.xlsx`
          : `${school.name ?? 'school'}-${selectedScope}-${ts}.xlsx`;

      XLSX.writeFile(wb, filename);
      const summary = { scope: selectedScope, rows: totalRows, ts: new Date().toLocaleString() };
      setLastExport(summary);
      toast.success(`Exported ${totalRows.toLocaleString()} records across ${wb.SheetNames.length} sheet(s).`);
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
    setExporting(false);
  }, [school, selectedScope, academicYearFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <FileSpreadsheet className="h-4 w-4" />
              Export Center
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Data Export & Reports</h1>
            <p className="mt-3 max-w-2xl text-slate-600">
              Export any subset of school data to Excel with one click. Use the Master Export to download everything — including historical records — as a single multi-sheet workbook. Data is permanently stored and never auto-deleted.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <Shield className="h-4 w-4 shrink-0" />
            <span>All data is permanently stored. Nothing is auto-deleted.</span>
          </div>
        </div>
      </section>

      {/* Master Export notice */}
      <section className="panel-surface p-6 lg:p-8">
        <div className="flex items-start gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold text-amber-900">Leaving the system?</p>
            <p className="mt-1 text-sm text-amber-800">
              Select <strong>Master Export (All Data)</strong> below, click Export, and download the full workbook. It contains every student, teacher, class, fee, result, attendance, and notice record from the beginning — ready to archive offline.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-3">
          {/* Scope selector */}
          <div className="lg:col-span-2 space-y-3">
            <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <Database className="h-4 w-4" /> Select what to export
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {SCOPES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setSelectedScope(s.value)}
                  className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                    selectedScope === s.value
                      ? 'border-brand-300 bg-brand-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {selectedScope === s.value ? (
                    <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                  ) : (
                    <div className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-slate-300" />
                  )}
                  <div>
                    <p className={`text-sm font-semibold ${selectedScope === s.value ? 'text-brand-700' : 'text-slate-900'}`}>
                      {s.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{s.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Filters + Action */}
          <div className="space-y-4">
            <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <Filter className="h-4 w-4" /> Optional filters
            </p>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Academic Year</span>
              <input
                type="text"
                value={academicYearFilter}
                onChange={(e) => setAcademicYearFilter(e.target.value)}
                placeholder="e.g. 2026 or 2025-26"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none focus:border-brand-300"
              />
              <p className="mt-1 text-xs text-slate-400">Leave blank to export all years</p>
            </label>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">What you&apos;ll get</p>
              <p>• Excel file (.xlsx) with separate sheets per data type</p>
              <p>• Auto-sized columns for readability</p>
              <p>• All fields including timestamps & IDs</p>
              <p>• Instant client-side download — no email needed</p>
            </div>

            <button
              type="button"
              onClick={() => void runExport()}
              disabled={exporting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {exporting ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Exporting data…</>
              ) : selectedScope === 'all' ? (
                <><Archive className="h-4 w-4" /> Full Master Export</>
              ) : (
                <><Download className="h-4 w-4" /> Export {SCOPES.find((s) => s.value === selectedScope)?.label}</>
              )}
            </button>

            {lastExport && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                <p className="font-semibold">Last export</p>
                <p className="mt-1 text-xs">{lastExport.scope} · {lastExport.rows.toLocaleString()} records</p>
                <p className="text-xs text-emerald-600">{lastExport.ts}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Quick table exports */}
      <section className="panel-surface p-6 lg:p-8">
        <h2 className="font-heading text-2xl font-semibold text-slate-950">Quick Single-Table Exports</h2>
        <p className="mt-2 text-sm text-slate-500">Click any card to instantly download that dataset as an Excel file.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {SCOPES.filter((s) => s.value !== 'all').map((s) => (
            <button
              key={s.value}
              type="button"
              disabled={exporting}
              onClick={() => { setSelectedScope(s.value); void runExport(); }}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-brand-200 hover:bg-brand-50 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-brand-500" />
              <div>
                <p className="text-sm font-semibold text-slate-900">{s.label}</p>
                <p className="text-xs text-slate-500">{s.description.slice(0, 40)}…</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
