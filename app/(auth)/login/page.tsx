'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Loader2, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { loginSchema, type LoginFormValues } from '@/lib/validations/auth';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const appName = process.env.NEXT_PUBLIC_APP_NAME ?? 'EduNepal';

export default function LoginPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const { refreshAuth } = useAuth();
  const { register, handleSubmit, formState: { errors } } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      rememberMe: true
    }
  });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true);
    const supabase = createClient({ persistSession: true });

    const { data, error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password
    });

    if (error || !data.user) {
      toast.error(error?.message ?? 'Unable to sign in.');
      setSubmitting(false);
      return;
    }

    const accessToken = data.session?.access_token ?? '';

    try {
      const storageKeys = Object.keys(sessionStorage);
      storageKeys
        .filter((key) => key.startsWith('auth-ctx:'))
        .forEach((key) => sessionStorage.removeItem(key));
    } catch {
      // Ignore storage errors; login should still continue.
    }

    const routeResponse = await fetch('/api/auth/resolve-next-route', {
      method: 'GET',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      cache: 'no-store'
    });

    let nextRoute = '/pending-approval';
    if (routeResponse.ok) {
      const routePayload = (await routeResponse.json()) as { nextRoute?: string };
      nextRoute = routePayload.nextRoute ?? '/pending-approval';
    }

    await refreshAuth();
    toast.success('Welcome back.');
    router.push(nextRoute);
    setSubmitting(false);
  });

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-7xl items-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid w-full gap-8 lg:grid-cols-[0.92fr_1.08fr] lg:items-center">
          <section className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <ShieldCheck className="h-4 w-4" />
              Secure school access
            </div>
            <h1 className="mt-6 font-heading text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
              Sign in to {appName}
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-8 text-slate-600">
              Manage your school workspace, review notices, and continue right where you left off.
            </p>

            <div className="mt-8 rounded-3xl bg-slate-50 p-5">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Need help?</p>
              <p className="mt-3 text-sm leading-6 text-slate-600">Contact the team if your school is not yet approved or if onboarding is incomplete.</p>
              <div className="mt-4 flex flex-col gap-2 text-sm font-medium text-brand-700">
                <a href={`tel:${process.env.NEXT_PUBLIC_CONTACT_PHONE ?? ''}`}>{process.env.NEXT_PUBLIC_CONTACT_PHONE}</a>
                <a href={`mailto:${process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? ''}`}>{process.env.NEXT_PUBLIC_CONTACT_EMAIL}</a>
              </div>
            </div>
          </section>

          <section className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
            <form onSubmit={onSubmit} className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="email">
                  Email
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <Mail className="h-5 w-5 text-slate-400" />
                  <input id="email" type="email" autoComplete="email" className="w-full bg-transparent text-sm outline-none" placeholder="admin@school.edu.np" {...register('email')} />
                </div>
                {errors.email && <p className="mt-2 text-sm text-red-600">{errors.email.message}</p>}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="password">
                  Password
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <LockKeyhole className="h-5 w-5 text-slate-400" />
                  <input id="password" type="password" autoComplete="current-password" className="w-full bg-transparent text-sm outline-none" placeholder="Enter your password" {...register('password')} />
                </div>
                {errors.password && <p className="mt-2 text-sm text-red-600">{errors.password.message}</p>}
              </div>

              <div className="flex items-center justify-between gap-4">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-600">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" {...register('rememberMe')} />
                  Remember me for 30 days
                </label>
                <Link href="/forgot-password" className="text-sm font-semibold text-brand-600 transition hover:text-brand-700">
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                Sign In
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-600">
              New school?{' '}
              <Link href="/signup" className="font-semibold text-brand-600 transition hover:text-brand-700">
                Create an account
              </Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}