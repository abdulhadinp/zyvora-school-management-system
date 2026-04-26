'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CircleDollarSign,
  GraduationCap,
  LayoutDashboard,
  LineChart,
  MessagesSquare,
  ShieldCheck,
  Users
} from 'lucide-react';

type IconType = typeof ShieldCheck;

const appName = process.env.NEXT_PUBLIC_APP_NAME ?? 'EduNepal';
const contactPhone = process.env.NEXT_PUBLIC_CONTACT_PHONE ?? '+977-9744707290';
const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? 'codebyhadi5@gmail.com';

const showcaseMetrics = [
  {
    label: 'Attendance Rate',
    value: 97,
    suffix: '%',
    delta: '+4.2% this term',
    description: 'Consistent daily attendance across all grade levels.'
  },
  {
    label: 'Average Score',
    value: 84,
    suffix: '.6%',
    delta: '+6.1 points',
    description: 'Stronger exam performance with clear subject insights.'
  },
  {
    label: 'Fee Collection',
    value: 91,
    suffix: '%',
    delta: 'On track for renewal',
    description: 'Healthy fee recovery with transparent payment tracking.'
  }
] as const;

const features: Array<{
  title: string;
  description: string;
  icon: IconType;
}> = [
  {
    title: 'Student Management',
    description: 'Maintain unified profiles, roll numbers, and admissions per school.',
    icon: Users
  },
  {
    title: 'Teacher Management',
    description: 'Map staff to grades, subjects, and responsibilities with confidence.',
    icon: GraduationCap
  },
  {
    title: 'Results & Marks',
    description: 'Collect exam marks, compute grades, and surface performance trends.',
    icon: LineChart
  },
  {
    title: 'Attendance',
    description: 'Mark daily attendance fast and catch patterns before they become issues.',
    icon: ShieldCheck
  },
  {
    title: 'Timetable',
    description: 'Organize periods and class schedules without manual spreadsheet chaos.',
    icon: CalendarDays
  },
  {
    title: 'Fees',
    description: 'Track dues, payments, and collection status by student and school.',
    icon: CircleDollarSign
  },
  {
    title: 'Parent Portal',
    description: 'Give parents a clean window into notices, results, and attendance.',
    icon: BookOpen
  },
  {
    title: 'AI Assistant',
    description: 'Answer school questions, draft notices, and summarize student risk.',
    icon: MessagesSquare
  }
];

function useCountUp(target: number, active: boolean) {
  const [value, setValue] = useState(0);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active) {
      return;
    }

    let frame = 0;
    const totalFrames = 42;

    const step = () => {
      frame += 1;
      const nextValue = Math.round(target * (frame / totalFrames));
      setValue(nextValue >= target ? target : nextValue);

      if (frame < totalFrames) {
        animationRef.current = window.requestAnimationFrame(step);
      }
    };

    animationRef.current = window.requestAnimationFrame(step);

    return () => {
      if (animationRef.current !== null) {
        window.cancelAnimationFrame(animationRef.current);
      }
    };
  }, [active, target]);

  return value;
}

function useInView<T extends HTMLElement>(threshold = 0.35) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const element = ref.current;

    if (!element) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
        }
      },
      { threshold }
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, [threshold]);

  return { ref, inView };
}

function MetricCard({
  label,
  value,
  suffix,
  delta,
  description,
  index
}: (typeof showcaseMetrics)[number] & { index: number }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const animatedValue = useCountUp(value, inView);

  return (
    <div
      ref={ref}
      className="group relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-card"
      style={{ transitionDelay: `${index * 80}ms` }}
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-400 via-brand-500 to-brand-600" />
      <p className="text-sm font-medium uppercase tracking-[0.24em] text-slate-500">{label}</p>
      <div className="mt-4 flex items-end gap-1">
        <span className="font-heading text-5xl font-semibold text-slate-900">{animatedValue}</span>
        <span className="pb-1 font-heading text-2xl font-semibold text-brand-600">{suffix}</span>
      </div>
      <p className="mt-3 text-sm font-medium text-brand-600">{delta}</p>
      <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
      <div className="mt-5 flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-brand-500" />
        <span className="text-xs font-medium uppercase tracking-[0.2em] text-slate-400">Live school pulse</span>
      </div>
    </div>
  );
}

function FeatureCard({ title, description, icon: Icon }: (typeof features)[number]) {
  return (
    <div className="group rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-card">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="mt-5 font-heading text-xl font-semibold text-slate-900">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-slate-600">{description}</p>
    </div>
  );
}

