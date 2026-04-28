'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { BadgeCheck, Download, Loader2, Printer, Plus, Copy, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';

interface QuickCard {
  fullName: string;
  studentId: string;
  grade: string;
  section: string;
  bloodGroup: string;
  dateOfBirth: string;
  validUpTo: string;
}

const supabase = createClient();

export default function QuickIDCardPage() {
  const { school } = useAuth();
  const [cards, setCards] = useState<QuickCard[]>([]);
  const [formData, setFormData] = useState<QuickCard>({
    fullName: '',
    studentId: '',
    grade: '',
    section: '',
    bloodGroup: '',
    dateOfBirth: '',
    validUpTo: '',
  });
  const [printing, setPrinting] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const handleAfterPrint = () => setPrinting(null);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const addCard = () => {
    if (!formData.fullName || !formData.studentId) {
      toast.error('Fill at least Name and Student ID.');
      return;
    }

    const cardId = `${Date.now()}-${Math.random()}`;
    setCards(prev => [{
      ...formData,
      fullName: formData.fullName.trim(),
      studentId: formData.studentId.trim(),
      grade: formData.grade.trim(),
      section: formData.section.trim(),
      bloodGroup: formData.bloodGroup.trim(),
      dateOfBirth: formData.dateOfBirth.trim(),
      validUpTo: formData.validUpTo.trim(),
    }, ...prev]);

    setFormData({
      fullName: '',
      studentId: '',
      grade: '',
      section: '',
      bloodGroup: '',
      dateOfBirth: '',
      validUpTo: '',
    });
    toast.success('Card added to batch.');
  };

  const removeCard = (index: number) => {
    setCards(prev => prev.filter((_, i) => i !== index));
    toast.success('Card removed.');
  };

  const handlePrint = useCallback(async (index: number) => {
    const cardId = `card-${index}`;
    const cardElement = cardRefs.current[cardId];
    if (!cardElement) {
      toast.error('Card not found.');
      return;
    }

    const canPrint = typeof window !== 'undefined' && typeof window.print === 'function';
    if (canPrint) {
      setPrinting(cardId);
      requestAnimationFrame(() => window.print());
      return;
    }

    try {
      const card = cards[index];
      const html2pdf = (await import('html2pdf.js')).default;
      setPrinting(cardId);
      await html2pdf()
        .set({
          filename: `${card.fullName}-id-card.pdf`,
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
      setPrinting(null);
    }
  }, [cards]);

  const handleDownloadPdf = useCallback(async (index: number) => {
    const cardId = `card-${index}`;
    const cardElement = cardRefs.current[cardId];
    if (!cardElement) {
      toast.error('Card not found.');
      return;
    }

    try {
      const card = cards[index];
      const html2pdf = (await import('html2pdf.js')).default;
      await html2pdf()
        .set({
          filename: `${card.fullName}-id-card.pdf`,
          margin: 0.25,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
        })
        .from(cardElement)
        .save();
      toast.success('Card downloaded!');
    } catch (error) {
      toast.error('Unable to download as PDF.');
    }
  }, [cards]);

  const handlePrintAll = useCallback(() => {
    if (cards.length === 0) {
      toast.error('Add cards first.');
      return;
    }

    setPrinting('all');
    requestAnimationFrame(() => window.print());
  }, [cards]);

  const headerBgColor = '#2563eb';
  const textColor = '#1e293b';
  const accentColor = '#f59e0b';

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-blue-50 to-white p-6 lg:p-8 no-print">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700">
              <BadgeCheck className="h-4 w-4" />
              Quick ID Card Maker
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold text-slate-950">Create & Print ID Cards</h1>
            <p className="mt-3 text-slate-600">Fill details and instantly print one-off ID cards. No edits after generation.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handlePrintAll}
              disabled={cards.length === 0}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:opacity-70"
            >
              <Printer className="h-4 w-4" />
              Print All
            </button>
            <button
              onClick={() => setCards([])}
              disabled={cards.length === 0}
              className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-soft transition hover:bg-slate-50 disabled:opacity-70"
            >
              <RotateCcw className="h-4 w-4" />
              Clear All
            </button>
          </div>
        </div>
      </section>

      <section className="panel-surface p-6 no-print">
        <h2 className="mb-4 text-xl font-bold text-slate-900">Create New Card</h2>
        
        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-4">
          <input
            type="text"
            placeholder="Full Name *"
            value={formData.fullName}
            onChange={(e) => setFormData(prev => ({ ...prev, fullName: e.target.value }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />
          <input
            type="text"
            placeholder="Student ID *"
            value={formData.studentId}
            onChange={(e) => setFormData(prev => ({ ...prev, studentId: e.target.value }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />
          <input
            type="text"
            placeholder="Grade"
            value={formData.grade}
            onChange={(e) => setFormData(prev => ({ ...prev, grade: e.target.value }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />
          <input
            type="text"
            placeholder="Section"
            value={formData.section}
            onChange={(e) => setFormData(prev => ({ ...prev, section: e.target.value }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />
          <input
            type="text"
            placeholder="Blood Group"
            value={formData.bloodGroup}
            onChange={(e) => setFormData(prev => ({ ...prev, bloodGroup: e.target.value }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />
          <input
            type="date"
            placeholder="Date of Birth"
            value={formData.dateOfBirth}
            onChange={(e) => setFormData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />
          <input
            type="date"
            placeholder="Valid Upto"
            value={formData.validUpTo}
            onChange={(e) => setFormData(prev => ({ ...prev, validUpTo: e.target.value }))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
          />
          <button
            onClick={addCard}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Add Card
          </button>
        </div>
      </section>

      {cards.length > 0 && (
        <section className="space-y-6 no-print">
          <p className="text-sm font-semibold text-slate-600">
            {cards.length} card{cards.length > 1 ? 's' : ''} ready to print
          </p>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {cards.map((card, index) => {
              const cardId = `card-${index}`;
              const shouldHideForPrint = printing && printing !== cardId && printing !== 'all';

              return (
                <div key={index} className="flex flex-col gap-3">
                  <div
                    ref={(element) => { cardRefs.current[cardId] = element; }}
                    className={`relative flex h-[400px] w-full max-w-[250px] mx-auto flex-col overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-md transition ${
                      shouldHideForPrint ? 'print-hidden-card' : ''
                    }`}
                  >
                    <div className="absolute inset-x-0 top-0 h-24" style={{ backgroundColor: headerBgColor }} />
                    
                    <div className="relative z-10 flex flex-col items-center px-4 pt-4 text-center">
                      <h2 className="font-heading text-lg font-bold text-white tracking-wide uppercase shadow-sm">
                        {school?.name ?? 'School Name'}
                      </h2>
                      <p className="text-[9px] font-bold text-amber-300 uppercase mt-1 tracking-widest">★ STUDENT ID CARD ★</p>
                      
                      <div className="mt-4 h-24 w-24 overflow-hidden rounded-full border-4 border-white bg-slate-100 shadow-sm">
                        <div className="flex h-full w-full items-center justify-center text-2xl font-bold text-slate-300">
                          {card.fullName.charAt(0)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-1 flex-col items-center px-4 pb-4">
                      <h3 className="font-heading text-lg font-bold leading-tight" style={{ color: textColor }}>
                        {card.fullName}
                      </h3>
                      
                      {card.grade && (
                        <p className="mt-1 text-sm font-semibold" style={{ color: accentColor }}>
                          Grade {card.grade} {card.section ? `(${card.section})` : ''}
                        </p>
                      )}

                      <div className="mt-auto w-full space-y-1.5 text-xs font-medium" style={{ color: textColor }}>
                        <div className="flex justify-between border-b" style={{ borderColor: accentColor + '40' }}>
                          <span style={{ color: textColor + '80' }}>ID No</span>
                          <span className="font-bold">{card.studentId}</span>
                        </div>
                        {card.dateOfBirth && (
                          <div className="flex justify-between border-b" style={{ borderColor: accentColor + '40' }}>
                            <span style={{ color: textColor + '80' }}>DOB</span>
                            <span className="font-bold">{card.dateOfBirth}</span>
                          </div>
                        )}
                        {card.bloodGroup && (
                          <div className="flex justify-between" style={{ borderColor: accentColor + '40' }}>
                            <span style={{ color: textColor + '80' }}>Blood</span>
                            <span className="font-bold">{card.bloodGroup}</span>
                          </div>
                        )}
                        {card.validUpTo && (
                          <div className="flex justify-between border-t pt-1" style={{ borderColor: accentColor + '40' }}>
                            <span style={{ color: textColor + '80' }}>Valid Upto</span>
                            <span className="font-bold">{card.validUpTo}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <div className="h-2 w-full" style={{ backgroundColor: accentColor }} />
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => handlePrint(index)}
                      disabled={printing === 'all'}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {printing === `card-${index}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Printer className="h-3 w-3" />}
                      Print
                    </button>
                    <button
                      onClick={() => handleDownloadPdf(index)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" />
                      PDF
                    </button>
                    <button
                      onClick={() => removeCard(index)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      ✕ Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {cards.length === 0 && (
        <section className="panel-surface rounded-2xl border-2 border-dashed border-slate-300 p-12 text-center no-print">
          <BadgeCheck className="mx-auto h-12 w-12 text-slate-300 mb-4" />
          <p className="text-slate-600 font-medium">No cards yet. Fill the form and click &quot;Add Card&quot; to get started!</p>
        </section>
      )}
    </div>
  );
}
