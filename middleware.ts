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

// ---------------------------------------------------------------------------
// Simple middleware-level profile cache.
// Edge runtime restarts frequently so this helps within a single lifecycle.
// Keyed by user-id, expires after 60 seconds.
// ---------------------------------------------------------------------------
type MwCacheEntry = { profile: MiddlewareProfile; expiresAt: number };
const mwProfileCache = new Map<string, MwCacheEntry>();
const MW_PROFILE_TTL = 60_000; // 60 seconds

export async function middleware(request: NextRequest) {
  const { supabase, response } = createMiddlewareClient(request);

  // Use getSession() which is cheaper (reads from cookie) instead of getUser()
  // which requires a network round-trip to Supabase Auth server.
  // For middleware security we still validate if the session exists.
  const { data: sessionData } = await supabase.auth.getSession();
  const session = sessionData.session;
  const user = session?.user ?? null;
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
    '/reports',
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

  // Resolve role — try app_metadata first (avoids DB call entirely for super-admin)
  const isEnvSuperAdmin = isConfiguredSuperAdminEmail(user.email);
  const metaRole = user.app_metadata?.role as string | undefined;

  // Fast path: if role is available in JWT app_metadata or env config, skip DB
  if (isEnvSuperAdmin || metaRole === 'super_admin') {
    if (isSuperAdminRoute) return response;
    if (isPendingApprovalRoute) return redirectWithCookies(request, response, '/super-admin');
    if (isOnboardingRoute) return response;
    if (isDashboardRoute) return response;
    return response;
  }

  // Slow path: need DB for role/school/is_active — use cache to reduce hits
  const now = Date.now();
  let profile: MiddlewareProfile | null = null;
  const cached = mwProfileCache.get(user.id);

  if (cached && cached.expiresAt > now) {
    profile = cached.profile;
  } else {
    const { data: profileData } = await supabase
      .from('users')
      .select('school_id, role, is_active')
      .eq('id', user.id)
      .maybeSingle();

    profile = (profileData ?? null) as MiddlewareProfile | null;

    if (profile) {
      mwProfileCache.set(user.id, { profile, expiresAt: now + MW_PROFILE_TTL });
      // Prune cache if too large
      if (mwProfileCache.size > 200) {
        const firstKey = mwProfileCache.keys().next().value;
        if (firstKey) mwProfileCache.delete(firstKey);
      }
    }
  }

  const role = profile?.role ?? 'school_admin';
  const isSuperAdmin = role === 'super_admin' || isEnvSuperAdmin;

  // Check is_active — only query schools table if absolutely needed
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
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)'
  ]
};
