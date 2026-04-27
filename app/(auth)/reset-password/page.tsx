'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  resetPasswordSchema,
  type ResetPasswordFormValues
} from '@/lib/validations/auth';
import { createClient } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: '',
      confirmPassword: ''
    }
  });

  const supabase = useMemo(() => createClient({ persistSession: true }), []);

  useEffect(() => {
    let active = true;
    let sawRecoveryEvent = false;

    const verifyRecoverySession = async () => {
      const url = new URL(window.location.href);
      const code = url.searchParams.get('code');
      const tokenHash = url.searchParams.get('token_hash');
      const queryType = url.searchParams.get('type');
      const errorDescription = url.searchParams.get('error_description');
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const hashType = hashParams.get('type');
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const hasRecoveryIntent =
        Boolean(code) ||
        Boolean(tokenHash) ||
        Boolean(accessToken && refreshToken) ||
        queryType === 'recovery' ||
        hashType === 'recovery';

      if (errorDescription && active) {
        toast.error(decodeURIComponent(errorDescription));
      }

      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);

        if (!active) {
          return;
        }

        if (error || !data.session) {
          setHasRecoverySession(false);
          setVerifying(false);
          return;
        }

        setHasRecoverySession(true);
        setVerifying(false);
        return;
      }

      if (tokenHash && (queryType === 'recovery' || !queryType)) {
        const { data, error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'recovery'
        });

        if (!active) {
          return;
        }

        setHasRecoverySession(!error && Boolean(data.session));
        setVerifying(false);
        return;
      }

      if (accessToken && refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken
        });

        if (!active) {
          return;
        }

        setHasRecoverySession(!error && Boolean(data.session));
        setVerifying(false);
        return;
      }

      if (!hasRecoveryIntent) {
        // Fallback for SDK auto-detected recovery sessions where URL fragments are already consumed.
        await new Promise((resolve) => setTimeout(resolve, 250));
      }

      const { data } = await supabase.auth.getSession();

      if (!active) {
        return;
      }

      setHasRecoverySession(Boolean(data.session) && (hasRecoveryIntent || sawRecoveryEvent));
      setVerifying(false);
    };

    void verifyRecoverySession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) {
        return;
      }

      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        if (event === 'PASSWORD_RECOVERY') {
          sawRecoveryEvent = true;
        }
        setHasRecoverySession(Boolean(session));
        setVerifying(false);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase]);

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true);

    const { error } = await supabase.auth.updateUser({
      password: values.password
    });

    if (error) {
      toast.error(error.message);
      setSubmitting(false);
      return;
    }

    reset();
    setShowSuccess(true);
    toast.success('Password updated successfully.');

    await supabase.auth.signOut();

    setTimeout(() => {
      router.push('/login');
    }, 1200);
  });

  if (verifying) {
    return (
      <main className="min-h-screen bg-slate-50">
        <div className="mx-auto flex min-h-screen max-w-4xl items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-slate-200 bg-white px-6 py-8 text-center shadow-soft">
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-brand-600" />
            <p className="mt-3 text-sm text-slate-600">Verifying reset link...</p>
          </div>
        </div>
      </main>
    );
  }

  if (!hasRecoverySession) {
    return (
      <main className="min-h-screen bg-slate-50">
        <div className="mx-auto flex min-h-screen max-w-4xl items-center px-4 py-10 sm:px-6 lg:px-8">
          <section className="w-full rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
            <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-700">
              <ShieldCheck className="h-4 w-4" />
              Recovery session required
            </div>
            <h1 className="mt-6 font-heading text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Reset link is invalid or expired
            </h1>
            <p className="mt-3 text-slate-600">
              Please request a new password reset link from the forgot password page.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/forgot-password"
                className="inline-flex items-center rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Request new link
              </Link>
              <Link href="/login" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-800">
                <ArrowLeft className="h-4 w-4" />
                Back to login
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-4xl items-center px-4 py-10 sm:px-6 lg:px-8">
        <section className="w-full rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
            <ShieldCheck className="h-4 w-4" />
            Set new password
          </div>

          <h1 className="mt-6 font-heading text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Choose a new password
          </h1>
          <p className="mt-3 text-slate-600">
            Your reset link is verified. Enter a strong new password to complete account recovery.
          </p>

          {showSuccess ? (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-700">
              <p className="inline-flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                Password changed. Redirecting to login...
              </p>
            </div>
          ) : null}

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="password">
                New password
              </label>
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                <LockKeyhole className="h-5 w-5 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  className="w-full bg-transparent text-sm outline-none"
                  placeholder="Minimum 8 characters"
                  {...register('password')}
                />
              </div>
              {errors.password && <p className="mt-2 text-sm text-red-600">{errors.password.message}</p>}
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="confirmPassword">
                Confirm new password
              </label>
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                <LockKeyhole className="h-5 w-5 text-slate-400" />
                <input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  className="w-full bg-transparent text-sm outline-none"
                  placeholder="Re-enter password"
                  {...register('confirmPassword')}
                />
              </div>
              {errors.confirmPassword && <p className="mt-2 text-sm text-red-600">{errors.confirmPassword.message}</p>}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
              Update password
            </button>
          </form>

          <Link href="/login" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-800">
            <ArrowLeft className="h-4 w-4" />
            Back to login
          </Link>
        </section>
      </div>
    </main>
  );
}
