'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LineChart,
  Menu,
  MessageSquareText,
  School,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { formatSchoolDateTime } from '@/lib/school/date';

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

const navSections: NavSection[] = [
  {
    title: 'Overview',
    items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }]
  },
  {
    title: 'People',
    items: [
      { href: '/students', label: 'Students', icon: Users },
      { href: '/parents', label: 'Parents', icon: Users },
      { href: '/teachers', label: 'Teachers', icon: GraduationCap },
      { href: '/classes', label: 'Classes', icon: School }
    ]
  },
  {
    title: 'Academics',
    items: [
      { href: '/subjects', label: 'Subjects', icon: BookOpen },
      { href: '/attendance', label: 'Attendance', icon: ShieldCheck },
      { href: '/exams', label: 'Exams', icon: FileText },
      { href: '/results', label: 'Results', icon: LineChart },
      { href: '/timetable', label: 'Timetable', icon: CalendarDays }
    ]
  },
  {
    title: 'Operations',
    items: [
      { href: '/fees', label: 'Fees', icon: CircleDollarSign },
      { href: '/notices', label: 'Notices', icon: MessageSquareText },
      { href: '/ai-assistant', label: 'AI Assistant', icon: MessageSquareText }
    ]
  },
  {
    title: 'Insights',
    items: [
      { href: '/analytics', label: 'Analytics', icon: LineChart },
      { href: '/reports', label: 'Export Center', icon: FileSpreadsheet }
    ]
  },
  {
    title: 'System',
    items: [{ href: '/settings', label: 'Settings', icon: Settings }]
  }
];

// All nav hrefs flattened — used for prefetching
const allNavHrefs = navSections.flatMap((s) => s.items.map((i) => i.href));

