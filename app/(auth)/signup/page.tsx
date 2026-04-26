'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Loader2, School, User, Mail, Phone, LockKeyhole } from 'lucide-react';
import { toast } from 'sonner';
import { signupSchema, type SignupFormValues } from '@/lib/validations/auth';

const appName = process.env.NEXT_PUBLIC_APP_NAME ?? 'EduNepal';

export default function SignupPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      schoolName: '',
      adminFullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: ''
    }
  });

  const onSubmit = handleSubmit(async ({ confirmPassword: _confirmPassword, ...values }) => {
    setSubmitting(true);
    const response = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(values)
    });

    const payload = (await response.json()) as { ok?: boolean; error?: string };

    if (!response.ok) {
      toast.error(payload.error ?? 'Unable to create account.');
      setSubmitting(false);
      return;
    }

    toast.success('Your account is pending approval.');
    router.push('/pending-approval?signup=1');
    router.refresh();
    setSubmitting(false);
  });

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-7xl items-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid w-full gap-8 lg:grid-cols-[0.92fr_1.08fr] lg:items-center">
          <section className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <School className="h-4 w-4" />
              Start a new school workspace
            </div>
            <h1 className="mt-6 font-heading text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
              Create your {appName} account
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-8 text-slate-600">
              Register your school, and we will review the request before activation.
            </p>
          </section>

          <section className="rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:p-10">
            <form onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="schoolName">
                  School Name
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <School className="h-5 w-5 text-slate-400" />
                  <input id="schoolName" className="w-full bg-transparent text-sm outline-none" placeholder="Shree Nepal Secondary School" {...register('schoolName')} />
                </div>
                {errors.schoolName && <p className="mt-2 text-sm text-red-600">{errors.schoolName.message}</p>}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="adminFullName">
                  Admin Full Name
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <User className="h-5 w-5 text-slate-400" />
                  <input id="adminFullName" className="w-full bg-transparent text-sm outline-none" placeholder="Abdul Hadi" {...register('adminFullName')} />
                </div>
                {errors.adminFullName && <p className="mt-2 text-sm text-red-600">{errors.adminFullName.message}</p>}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="phone">
                  Phone
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <Phone className="h-5 w-5 text-slate-400" />
                  <input id="phone" className="w-full bg-transparent text-sm outline-none" placeholder="+977-98XXXXXXXX" {...register('phone')} />
                </div>
                {errors.phone && <p className="mt-2 text-sm text-red-600">{errors.phone.message}</p>}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="email">
                  Email
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <Mail className="h-5 w-5 text-slate-400" />
                  <input id="email" type="email" className="w-full bg-transparent text-sm outline-none" placeholder="admin@school.edu.np" {...register('email')} />
                </div>
                {errors.email && <p className="mt-2 text-sm text-red-600">{errors.email.message}</p>}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="password">
                  Password
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <LockKeyhole className="h-5 w-5 text-slate-400" />
                  <input id="password" type="password" className="w-full bg-transparent text-sm outline-none" placeholder="Create a password" {...register('password')} />
                </div>
                {errors.password && <p className="mt-2 text-sm text-red-600">{errors.password.message}</p>}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700" htmlFor="confirmPassword">
                  Confirm Password
                </label>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-400 focus-within:bg-white">
                  <LockKeyhole className="h-5 w-5 text-slate-400" />
                  <input id="confirmPassword" type="password" className="w-full bg-transparent text-sm outline-none" placeholder="Confirm password" {...register('confirmPassword')} />
                </div>
                {errors.confirmPassword && <p className="mt-2 text-sm text-red-600">{errors.confirmPassword.message}</p>}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="md:col-span-2 inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                Create Pending Account
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-600">
              Already have an account?{' '}
              <Link href="/login" className="font-semibold text-brand-600 transition hover:text-brand-700">
                Sign in
              </Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}