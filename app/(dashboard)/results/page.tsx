'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ChangeEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { BarChart3, ChevronDown, ChevronUp, Download, FileUp, Filter, Loader2, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { isAcademicYearForFormat } from '@/lib/school/date';
import type { Database } from '@/types/database.types';

const supabase = createClient();

type ResultRow = Database['public']['Tables']['results']['Row'];
type ResultInsert = Database['public']['Tables']['results']['Insert'];
type StudentRow = Database['public']['Tables']['students']['Row'];
type ExamRow = Database['public']['Tables']['exams']['Row'];
type SubjectRow = Database['public']['Tables']['subjects']['Row'];
type ClassRow = Database['public']['Tables']['classes']['Row'];

type ResultWithRelations = ResultRow & {
  students?: Pick<StudentRow, 'full_name' | 'grade' | 'section'> | null;
  exams?: Pick<ExamRow, 'name' | 'academic_year'> | null;
  subjects?: Pick<SubjectRow, 'name' | 'code'> | null;
};

type DraftMark = {
  marksObtained: string;
  fullMarks: string;
  grade: string;
  remarks: string;
};

const defaultDraft: DraftMark = {
  marksObtained: '',
  fullMarks: '100',
  grade: '',
  remarks: ''
};

export default function ResultsPage() {
  return (
    <Suspense fallback={<ResultsFallback />}>
      <ResultsPageContent />
    </Suspense>
  );
}

