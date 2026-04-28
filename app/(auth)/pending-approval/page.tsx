'use client';

import Link from 'next/link';
import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CircleAlert, Loader2, Mail, Phone, ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const contactPhone = process.env.NEXT_PUBLIC_CONTACT_PHONE ?? '+977-9744707290';
const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? 'codebyhadi5@gmail.com';

const supabase = createClient();

export default function PendingApprovalPage() {
  return (
    <Suspense fallback={<PendingApprovalFallback />}>
      <PendingApprovalContent />
    </Suspense>
  );
}

function PendingApprovalContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, school, role, loading, refreshAuth } = useAuth();

  useEffect(() => {
    if (loading || !user) {
      return;
    }

    if (role === 'super_admin') {
      router.replace('/super-admin');
      return;
    }

    if (school?.status === 'active') {
      router.replace('/dashboard');
    }
  }, [loading, role, router, school?.status, user]);

  useEffect(() => {
    let active = true;

    const checkStatus = async () => {
      if (!user) {
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';
      const response = await fetch('/api/auth/resolve-next-route', {
        method: 'GET',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        cache: 'no-store'
      });

      if (!active || !response.ok) {
        return;
      }

      const payload = (await response.json()) as { nextRoute?: string };
      const nextRoute = payload.nextRoute ?? '/pending-approval';

      if (nextRoute !== '/pending-approval') {
        router.replace(nextRoute);
        return;
      }

      if (school?.status === 'active' && role !== 'super_admin') {
        router.replace('/dashboard');
      }
    };

    void checkStatus();

    const interval = window.setInterval(() => {
      void checkStatus();
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [role, router, school?.status, user]);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const title = searchParams.get('signup') === '1' ? 'Your account is pending approval.' : 'Your school account is under review.';

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-4xl items-center justify-center">
        <section className="w-full rounded-[2rem] border border-slate-200 bg-white p-8 text-center shadow-soft sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <ShieldAlert className="h-8 w-8" />
          </div>

          <h1 className="mt-6 font-heading text-4xl font-semibold tracking-tight text-slate-950">{title}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-slate-600">
            We are reviewing your school registration. Once approved, you can sign in and continue to onboarding if needed.
          </p>

          <div className="mt-8 grid gap-4 text-left md:grid-cols-2">
            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Current Status</p>
              <div className="mt-3 flex items-center gap-3 text-sm font-medium text-slate-700">
                <CircleAlert className="h-5 w-5 text-amber-500" />
                {loading ? 'Checking account state...' : school?.status ?? 'Pending review'}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">What happens next</p>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                Our team will approve your school account, after which your dashboard and onboarding flow will unlock automatically.
              </p>
            </div>
          </div>

          <div className="mt-8 rounded-3xl bg-brand-600 p-6 text-white shadow-soft">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-100">Contact support</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <a href={`tel:${contactPhone}`} className="inline-flex items-center justify-center gap-2 rounded-full bg-white/10 px-4 py-3 font-semibold text-white transition hover:bg-white/15">
                <Phone className="h-4 w-4" />
                {contactPhone}
              </a>
              <a href={`mailto:${contactEmail}`} className="inline-flex items-center justify-center gap-2 rounded-full bg-white/10 px-4 py-3 font-semibold text-white transition hover:bg-white/15">
                <Mail className="h-4 w-4" />
                {contactEmail}
              </a>
            </div>
          </div>

          <p className="mt-8 text-sm text-slate-500">
            Already approved?{' '}
            <Link href="/login" className="font-semibold text-brand-600 transition hover:text-brand-700">
              Sign in again
            </Link>
          </p>

          <div className="mt-6 flex justify-center">
            <Loader2 className={`h-5 w-5 text-brand-600 ${loading ? 'animate-spin' : ''}`} />
          </div>
        </section>
      </div>
    </main>
  );
}

function PendingApprovalFallback() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-4xl items-center justify-center">
        <section className="w-full rounded-[2rem] border border-slate-200 bg-white p-8 text-center shadow-soft sm:p-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading approval status...
          </div>
        </section>
      </div>
    </main>
  );
}
