'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Copy, Download, Edit2, Eye, EyeOff, Loader2, Palette, Printer, RotateCcw, Settings, X, QrCode, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/types/database.types';

type StudentRow = Database['public']['Tables']['students']['Row'];
type ClassRow = Database['public']['Tables']['classes']['Row'];

interface CardCustomization {
  validUpTo: string;
  headerBgColor: string;
  textColor: string;
  accentColor: string;
  showDOB: boolean;
  showBloodGroup: boolean;
  showGrade: boolean;
  showSection: boolean;
  theme: 'default' | 'ocean' | 'sunset' | 'forest' | 'royal' | 'custom';
  enableQR: boolean;
  customText: string;
  cardLayout: 'standard' | 'compact' | 'detailed';
}

const THEME_PRESETS = {
  default: { headerBgColor: '#2563eb', textColor: '#1e293b', accentColor: '#f59e0b' },
  ocean: { headerBgColor: '#0369a1', textColor: '#164e63', accentColor: '#06b6d4' },
  sunset: { headerBgColor: '#dc2626', textColor: '#7c2d12', accentColor: '#f97316' },
  forest: { headerBgColor: '#15803d', textColor: '#14532d', accentColor: '#84cc16' },
  royal: { headerBgColor: '#7c3aed', textColor: '#3f0f5c', accentColor: '#ec4899' },
};

const DEFAULT_CUSTOMIZATION: CardCustomization = {
  validUpTo: '',
  headerBgColor: '#2563eb',
  textColor: '#1e293b',
  accentColor: '#f59e0b',
  showDOB: true,
  showBloodGroup: true,
  showGrade: true,
  showSection: true,
  theme: 'default',
  enableQR: false,
  customText: '',
  cardLayout: 'standard',
};

const supabase = createClient();