function ResultsPageContent() {
  const { school } = useAuth();
  const searchParams = useSearchParams();

  const [results, setResults] = useState<ResultWithRelations[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [draftRows, setDraftRows] = useState<Record<string, DraftMark>>({});

  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setResults([]);
      setStudents([]);
      setClasses([]);
      setExams([]);
      setSubjects([]);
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
      const [resultsPayload, studentsPayload, classesPayload, examsPayload, subjectsPayload] = await Promise.all([
        fetchJsonWithCache<{ rows?: ResultWithRelations[]; error?: string }>(
          '/api/school/records?resource=results',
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
        ),
        fetchJsonWithCache<{ rows?: ExamRow[]; error?: string }>(
          '/api/school/records?resource=exams',
          { method: 'GET', headers },
          15_000
        ),
        fetchJsonWithCache<{ rows?: SubjectRow[]; error?: string }>(
          '/api/school/records?resource=subjects',
          { method: 'GET', headers },
          15_000
        )
      ]);

      setResults(resultsPayload.rows ?? []);
      setStudents(studentsPayload.rows ?? []);
      setClasses(classesPayload.rows ?? []);
      setExams(examsPayload.rows ?? []);
      setSubjects(subjectsPayload.rows ?? []);
      if (!silent) {
        setLoading(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load result data.');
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
    return classes
      .filter((row) => (!selectedYear || row.academic_year === selectedYear) && isAcademicYearForFormat(row.academic_year, school?.date_format ?? 'ad'))
      .sort((a, b) => {
        const gradeCompare = String(a.grade).localeCompare(String(b.grade), undefined, { numeric: true });
        if (gradeCompare !== 0) {
          return gradeCompare;
        }
        return String(a.section ?? '').localeCompare(String(b.section ?? ''));
      });
  }, [classes, school?.date_format, selectedYear]);

  const filteredStudents = useMemo(() => {
    if (!selectedClassId) {
      return [] as StudentRow[];
    }

    return students
      .filter((student) => student.class_id === selectedClassId)
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [selectedClassId, students]);

  const existingResultByStudent = useMemo(() => {
    const nextMap = new Map<string, ResultWithRelations>();

    if (!selectedExamId || !selectedSubjectId) {
      return nextMap;
    }

    for (const row of results) {
      if (row.exam_id === selectedExamId && row.subject_id === selectedSubjectId) {
        nextMap.set(row.student_id, row);
      }
    }

    return nextMap;
  }, [results, selectedExamId, selectedSubjectId]);

  useEffect(() => {
    if (!classes.length) {
      return;
    }

    if (selectedYear) {
      return;
    }

    const yearFromQuery = searchParams.get('academicYear') ?? '';
    const fallbackYear = yearFromQuery || academicYearOptions[0] || '';
    if (fallbackYear) {
      setSelectedYear(fallbackYear);
    }
  }, [academicYearOptions, classes.length, searchParams, selectedYear]);

  useEffect(() => {
    if (!classOptions.length) {
      setSelectedClassId('');
      return;
    }

    if (selectedClassId && classOptions.some((row) => row.id === selectedClassId)) {
      return;
    }

    const classIdFromQuery = searchParams.get('classId') ?? '';
    if (classIdFromQuery && classOptions.some((row) => row.id === classIdFromQuery)) {
      setSelectedClassId(classIdFromQuery);
      return;
    }

    const gradeFromQuery = searchParams.get('grade') ?? '';
    const sectionFromQuery = searchParams.get('section') ?? '';
    const matchedClass = classOptions.find((row) => {
      const gradeMatches = !gradeFromQuery || row.grade === gradeFromQuery;
      const sectionMatches = !sectionFromQuery || sectionFromQuery === 'all' || (row.section ?? '') === sectionFromQuery;
      return gradeMatches && sectionMatches;
    });

    setSelectedClassId(matchedClass?.id ?? classOptions[0]?.id ?? '');
  }, [classOptions, searchParams, selectedClassId]);

  const examOptions = useMemo(
    () => exams.filter((row) => (!selectedYear || row.academic_year === selectedYear) && isAcademicYearForFormat(row.academic_year, school?.date_format ?? 'ad')),
    [exams, school?.date_format, selectedYear]
  );

  useEffect(() => {
    if (!examOptions.length) {
      setSelectedExamId('');
      return;
    }

    if (!selectedExamId || !examOptions.some((row) => row.id === selectedExamId)) {
      setSelectedExamId(examOptions[0].id);
    }
  }, [examOptions, selectedExamId]);

  useEffect(() => {
    if (!selectedSubjectId && subjects.length > 0) {
      setSelectedSubjectId(subjects[0].id);
    }
  }, [selectedSubjectId, subjects]);

  useEffect(() => {
    const nextDraftRows: Record<string, DraftMark> = {};

    for (const student of filteredStudents) {
      const existing = existingResultByStudent.get(student.id);
      nextDraftRows[student.id] = existing
        ? {
            marksObtained: String(existing.marks_obtained),
            fullMarks: String(existing.full_marks),
            grade: existing.grade ?? '',
            remarks: existing.remarks ?? ''
          }
        : { ...defaultDraft };
    }

    setDraftRows(nextDraftRows);
  }, [existingResultByStudent, filteredStudents]);

  const setDraftField = (studentId: string, field: keyof DraftMark, value: string) => {
    setDraftRows((current) => ({
      ...current,
      [studentId]: {
        ...(current[studentId] ?? defaultDraft),
        [field]: value
      }
    }));
  };

  const saveRow = async (student: StudentRow) => {
    if (!school?.id) {
      toast.error('School context unavailable.');
      return;
    }

    if (!selectedClassId || !selectedExamId || !selectedSubjectId) {
      toast.error('Select year, class, exam, and subject first.');
      return;
    }

    const draft = draftRows[student.id] ?? defaultDraft;
    const marksObtained = Number(draft.marksObtained);
    const fullMarks = Number(draft.fullMarks);

    if (!Number.isFinite(marksObtained) || !Number.isFinite(fullMarks) || fullMarks <= 0 || marksObtained < 0) {
      toast.error(`Enter valid marks for ${student.full_name}.`);
      return;
    }

    setSavingStudentId(student.id);

    const payload: ResultInsert = {
      school_id: school.id,
      student_id: student.id,
      exam_id: selectedExamId,
      subject_id: selectedSubjectId,
      marks_obtained: marksObtained,
      full_marks: fullMarks,
      grade: draft.grade.trim() || null,
      remarks: draft.remarks.trim() || null
    };

    const existing = existingResultByStudent.get(student.id);
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'results',
        operation: existing ? 'update' : 'insert',
        recordId: existing?.id,
        record: payload
      })
    });

    const responsePayload = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(responsePayload.error ?? 'Unable to save result.');
      setSavingStudentId(null);
      return;
    }

    toast.success(existing ? `${student.full_name} result updated.` : `${student.full_name} result saved.`);
    setSavingStudentId(null);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  const deleteRow = async (student: StudentRow) => {
    const existing = existingResultByStudent.get(student.id);
    if (!existing) {
      return;
    }

    if (!window.confirm(`Delete result for ${student.full_name}?`)) {
      return;
    }

    // Optimistic Update
    const previousResults = [...results];
    setResults((current) => current.filter((r) => r.id !== existing.id));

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
        table: 'results',
        operation: 'delete',
        recordId: existing.id
      })
    });

    const responsePayload = (await response.json()) as { error?: string };
    if (!response.ok) {
      // Revert optimistic update
      setResults(previousResults);
      toast.error(responsePayload.error ?? 'Unable to delete result.');
      setSavingStudentId(null);
      return;
    }

    toast.success(`${student.full_name} result deleted.`);
    setSavingStudentId(null);
    clearCachedGetResponses();
    void fetchData({ silent: true });
  };

  const selectedExam = exams.find((row) => row.id === selectedExamId);
  const selectedSubject = subjects.find((row) => row.id === selectedSubjectId);

  const resetFilters = () => {
    setSelectedYear(academicYearOptions[0] ?? '');
    setSelectedClassId('');
    setSelectedExamId('');
    setSelectedSubjectId(subjects[0]?.id ?? '');
  };

  // ── Marks Export ────────────────────────────────────────────────────────
  const exportMarksExcel = () => {
    if (!filteredStudents.length) {
      toast.error('No students to export.');
      return;
    }
    const data = filteredStudents.map((student) => {
      const existing = existingResultByStudent.get(student.id);
      const draft = draftRows[student.id];
      const marks = draft?.marksObtained ?? (existing ? String(existing.marks_obtained) : '');
      const full = draft?.fullMarks ?? (existing ? String(existing.full_marks) : '100');
      const pct = full && Number(full) > 0 ? ((Number(marks) / Number(full)) * 100).toFixed(2) : '';
      return {
        'Full Name': student.full_name,
        'Roll No': student.roll_no ?? '',
        'Grade': student.grade,
        'Section': student.section ?? '',
        'Exam': selectedExam?.name ?? '',
        'Subject': selectedSubject?.name ?? '',
        'Marks Obtained': marks,
        'Full Marks': full,
        'Percentage': pct,
        'Grade Label': draft?.grade ?? existing?.grade ?? '',
        'Remarks': draft?.remarks ?? existing?.remarks ?? ''
      };
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Marks');
    XLSX.writeFile(wb, `marks-${selectedExam?.name ?? 'export'}-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Marks exported to Excel.');
  };

  const downloadMarksTemplate = () => {
    const data = filteredStudents.map((student) => ({
      'full_name': student.full_name,
      'roll_no': student.roll_no ?? '',
      'student_id': student.id,
      'marks_obtained': '',
      'full_marks': '100',
      'grade': '',
      'remarks': ''
    }));
    if (!data.length) {
      toast.error('Select a class first to generate the template.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MarksTemplate');
    XLSX.writeFile(wb, 'marks-import-template.xlsx');
    toast.success('Marks template downloaded.');
  };

  // ── Marks Import ────────────────────────────────────────────────────────
  const [isImporting, setIsImporting] = useState(false);

  const importMarksFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !school?.id) return;
    if (!selectedExamId || !selectedSubjectId) {
      toast.error('Select an exam and subject before importing marks.');
      event.target.value = '';
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['csv', 'xlsx', 'xls'].includes(ext)) {
      toast.error('Only .csv, .xlsx, or .xls files are supported.');
      event.target.value = '';
      return;
    }
    setIsImporting(true);
    try {
      const buffer = await file.arrayBuffer();
      let rawRows: Record<string, string>[] = [];

      if (ext === 'csv') {
        const text = new TextDecoder().decode(buffer);
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (lines.length < 2) { toast.error('CSV is empty.'); setIsImporting(false); event.target.value = ''; return; }
        const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, '_'));
        rawRows = lines.slice(1).map((line) => {
          const vals = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
          const row: Record<string, string> = {};
          headers.forEach((h, i) => { row[h] = vals[i] ?? ''; });
          return row;
        });
      } else {
        const wb = XLSX.read(buffer, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        rawRows = json.map((row) => {
          const r: Record<string, string> = {};
          for (const [k, v] of Object.entries(row)) r[k.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')] = String(v ?? '');
          return r;
        });
      }

      // Build name/roll lookup from current class students
      const byId = new Map(filteredStudents.map((s) => [s.id, s]));
      const byName = new Map(filteredStudents.map((s) => [s.full_name.trim().toLowerCase(), s]));
      const byRoll = new Map(filteredStudents.filter((s) => s.roll_no).map((s) => [s.roll_no!.trim().toLowerCase(), s]));

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';

      let saved = 0;
      let skipped = 0;

      for (const row of rawRows) {
        const marksObtained = Number(row.marks_obtained ?? row.marks ?? row.obtained ?? row.score ?? '');
        const fullMarks = Number(row.full_marks ?? row.total ?? row.max ?? '100');
        if (!Number.isFinite(marksObtained) || !Number.isFinite(fullMarks) || fullMarks <= 0 || marksObtained < 0) {
          skipped++;
          continue;
        }
        const student =
          (row.student_id ? byId.get(row.student_id) : undefined) ??
          (row.full_name ? byName.get(row.full_name.trim().toLowerCase()) : undefined) ??
          (row.name ? byName.get(row.name.trim().toLowerCase()) : undefined) ??
          (row.roll_no ? byRoll.get(row.roll_no.trim().toLowerCase()) : undefined) ??
          (row.roll ? byRoll.get(row.roll.trim().toLowerCase()) : undefined);
        if (!student) { skipped++; continue; }

        const existing = existingResultByStudent.get(student.id);
        const payload: ResultInsert = {
          school_id: school.id,
          student_id: student.id,
          exam_id: selectedExamId,
          subject_id: selectedSubjectId,
          marks_obtained: marksObtained,
          full_marks: fullMarks,
          grade: (row.grade ?? '').trim() || null,
          remarks: (row.remarks ?? '').trim() || null
        };

        const res = await fetch('/api/school/mutations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
          body: JSON.stringify({ table: 'results', operation: existing ? 'update' : 'insert', recordId: existing?.id, record: payload })
        });
        if (res.ok) saved++; else skipped++;
      }

      toast.success(`${saved} marks saved. ${skipped > 0 ? `${skipped} rows skipped.` : ''}`);
      clearCachedGetResponses();
      void fetchData({ silent: true });
    } catch (err) {
      toast.error(`Import failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
    event.target.value = '';
    setIsImporting(false);
  };

  return (
    <div className="space-y-6 section-reveal">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
                <BarChart3 className="h-4 w-4" />
                Results
              </div>
              <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Result Management</h1>
              <p className="mt-3 text-slate-600">Select year and class, then update all student marks in spreadsheet view.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadMarksTemplate}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700"
              >
                <Download className="h-4 w-4" />
                Template
              </button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700">
                {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                Import Marks
                <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={importMarksFile} disabled={isImporting} />
              </label>
              <button
                type="button"
                onClick={exportMarksExcel}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700"
              >
                <Download className="h-4 w-4" />
                Export Excel
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              <Filter className="h-3.5 w-3.5" />
              Result Filters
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
            <div className="grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm font-semibold text-slate-700">
              Exam
              <select
                value={selectedExamId}
                onChange={(event) => setSelectedExamId(event.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700"
              >
                <option value="">Select exam</option>
                {examOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} ({row.academic_year})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-2 text-sm font-semibold text-slate-700">
              Subject
              <select
                value={selectedSubjectId}
                onChange={(event) => setSelectedSubjectId(event.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-700"
              >
                <option value="">Select subject</option>
                {subjects.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                    {row.code ? ` (${row.code})` : ''}
                  </option>
                ))}
              </select>
            </label>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1">{filteredStudents.length} students</span>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1">{selectedExam ? selectedExam.name : 'No exam selected'}</span>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1">{selectedSubject ? selectedSubject.name : 'No subject selected'}</span>
          </div>
        </div>
      </section>

      <section className="panel-surface overflow-hidden">
        <div className="border-b border-slate-200/70 bg-white/80 px-5 py-4 backdrop-blur">
          <p className="text-sm font-semibold text-slate-700">
            {selectedExam ? `${selectedExam.name}` : 'Exam not selected'}
            {' · '}
            {selectedSubject ? `${selectedSubject.name}` : 'Subject not selected'}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Student</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Marks Obtained</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Full Marks</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Percent</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Grade</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Remarks</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
                {loading ? (
                <>
                  {[...Array(8)].map((_, i) => (
                    <tr key={i}>
                      <td className="px-5 py-4">
                        <div className="skeleton h-4 w-32 mb-1" />
                        <div className="skeleton h-3 w-20" />
                      </td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-24 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-24 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-16" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-16 rounded-xl" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-32 rounded-xl" /></td>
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
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                    Select year and class to begin bulk result entry.
                  </td>
                </tr>
                ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                    No students found for this class.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const draft = draftRows[student.id] ?? defaultDraft;
                  const full = Number(draft.fullMarks);
                  const obtained = Number(draft.marksObtained);
                  const percent = full > 0 && Number.isFinite(obtained) ? ((obtained / full) * 100).toFixed(2) : '0.00';
                  const hasSavedRow = existingResultByStudent.has(student.id);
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
                        <input
                          type="number"
                          step="0.01"
                          value={draft.marksObtained}
                          onChange={(event) => setDraftField(student.id, 'marksObtained', event.target.value)}
                          className="w-28 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        />
                      </td>
                      <td className="px-5 py-4">
                        <input
                          type="number"
                          step="0.01"
                          value={draft.fullMarks}
                          onChange={(event) => setDraftField(student.id, 'fullMarks', event.target.value)}
                          className="w-28 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        />
                      </td>
                      <td className="px-5 py-4 text-sm font-semibold text-slate-700">{percent}%</td>
                      <td className="px-5 py-4">
                        <input
                          value={draft.grade}
                          onChange={(event) => setDraftField(student.id, 'grade', event.target.value)}
                          placeholder="A+"
                          className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        />
                      </td>
                      <td className="px-5 py-4">
                        <input
                          value={draft.remarks}
                          onChange={(event) => setDraftField(student.id, 'remarks', event.target.value)}
                          placeholder="Optional remarks"
                          className="w-full min-w-56 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
                        />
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
                            {hasSavedRow ? 'Update' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteRow(student)}
                            disabled={!hasSavedRow || rowSaving}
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

function ResultsFallback() {
  return (
    <div className="space-y-6 section-reveal">
      <div className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8 space-y-4">
        <div className="skeleton h-6 w-24 rounded-full" />
        <div className="skeleton h-10 w-72" />
        <div className="skeleton h-4 w-96 max-w-full" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="skeleton h-12 rounded-2xl" />
          <div className="skeleton h-12 rounded-2xl" />
        </div>
      </div>
      <div className="panel-surface overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="skeleton h-4 w-48" />
        </div>
        <table className="min-w-full divide-y divide-slate-200">
          <tbody className="divide-y divide-slate-200">
            {[...Array(8)].map((_, i) => (
              <tr key={i}>
                <td className="px-5 py-4"><div className="skeleton h-4 w-32 mb-1" /><div className="skeleton h-3 w-20" /></td>
                <td className="px-5 py-4"><div className="skeleton h-8 w-24 rounded-xl" /></td>
                <td className="px-5 py-4"><div className="skeleton h-8 w-24 rounded-xl" /></td>
                <td className="px-5 py-4"><div className="skeleton h-4 w-16" /></td>
                <td className="px-5 py-4"><div className="skeleton h-8 w-16 rounded-xl" /></td>
                <td className="px-5 py-4"><div className="skeleton h-8 w-32 rounded-xl" /></td>
                <td className="px-5 py-4"><div className="flex justify-end gap-2"><div className="skeleton h-7 w-16 rounded-full" /><div className="skeleton h-7 w-16 rounded-full" /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
