'use client';

import { useState } from 'react';
import { Loader2, Zap, Users, Book } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';

const supabase = createClient();

interface SeedDataModalProps {
  open: boolean;
  onClose: () => void;
  schoolId: string;
  academicYear: string;
}

export function SeedDataModal({ open, onClose, schoolId, academicYear }: SeedDataModalProps) {
  const [loading, setLoading] = useState(false);
  const [seedType, setSeedType] = useState<'all' | 'students' | 'teachers' | 'parents'>('all');

  const handleSeed = async () => {
    if (!academicYear) {
      toast.error('Select an academic year first.');
      return;
    }

    const confirmed = window.confirm(
      `Create boilerplate ${seedType === 'all' ? 'students, teachers, and parents' : seedType} for ${academicYear}?`
    );
    if (!confirmed) return;

    setLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';

      const response = await fetch('/api/school/seed-data', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
        },
        body: JSON.stringify({
          academicYear,
          type: seedType
        })
      });

      const payload = await response.json() as { ok?: boolean; message?: string; error?: string };

      if (!response.ok) {
        toast.error(payload.error ?? 'Failed to seed data.');
        return;
      }

      toast.success(payload.message ?? 'Boilerplate data created successfully!');
      onClose();
    } catch (error) {
      toast.error('Failed to seed data.');
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-2xl panel-surface p-6 lg:p-8">
        <div className="flex items-center gap-2 mb-4">
          <Zap className="h-6 w-6 text-amber-600" />
          <h2 className="font-heading text-3xl font-semibold text-slate-950">Auto-Populate Data</h2>
        </div>
        
        <p className="text-slate-600 mb-6">
          Generate boilerplate data for {academicYear} to quickly set up your school with sample records.
        </p>

        <div className="space-y-3 mb-6">
          {[
            { type: 'all' as const, label: 'All (Students + Teachers + Parents)', icon: Users },
            { type: 'students' as const, label: 'Students Only', icon: Book },
            { type: 'teachers' as const, label: 'Teachers Only', icon: Users },
            { type: 'parents' as const, label: 'Parents Only', icon: Users },
          ].map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              onClick={() => setSeedType(type)}
              className={`w-full flex items-center gap-3 rounded-lg border-2 p-4 transition ${
                seedType === type
                  ? 'border-blue-500 bg-blue-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <Icon className={`h-5 w-5 ${seedType === type ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className={`font-medium ${seedType === type ? 'text-blue-700' : 'text-slate-700'}`}>
                {label}
              </span>
            </button>
          ))}
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={() => void handleSeed()}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            Generate Data
          </button>
        </div>
      </div>
    </div>
  );
}