export default function IDCardsPage() {
  const { school, loading: authLoading } = useAuth();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [classFilter, setClassFilter] = useState('all');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [printingCardId, setPrintingCardId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [isMounted, setIsMounted] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [cardCustomization, setCardCustomization] = useState<Record<string, CardCustomization>>({});
  const [globalCustomization, setGlobalCustomization] = useState<CardCustomization>(DEFAULT_CUSTOMIZATION);
  const [applyToAll, setApplyToAll] = useState(false);

  const getAuthHeaders = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    let accessToken = sessionData.session?.access_token ?? '';

    if (!accessToken) {
      const refreshed = await supabase.auth.refreshSession();
      accessToken = refreshed.data.session?.access_token ?? '';
    }

    if (!accessToken) {
      throw new Error('Your session has expired. Please sign in again.');
    }

    return { Authorization: `Bearer ${accessToken}` };
  }, []);

  const fetchData = useCallback(async () => {
    if (authLoading) return;
    if (!school?.id) {
      setStudents([]);
      setClasses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const [studentsPayload, classesPayload] = await Promise.all([
        fetchJsonWithCache<{ rows?: StudentRow[] }>('/api/school/records?resource=students', { method: 'GET', headers }),
        fetchJsonWithCache<{ rows?: ClassRow[] }>('/api/school/records?resource=classes', { method: 'GET', headers })
      ]);
      setStudents(studentsPayload.rows ?? []);
      setClasses(classesPayload.rows ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load data for ID cards.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, getAuthHeaders, school?.id]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const filteredStudents = useMemo(() => {
    if (classFilter === 'all') return students;
    return students.filter((s) => s.class_id === classFilter);
  }, [students, classFilter]);

  useEffect(() => {
    const handleAfterPrint = () => setPrintingCardId(null);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  useEffect(() => {
    if (!selectedCardId) return;
    const stillVisible = filteredStudents.some((student) => student.id === selectedCardId);
    if (!stillVisible) setSelectedCardId(filteredStudents[0]?.id ?? null);
  }, [filteredStudents, selectedCardId]);

  useEffect(() => {
    if (!selectedCardId && filteredStudents.length > 0) {
      setSelectedCardId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedCardId]);

  useEffect(() => setIsMounted(true), []);

  const getCardCustomization = (studentId: string): CardCustomization => {
    return cardCustomization[studentId] || globalCustomization;
  };

  const updateCardCustomization = (studentId: string, updates: Partial<CardCustomization>) => {
    setCardCustomization(prev => ({
      ...prev,
      [studentId]: { ...getCardCustomization(studentId), ...updates }
    }));
  };

  const applyTheme = (theme: keyof typeof THEME_PRESETS) => {
    const preset = THEME_PRESETS[theme];
    if (editingCardId && !applyToAll) {
      updateCardCustomization(editingCardId, { ...preset, theme });
    } else {
      setGlobalCustomization(prev => ({ ...prev, ...preset, theme }));
      if (applyToAll) {
        const allUpdates: Record<string, CardCustomization> = {};
        filteredStudents.forEach(student => {
          allUpdates[student.id] = { ...getCardCustomization(student.id), ...preset, theme };
        });
        setCardCustomization(prev => ({ ...prev, ...allUpdates }));
      }
    }
  };

  const applyGlobalSettings = () => {
    if (!applyToAll) {
      toast.info('Enable "Apply to All" to apply global settings to all cards.');
      return;
    }
    const allUpdates: Record<string, CardCustomization> = {};
    filteredStudents.forEach(student => {
      allUpdates[student.id] = globalCustomization;
    });
    setCardCustomization(allUpdates);
    toast.success(`Applied settings to ${filteredStudents.length} cards!`);
  };

  const resetCustomization = (studentId?: string) => {
    if (studentId) {
      setCardCustomization(prev => {
        const updated = { ...prev };
        delete updated[studentId];
        return updated;
      });
      toast.success('Card customization reset.');
    } else {
      setCardCustomization({});
      setGlobalCustomization(DEFAULT_CUSTOMIZATION);
      toast.success('All customizations reset.');
    }
  };

  const handlePrint = useCallback(async () => {
    if (!selectedCardId) {
      toast.error('Select an ID card first.');
      return;
    }
    const cardElement = cardRefs.current[selectedCardId];
    if (!cardElement) {
      toast.error('Selected card could not be found.');
      return;
    }
    const canPrint = typeof window !== 'undefined' && typeof window.print === 'function';
    if (canPrint) {
      setPrintingCardId(selectedCardId);
      requestAnimationFrame(() => window.print());
      return;
    }
    try {
      const student = students.find((item) => item.id === selectedCardId);
      const html2pdf = (await import('html2pdf.js')).default;
      setPrintingCardId(selectedCardId);
      await html2pdf()
        .set({
          filename: `${student?.full_name ?? 'id-card'}.pdf`,
          margin: 0.25,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
        })
        .from(cardElement)
        .save();
    } catch (error) {
      toast.error('Print is unavailable and PDF export failed.');
    } finally {
      setPrintingCardId(null);
    }
  }, [selectedCardId, students]);

  const handleDownloadPdf = useCallback(async () => {
    if (!selectedCardId) {
      toast.error('Select an ID card first.');
      return;
    }
    const cardElement = cardRefs.current[selectedCardId];
    if (!cardElement) {
      toast.error('Selected card could not be found.');
      return;
    }
    try {
      const student = students.find((item) => item.id === selectedCardId);
      const html2pdf = (await import('html2pdf.js')).default;
      await html2pdf()
        .set({
          filename: `${student?.full_name ?? 'id-card'}.pdf`,
          margin: 0.25,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
        })
        .from(cardElement)
        .save();
    } catch (error) {
      toast.error('Unable to download the ID card as PDF.');
    }
  }, [selectedCardId, students]);

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-indigo-50 to-white p-6 lg:p-8 no-print">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <BadgeCheck className="h-4 w-4" />
              ID Cards
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Student ID Cards</h1>
            <p className="mt-3 text-slate-600">Advanced ID card designer with customization & batch export.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Grade {c.grade} {c.section ? `- ${c.section}` : ''}
                </option>
              ))}
            </select>
            <button
              onClick={handlePrint}
              disabled={loading || filteredStudents.length === 0 || !selectedCardId}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:opacity-70"
            >
              <Printer className="h-4 w-4" />
              Print Card
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={loading || filteredStudents.length === 0 || !selectedCardId}
              className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white px-5 py-2.5 text-sm font-semibold text-brand-700 shadow-soft transition hover:bg-brand-50 disabled:opacity-70"
            >
              <Download className="h-4 w-4" />
              Download PDF
            </button>
            <button
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-soft transition hover:bg-slate-50"
            >
              <Settings className="h-4 w-4" />
              Advanced
            </button>
          </div>
        </div>

        {selectedCardId && (
          <p className="mt-4 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700">
            Selected: {students.find((student) => student.id === selectedCardId)?.full_name ?? 'Unknown student'}
            {isMounted && (
              <button
                onClick={() => setEditingCardId(selectedCardId)}
                className="ml-3 inline-flex items-center gap-1 rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-200"
              >
                <Edit2 className="h-3 w-3" />
                Customize
              </button>
            )}
          </p>
        )}
      </section>

      {showAdvanced && (
        <section className="panel-surface border-2 border-purple-200 bg-purple-50 p-6 no-print">
          <div className="flex items-center justify-between mb-6">
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <Zap className="h-5 w-5 text-purple-600" />
              Advanced Customization
            </h2>
            <button onClick={() => setShowAdvanced(false)} className="text-slate-500 hover:text-slate-700">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-6">
            <div className="flex items-center gap-3 rounded-lg bg-white p-4">
              <input
                type="checkbox"
                id="applyToAll"
                checked={applyToAll}
                onChange={(e) => setApplyToAll(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <label htmlFor="applyToAll" className="font-semibold text-slate-700">
                Apply all settings to {filteredStudents.length} cards
              </label>
            </div>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
              <Palette className="h-4 w-4" />
              Theme Presets
            </h3>
            <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-5">
              {Object.entries(THEME_PRESETS).map(([themeName, colors]) => (
                <button
                  key={themeName}
                  onClick={() => applyTheme(themeName as keyof typeof THEME_PRESETS)}
                  className="rounded-lg border-2 p-3 transition hover:border-slate-400"
                  style={{ backgroundColor: colors.headerBgColor + '20', borderColor: colors.headerBgColor }}
                >
                  <div className="mb-2 h-8 rounded" style={{ backgroundColor: colors.headerBgColor }} />
                  <p className="text-xs font-semibold capitalize text-slate-700">{themeName}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Header Background</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={globalCustomization.headerBgColor}
                  onChange={(e) => setGlobalCustomization(prev => ({ ...prev, headerBgColor: e.target.value }))}
                  className="h-10 w-14 cursor-pointer rounded border border-slate-300"
                />
                <input
                  type="text"
                  value={globalCustomization.headerBgColor}
                  onChange={(e) => setGlobalCustomization(prev => ({ ...prev, headerBgColor: e.target.value }))}
                  className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Text Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={globalCustomization.textColor}
                  onChange={(e) => setGlobalCustomization(prev => ({ ...prev, textColor: e.target.value }))}
                  className="h-10 w-14 cursor-pointer rounded border border-slate-300"
                />
                <input
                  type="text"
                  value={globalCustomization.textColor}
                  onChange={(e) => setGlobalCustomization(prev => ({ ...prev, textColor: e.target.value }))}
                  className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Accent Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={globalCustomization.accentColor}
                  onChange={(e) => setGlobalCustomization(prev => ({ ...prev, accentColor: e.target.value }))}
                  className="h-10 w-14 cursor-pointer rounded border border-slate-300"
                />
                <input
                  type="text"
                  value={globalCustomization.accentColor}
                  onChange={(e) => setGlobalCustomization(prev => ({ ...prev, accentColor: e.target.value }))}
                  className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 font-semibold text-slate-800">Visible Fields</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { key: 'showDOB', label: 'Date of Birth' },
                { key: 'showBloodGroup', label: 'Blood Group' },
                { key: 'showGrade', label: 'Grade' },
                { key: 'showSection', label: 'Section' },
              ].map(field => (
                <button
                  key={field.key}
                  onClick={() => setGlobalCustomization(prev => ({ ...prev, [field.key]: !prev[field.key as keyof CardCustomization] }))}
                  className="flex items-center gap-3 rounded-lg border border-slate-300 bg-white p-3 transition hover:bg-slate-50"
                >
                  {globalCustomization[field.key as keyof CardCustomization] ? (
                    <Eye className="h-4 w-4 text-green-600" />
                  ) : (
                    <EyeOff className="h-4 w-4 text-slate-400" />
                  )}
                  <span className="text-sm font-medium text-slate-700">{field.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Card Layout</label>
              <select
                value={globalCustomization.cardLayout}
                onChange={(e) => setGlobalCustomization(prev => ({ ...prev, cardLayout: e.target.value as any }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
              >
                <option value="standard">Standard</option>
                <option value="compact">Compact</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">Valid Upto Date</label>
              <input
                type="date"
                value={globalCustomization.validUpTo}
                onChange={(e) => setGlobalCustomization(prev => ({ ...prev, validUpTo: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-2">Custom Text / Remarks</label>
              <input
                type="text"
                value={globalCustomization.customText}
                onChange={(e) => setGlobalCustomization(prev => ({ ...prev, customText: e.target.value }))}
                placeholder="Add custom text to appear on all cards..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
              />
            </div>
          </div>

          <div className="mb-6 flex items-center gap-3 rounded-lg border border-slate-300 bg-white p-4">
            <input
              type="checkbox"
              id="enableQR"
              checked={globalCustomization.enableQR}
              onChange={(e) => setGlobalCustomization(prev => ({ ...prev, enableQR: e.target.checked }))}
              className="h-4 w-4 rounded"
            />
            <label htmlFor="enableQR" className="flex items-center gap-2 font-semibold text-slate-700">
              <QrCode className="h-4 w-4 text-blue-600" />
              Enable QR Code (Student ID)
            </label>
          </div>

          <div className="flex gap-3">
            <button
              onClick={applyGlobalSettings}
              disabled={!applyToAll}
              className="flex-1 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              <Copy className="mb-1 inline h-4 w-4" /> Apply to All Cards
            </button>
            <button
              onClick={() => resetCustomization()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <RotateCcw className="mb-1 inline h-4 w-4" /> Reset All
            </button>
          </div>
        </section>
      )}

      {editingCardId && (
        <section className="panel-surface border-2 border-blue-200 bg-blue-50 p-4 no-print">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-blue-900">
              Customize: {students.find(s => s.id === editingCardId)?.full_name}
            </h3>
            <button onClick={() => setEditingCardId(null)} className="text-blue-600 hover:text-blue-900">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Valid Upto Date</label>
                <input
                  type="date"
                  value={getCardCustomization(editingCardId).validUpTo}
                  onChange={(e) => updateCardCustomization(editingCardId, { validUpTo: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Custom Text</label>
                <input
                  type="text"
                  value={getCardCustomization(editingCardId).customText}
                  onChange={(e) => updateCardCustomization(editingCardId, { customText: e.target.value })}
                  placeholder="Custom remarks..."
                  className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 rounded border border-slate-300 bg-white p-2">
              <input
                type="checkbox"
                id={`qr-${editingCardId}`}
                checked={getCardCustomization(editingCardId).enableQR}
                onChange={(e) => updateCardCustomization(editingCardId, { enableQR: e.target.checked })}
                className="h-3 w-3"
              />
              <label htmlFor={`qr-${editingCardId}`} className="text-xs font-medium text-slate-700 flex items-center gap-1">
                <QrCode className="h-3 w-3" /> Enable QR Code
              </label>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  toast.success('Card customization saved!');
                  setEditingCardId(null);
                }}
                className="flex-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Save
              </button>
              <button
                onClick={() => resetCustomization(editingCardId)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
            </div>
          </div>
        </section>
      )}

      {loading ? (
        <div className="flex items-center justify-center p-20 no-print">
          <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="p-20 text-center text-slate-500 no-print">No students found.</div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredStudents.map((student) => {
            const customization = getCardCustomization(student.id);
            const isSelected = selectedCardId === student.id;
            const shouldHideForPrint = printingCardId && printingCardId !== student.id;
            const heightClass = customization.cardLayout === 'compact' ? 'h-[350px]' : customization.cardLayout === 'detailed' ? 'h-[450px]' : 'h-[400px]';

            return (
              <div
                ref={(element) => { cardRefs.current[student.id] = element; }}
                key={student.id}
                onClick={() => setSelectedCardId(student.id)}
                className={`stagger-card relative flex ${heightClass} w-full max-w-[250px] mx-auto cursor-pointer flex-col overflow-hidden rounded-2xl border-2 bg-white shadow-md transition ${
                  isSelected ? 'border-brand-600 ring-2 ring-brand-200' : 'border-slate-200 hover:border-brand-300'
                } ${shouldHideForPrint ? 'print-hidden-card' : ''}`}
              >
                <div className="absolute inset-x-0 top-0 h-24" style={{ backgroundColor: customization.headerBgColor }} />
                
                <div className="relative z-10 flex flex-col items-center px-4 pt-4 text-center">
                  <h2 className="font-heading text-lg font-bold text-white tracking-wide uppercase shadow-sm">
                    {school?.name ?? 'School Name'}
                  </h2>
                  <p className="text-[9px] font-bold text-amber-300 uppercase mt-1 tracking-widest">★ STUDENT ID CARD ★</p>
                  
                  <div className="mt-4 h-24 w-24 overflow-hidden rounded-full border-4 border-white bg-slate-100 shadow-sm">
                    {student.avatar_url ? (
                      <div
                        className="h-full w-full bg-cover bg-center"
                        style={{ backgroundImage: `url('${student.avatar_url}')` }}
                        aria-label={`${student.full_name} avatar`}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-2xl font-bold text-slate-300">
                        {student.full_name.charAt(0)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-1 flex-col items-center px-4 pb-4">
                  <h3 className="font-heading text-lg font-bold leading-tight" style={{ color: customization.textColor }}>
                    {student.full_name}
                  </h3>
                  
                  {customization.showGrade && (
                    <p className="mt-1 text-sm font-semibold" style={{ color: customization.accentColor }}>
                      Grade {student.grade} {customization.showSection && student.section ? `(${student.section})` : ''}
                    </p>
                  )}

                  <div className="mt-auto w-full space-y-1.5 text-xs font-medium" style={{ color: customization.textColor }}>
                    <div className="flex justify-between border-b" style={{ borderColor: customization.accentColor + '40' }}>
                      <span style={{ color: customization.textColor + '80' }}>ID No</span>
                      <span className="font-bold">{student.student_code ?? '-'}</span>
                    </div>
                    {customization.showDOB && (
                      <div className="flex justify-between border-b" style={{ borderColor: customization.accentColor + '40' }}>
                        <span style={{ color: customization.textColor + '80' }}>DOB</span>
                        <span className="font-bold">{student.dob ?? '-'}</span>
                      </div>
                    )}
                    {customization.showBloodGroup && (
                      <div className="flex justify-between" style={{ borderColor: customization.accentColor + '40' }}>
                        <span style={{ color: customization.textColor + '80' }}>Blood</span>
                        <span className="font-bold">{student.blood_group ?? '-'}</span>
                      </div>
                    )}
                    {customization.validUpTo && (
                      <div className="flex justify-between border-t pt-1" style={{ borderColor: customization.accentColor + '40' }}>
                        <span style={{ color: customization.textColor + '80' }}>Valid Upto</span>
                        <span className="font-bold">{customization.validUpTo}</span>
                      </div>
                    )}
                    {customization.customText && (
                      <p className="mt-1 text-center text-[9px] italic pt-1" style={{ color: customization.accentColor }}>
                        {customization.customText}
                      </p>
                    )}
                  </div>
                </div>
                
                <div className="h-2 w-full" style={{ backgroundColor: customization.accentColor }} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
