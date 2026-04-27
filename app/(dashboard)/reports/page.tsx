import { FileBarChart2 } from 'lucide-react';

export default function ReportsPage() {
  return (
    <div className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-8 lg:p-10">
      <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
        <FileBarChart2 className="h-4 w-4" /> Reports
      </div>
      <h1 className="mt-5 font-heading text-4xl font-semibold text-slate-950">Reports</h1>
      <p className="mt-4 max-w-2xl text-slate-600">Phase in progress. Analytics and downloadable reports will be added in the next iteration.</p>
    </div>
  );
}
