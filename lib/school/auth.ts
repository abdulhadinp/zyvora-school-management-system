import { NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from '@/types/database.types';
import { createAdminClient } from '@/lib/supabase/admin';

type UserRow = Database['public']['Tables']['users']['Row'];
type UserRole = Database['public']['Enums']['user_role'];

export type SchoolAccessContext = {
  admin: ReturnType<typeof createAdminClient>;
  profile: Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'>;
  schoolId: string;
};

export async function resolveLinkedSchoolId(
  admin: ReturnType<typeof createAdminClient>,
  profile: Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'>,
  userId: string
) {
  if (profile.school_id) {
    return profile.school_id;
  }

  if (profile.role !== 'school_admin') {
    return null;
  }

  const { data: activeSchools, error } = await admin
    .from('schools')
    .select('id')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(2)
    .returns<Array<Pick<Database['public']['Tables']['schools']['Row'], 'id'>>>();

  if (error || !activeSchools || activeSchools.length !== 1) {
    return null;
  }

  const schoolId = activeSchools[0]!.id;

  await admin
    .from('users')
    .update({ school_id: schoolId, is_active: true } as never)
    .eq('id', userId);

  return schoolId;
}

// ---------------------------------------------------------------------------
// Server-side in-process token → profile cache.
// Supabase JWT tokens are typically valid for 1 hour. We cache the resolved
// profile for 90 seconds so every API route doesn't need to hit the DB twice
// (getUser + users table) on every single request.
// ---------------------------------------------------------------------------
type ProfileCacheEntry = {
  profile: Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'>;
  expiresAt: number;
};

const TOKEN_PROFILE_TTL = 90_000; // 90 seconds
const profileCache = new Map<string, ProfileCacheEntry>();

// Use the last 32 chars of the token as a key fingerprint to avoid huge keys
function tokenFingerprint(token: string) {
  return token.slice(-32);
}

function createCookieAuthClient() {
  const cookieStore = cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(_cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          // Route handlers using this helper only need read access for auth fallback.
        }
      }
    }
  );
}

export async function requireSchoolRoles(
  request: Request,
  allowedRoles: UserRole[] = ['school_admin', 'super_admin']
) {
  try {
    const authHeader = request.headers.get('authorization') ?? '';
    const accessToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7) : '';
    const admin = createAdminClient();

    if (!accessToken) {
      const cookieClient = createCookieAuthClient();
      const { data: cookieAuthData } = await cookieClient.auth.getUser();
      const cookieUser = cookieAuthData.user;

      if (!cookieUser) {
        return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
      }

      const cacheKey = `uid:${cookieUser.id}`;
      const now = Date.now();
      const cached = profileCache.get(cacheKey);
      let profile: Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'> | null = null;

      if (cached && cached.expiresAt > now) {
        profile = cached.profile;
      } else {
        const { data: freshProfile, error } = await admin
          .from('users')
          .select('id, full_name, role, school_id')
          .eq('id', cookieUser.id)
          .maybeSingle<Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'>>();

        if (error || !freshProfile) {
          return { error: NextResponse.json({ error: 'Unable to resolve account context.' }, { status: 403 }) };
        }

        profile = freshProfile;
        profileCache.set(cacheKey, { profile, expiresAt: now + TOKEN_PROFILE_TTL });
      }

      if (!allowedRoles.includes(profile.role)) {
        return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
      }

      const schoolId = await resolveLinkedSchoolId(admin, profile, cookieUser.id);

      if (!schoolId) {
        return { error: NextResponse.json({ error: 'No school linked to account' }, { status: 400 }) };
      }

      return {
        admin,
        profile,
        schoolId
      } satisfies SchoolAccessContext;
    }

    const fp = tokenFingerprint(accessToken);
    const cacheKey = `tk:${fp}`;
    const now = Date.now();

    // Try cache first — avoids getUser() + DB query on hot paths
    const cached = profileCache.get(cacheKey);
    let profile: Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'> | null = null;
    let resolvedUserId: string | null = null;

    if (cached && cached.expiresAt > now) {
      profile = cached.profile;
    } else {
      // Verify token with Supabase auth
      const { data: authData } = await admin.auth.getUser(accessToken);
      resolvedUserId = authData.user?.id ?? null;

      if (!resolvedUserId) {
        const cookieClient = createCookieAuthClient();
        const { data: cookieAuthData } = await cookieClient.auth.getUser();
        resolvedUserId = cookieAuthData.user?.id ?? null;
      }

      if (!resolvedUserId) {
        return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
      }

      const { data: freshProfile, error } = await admin
        .from('users')
        .select('id, full_name, role, school_id')
        .eq('id', resolvedUserId)
        .maybeSingle<Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'>>();

      if (error || !freshProfile) {
        return { error: NextResponse.json({ error: 'Unable to resolve account context.' }, { status: 403 }) };
      }

      profile = freshProfile;
      profileCache.set(cacheKey, { profile, expiresAt: now + TOKEN_PROFILE_TTL });

      // Prune cache when it grows large (simple LRU-lite: evict oldest 20%)
      if (profileCache.size > 500) {
        const keys = Array.from(profileCache.keys());
        keys.slice(0, Math.floor(keys.length * 0.2)).forEach((k) => profileCache.delete(k));
      }
    }

    if (!allowedRoles.includes(profile.role)) {
      return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
    }

    const userId = resolvedUserId as string;
    const schoolId = await resolveLinkedSchoolId(admin, profile, userId);

    if (!schoolId) {
      return { error: NextResponse.json({ error: 'No school linked to account' }, { status: 400 }) };
    }

    return {
      admin,
      profile,
      schoolId
    } satisfies SchoolAccessContext;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error('Auth Error in requireSchoolRoles:', error.message, error.stack);
    return { error: NextResponse.json({ error: 'Authentication error', details: error.message }, { status: 500 }) };
  }
}