export default function LandingPage() {
  const navLinks = useMemo(
    () => [
      { href: '#features', label: 'Features' },
      { href: '#progress', label: 'Live Progress' },
      { href: '#contact', label: 'Contact' }
    ],
    []
  );

  return (
    <main className="min-h-screen bg-hero-radial">
      <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-soft">
              <LayoutDashboard className="h-5 w-5" />
            </div>
            <div>
              <p className="font-heading text-lg font-semibold text-slate-900">{appName}</p>
              <p className="text-xs font-medium uppercase tracking-[0.24em] text-slate-500">School SaaS</p>
            </div>
          </Link>

          <nav className="hidden items-center gap-8 md:flex">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className="text-sm font-medium text-slate-600 transition hover:text-brand-600">
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-full border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-600 transition hover:bg-brand-50"
            >
              Login
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center justify-center rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700"
            >
              Sign Up
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-4 pb-16 pt-20 sm:px-6 lg:px-8 lg:pt-28">
        <div className="grid gap-16 lg:grid-cols-[1.08fr_0.92fr] lg:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center rounded-full border border-brand-100 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 shadow-sm">
              Built for Nepal schools from Grade 1 to 12
            </div>
            <h1 className="mt-6 font-heading text-5xl font-semibold tracking-tight text-balance text-slate-950 sm:text-6xl lg:text-7xl">
              The Smart School Management Platform for Nepal
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600 sm:text-xl">
              Run admissions, attendance, results, fees, notices, and AI-powered insights from one secure multi-tenant workspace.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700"
              >
                Login
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition hover:border-brand-200 hover:text-brand-600"
              >
                Sign Up
              </Link>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {['RLS enforced per school', 'Supabase-backed auth', 'AI assistant ready'].map((item) => (
                <div key={item} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-600 shadow-sm">
                  {item}
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -left-8 -top-8 h-28 w-28 rounded-full bg-brand-200/40 blur-3xl" />
            <div className="absolute -bottom-10 right-0 h-32 w-32 rounded-full bg-brand-300/30 blur-3xl" />
            <div className="relative rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft">
              <div className="rounded-[1.5rem] border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-500">School Snapshot</p>
                    <h2 className="mt-1 font-heading text-2xl font-semibold text-slate-950">Live operational overview</h2>
                  </div>
                  <div className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-brand-700">
                    Today
                  </div>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {[
                    { label: 'Students Active', value: '1,248' },
                    { label: 'Teachers Online', value: '87' },
                    { label: 'Attendance Marked', value: '96%' },
                    { label: 'Fee Balance', value: 'NPR 2.4M' }
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">{stat.label}</p>
                      <p className="mt-3 font-heading text-3xl font-semibold text-slate-950">{stat.value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-6 rounded-2xl bg-brand-600 px-5 py-4 text-white shadow-soft">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-brand-100">AI insight</p>
                      <p className="mt-1 text-lg font-semibold">12 students need attendance intervention this week.</p>
                    </div>
                    <ShieldCheck className="h-10 w-10 shrink-0 text-brand-100" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="progress" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-brand-600">Live Progress</p>
            <h2 className="mt-3 font-heading text-3xl font-semibold text-slate-950 sm:text-4xl">A clean view into school performance</h2>
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {showcaseMetrics.map((metric, index) => (
            <MetricCard key={metric.label} index={index} {...metric} />
          ))}
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-brand-600">Features</p>
          <h2 className="mt-3 font-heading text-3xl font-semibold text-slate-950 sm:text-4xl">Everything a Nepal school needs in one system</h2>
          <p className="mt-4 text-lg leading-8 text-slate-600">
            Launch with the core modules now, then expand into onboarding, operations, reporting, and AI as your school grows.
          </p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {features.map((feature) => (
            <FeatureCard key={feature.title} {...feature} />
          ))}
        </div>
      </section>

      <section id="contact" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid gap-6 rounded-[2rem] border border-slate-200 bg-white p-8 shadow-soft lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-brand-600">Get started</p>
            <h2 className="mt-3 font-heading text-3xl font-semibold text-slate-950 sm:text-4xl">Contact us to get started</h2>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-600">
              We will help you activate your school workspace, set up onboarding, and configure the right tenant structure for your institution.
            </p>
          </div>

          <div className="rounded-[1.5rem] bg-slate-50 p-6">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Contact</p>
            <a href={`tel:${contactPhone}`} className="mt-4 block font-heading text-2xl font-semibold text-brand-700">
              {contactPhone}
            </a>
            <a href={`mailto:${contactEmail}`} className="mt-3 block text-lg font-medium text-slate-700">
              {contactEmail}
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-slate-500 sm:px-6 lg:px-8 md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} {appName}. All rights reserved.</p>
          <div className="flex flex-wrap gap-4">
            <a href={`tel:${contactPhone}`} className="transition hover:text-brand-600">{contactPhone}</a>
            <a href={`mailto:${contactEmail}`} className="transition hover:text-brand-600">{contactEmail}</a>
          </div>
        </div>
      </footer>
    </main>
  );
}