export default function DashboardLayout({
  children
}: Readonly<{
  children: ReactNode;
}>) {
  const router = useRouter();
  const pathname = usePathname();
  const { school, role, user, loading } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const { rows: notifications, unreadCount, markRead, deleteNotification } = useNotifications(school?.id);

  // Close bell dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setBellOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!mobileOpen) {
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  // Hide loading bar and mobile nav when pathname settles
  useEffect(() => {
    setMobileOpen(false);
    setNavigating(false);
  }, [pathname]);

  // Prefetch all nav routes once on mount
  useEffect(() => {
    for (const href of allNavHrefs) {
      router.prefetch(href);
    }
  }, [router]);

  // Persist scroll position per-route
  useEffect(() => {
    const element = mainScrollRef.current;
    if (!element) {
      return;
    }

    const key = `dashboard-scroll:${pathname}`;
    const saved = window.sessionStorage.getItem(key);
    if (saved) {
      const parsed = Number.parseInt(saved, 10);
      if (Number.isFinite(parsed)) {
        element.scrollTo({ top: parsed, behavior: 'auto' });
      }
    }

    const onScroll = () => {
      window.sessionStorage.setItem(key, String(element.scrollTop));
    };

    element.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      element.removeEventListener('scroll', onScroll);
    };
  }, [pathname]);

  const displayName = useMemo(() => {
    if (school?.name) {
      return school.name;
    }

    return process.env.NEXT_PUBLIC_APP_NAME ?? 'EduNepal';
  }, [school?.name]);

  const avatarLabel = user?.user_metadata?.full_name?.toString().slice(0, 1)?.toUpperCase() ?? user?.email?.slice(0, 1)?.toUpperCase() ?? 'U';

  const signOut = async () => {
    const { createClient } = await import('@/lib/supabase/client');
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
  };

  // Instant nav handler: shows loading bar immediately on click,
  // then navigates. The bar disappears when pathname changes (above effect).
  const handleNavClick = useCallback((href: string) => {
    if (pathname !== href) {
      setNavigating(true);
    }
  }, [pathname]);

  return (
    <div className="h-screen overflow-hidden bg-transparent subtle-grid">
      {/* Top loading bar — shown immediately on nav click */}
      {navigating && <div className="nav-loading-bar" />}

      <div className="flex h-full">
        <aside className="hidden h-full w-72 shrink-0 border-r border-white/70 bg-white/80 backdrop-blur lg:flex lg:flex-col">
          <div className="sticky top-0 z-10 border-b border-slate-100 bg-white px-5 py-6">
            <Link href="/dashboard" className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-slate-50 px-4 py-4 shadow-sm" onClick={() => handleNavClick('/dashboard')}>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600 text-white">
                <LayoutDashboard className="h-6 w-6" />
              </div>
              <div>
                <p className="font-heading text-lg font-semibold text-slate-950">{displayName}</p>
                <p className="text-xs font-medium uppercase tracking-[0.22em] text-slate-500">School Workspace</p>
              </div>
            </Link>
          </div>

          <nav className="flex-1 overflow-y-auto px-5 py-8 pr-3">
            <div className="space-y-6">
              {navSections.map((section) => (
                <div key={section.title} className="space-y-2">
                  <p className="px-2 text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">{section.title}</p>
                  <div className="space-y-1">
                    {section.items.map((item) => {
                      const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                      const Icon = item.icon;

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          prefetch
                          scroll={false}
                          onClick={() => handleNavClick(item.href)}
                          onMouseEnter={() => router.prefetch(item.href)}
                          className={`nav-link-instant flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-colors ${active ? 'bg-brand-600 text-white shadow-soft' : 'text-slate-600 hover:bg-slate-100 hover:text-brand-700'}`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {item.label}
                          {/* Active indicator dot on right */}
                          {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/70" />}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </nav>

          <div className="sticky bottom-0 border-t border-slate-200/70 bg-white/80 p-5 backdrop-blur">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Account</p>
            <p className="mt-3 font-heading text-xl font-semibold text-slate-950">{loading ? 'Loading...' : role ?? 'school_admin'}</p>
            <p className="mt-1 text-sm text-slate-600">{user?.email ?? 'No signed-in user'}</p>
            <button
              type="button"
              onClick={signOut}
              className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 active:scale-95"
            >
              Sign out
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="sticky top-0 z-40 border-b border-white/70 bg-white/75 backdrop-blur-xl">
            <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
              <div className="flex items-center gap-3 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileOpen((open) => !open)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm transition active:scale-95"
                >
                  {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
                <div>
                  <p className="font-heading text-lg font-semibold text-slate-950">{displayName}</p>
                  <p className="text-xs font-medium uppercase tracking-[0.22em] text-slate-500">School Workspace</p>
                </div>
              </div>

              <div className="hidden items-center gap-3 lg:flex">
                <div className="rounded-2xl bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
                  Multi-tenant school dashboard
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 shadow-sm">
                  RLS protected tenant
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button type="button" className="hidden rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700 sm:inline-flex">
                  <ChevronDown className="mr-2 h-4 w-4" />
                  {displayName}
                </button>

                {/* Notification Bell */}
                <div ref={bellRef} className="relative">
                  <button
                    type="button"
                    id="notification-bell-btn"
                    onClick={() => {
                      setBellOpen((open) => !open);
                      if (!bellOpen && unreadCount > 0) void markRead();
                    }}
                    className="relative flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-brand-200 hover:text-brand-700 active:scale-95"
                    title="Notifications"
                  >
                    <Bell className="h-5 w-5" />
                    {unreadCount > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {bellOpen && (
                    <div className="absolute right-0 top-14 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white shadow-xl section-reveal">
                      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                        <p className="font-semibold text-slate-900">Notifications</p>
                        {notifications.some((n) => !n.is_read) && (
                          <button
                            type="button"
                            onClick={() => void markRead()}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-800"
                          >
                            <Check className="h-3.5 w-3.5" /> Mark all read
                          </button>
                        )}
                      </div>

                      <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <li className="px-4 py-6 text-center text-sm text-slate-400">No notifications yet.</li>
                        ) : (
                          notifications.map((n) => (
                            <li
                              key={n.id}
                              className={`group flex items-start gap-3 px-4 py-3 transition hover:bg-slate-50 ${
                                n.is_read ? 'opacity-60' : ''
                              }`}
                            >
                              <div
                                className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                                  n.is_read ? 'bg-slate-300' : 'bg-brand-500'
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900 leading-tight">{n.title}</p>
                                {n.message && <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{n.message}</p>}
                                <p className="mt-1 text-[10px] text-slate-400">
                                  {formatSchoolDateTime(n.created_at, school?.date_format ?? 'ad')}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void deleteNotification(n.id)}
                                className="shrink-0 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:text-rose-500"
                                title="Dismiss"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={signOut}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 active:scale-95"
                  title="Sign out"
                >
                  {avatarLabel}
                </button>
              </div>
            </div>
          </header>

          {mobileOpen ? (
            <div className="fixed inset-x-0 bottom-0 top-[76px] z-40 border-b border-slate-200 bg-white px-4 py-4 lg:hidden section-reveal">
              <div className="h-full space-y-5 overflow-y-auto pb-8">
                {navSections.map((section) => (
                  <div key={section.title} className="space-y-2">
                    <p className="px-1 text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">{section.title}</p>
                    <nav className="grid gap-2 sm:grid-cols-2">
                      {section.items.map((item) => {
                        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                        const Icon = item.icon;

                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            prefetch
                            scroll={false}
                            onClick={() => {
                              setMobileOpen(false);
                              handleNavClick(item.href);
                            }}
                            onMouseEnter={() => router.prefetch(item.href)}
                            className={`nav-link-instant flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-colors ${active ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-slate-50 text-slate-700'}`}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            {item.label}
                          </Link>
                        );
                      })}
                    </nav>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <main
            ref={mainScrollRef}
            key={pathname}
            className="page-enter min-h-0 flex-1 overflow-y-auto bg-transparent px-4 py-6 sm:px-6 lg:px-8"
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}