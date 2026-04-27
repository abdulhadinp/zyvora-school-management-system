'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  forgotPasswordSchema,
  type ForgotPasswordFormValues
} from '@/lib/validations/auth';
import { createClient } from '@/lib/supabase/client';

const appName = process.env.NEXT_PUBLIC_APP_NAME ?? 'EduNepal';

export default function ForgotPasswordPage() {
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, formState: { errors }, reset } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: ''
    }
  });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true);
    const supabase = createClient({ persistSession: true });
    const redirectTo = `${window.location.origin}/reset-password`;

    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo
    });

    if (error) {
      toast.error(error.message);
      setSubmitting(false);
      return;
    }

    toast.success('Password reset link sent. Check your email inbox.');
    reset();
    setSubmitting(false);
  });

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-4xl items-center px-4 py-10 sm:px-6 lg:px-8">
        <section className="w-full rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
            <ShieldCheck className="h-4 w-4" />
            Account recovery
          </div>

          <h1 className="mt-6 font-heading text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Reset your {appName} password
          </h1>
          <p className="mt-3 max-w-2xl text-slate-600">
            Enter your account email and we will send a one-time reset link. The link includes a secure OTP token and expires automatically.
          </p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="email">
                Email
              </label>
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                <Mail className="h-5 w-5 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  className="w-full bg-transparent text-sm outline-none"
                  placeholder="admin@school.edu.np"
                  {...register('email')}
                />
              </div>
              {errors.email && <p className="mt-2 text-sm text-red-600">{errors.email.message}</p>}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              Send reset link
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
