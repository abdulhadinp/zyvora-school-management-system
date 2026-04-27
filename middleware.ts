import { NextResponse, type NextRequest } from 'next/server';
import { createMiddlewareClient } from '@/lib/supabase/middleware';
import type { Database } from '@/types/database.types';
import { isConfiguredSuperAdminEmail } from '@/lib/auth/superAdmin';

type MiddlewareProfile = Pick<Database['public']['Tables']['users']['Row'], 'school_id' | 'role' | 'is_active'>;

function copyCookies(source: NextResponse, target: NextResponse) {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
}

function redirectWithCookies(request: NextRequest, sourceResponse: NextResponse, pathname: string) {
  const redirectResponse = NextResponse.redirect(new URL(pathname, request.url));
  copyCookies(sourceResponse, redirectResponse);
  return redirectResponse;
}

export async function middleware(request: NextRequest) {
  const { supabase, response } = createMiddlewareClient(request);
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  const pathname = request.nextUrl.pathname;

  const modulePrefixes = [
    '/dashboard',
    '/students',
    '/parents',
    '/teachers',
    '/classes',
    '/subjects',
    '/attendance',
    '/exams',
    '/results',
    '/timetable',
    '/fees',
    '/notices',
    '/ai-assistant',
    '/analytics',
    '/settings'
  ];
  const isDashboardRoute = modulePrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const isOnboardingRoute = pathname.startsWith('/onboarding');
  const isSuperAdminRoute = pathname.startsWith('/super-admin');
  const isPendingApprovalRoute = pathname === '/pending-approval';

  if (!user) {
    if (isDashboardRoute || isOnboardingRoute || isSuperAdminRoute || isPendingApprovalRoute) {
      return redirectWithCookies(request, response, '/login');
    }

    return response;
  }

  const { data: profileData } = await supabase.from('users').select('school_id, role, is_active').eq('id', user.id).maybeSingle();
  const profile = (profileData ?? null) as MiddlewareProfile | null;
  const role = profile?.role ?? user.app_metadata?.role ?? 'school_admin';
  const isEnvSuperAdmin = isConfiguredSuperAdminEmail(user.email);
  const isSuperAdmin = role === 'super_admin' || isEnvSuperAdmin;

  let isActiveUser = Boolean(profile?.is_active);
  if (!isActiveUser && profile?.school_id) {
    const { data: schoolData } = await supabase
      .from('schools')
      .select('status')
      .eq('id', profile.school_id)
      .maybeSingle<Pick<Database['public']['Tables']['schools']['Row'], 'status'>>();

    isActiveUser = schoolData?.status === 'active';
  }

  if (isSuperAdminRoute && !isSuperAdmin) {
    return redirectWithCookies(request, response, '/dashboard');
  }

  if (isPendingApprovalRoute) {
    if (isSuperAdmin) {
      return redirectWithCookies(request, response, '/super-admin');
    }

    if (isActiveUser) {
      return redirectWithCookies(request, response, '/dashboard');
    }

    return response;
  }

  if (isOnboardingRoute) {
    if (!isActiveUser && !isSuperAdmin) {
      return redirectWithCookies(request, response, '/pending-approval');
    }

    return response;
  }

  if (isDashboardRoute) {
    if (!isActiveUser && !isSuperAdmin) {
      return redirectWithCookies(request, response, '/pending-approval');
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)']
};
