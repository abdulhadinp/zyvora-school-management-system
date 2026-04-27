'use client';

import { useEffect } from 'react';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { useAuthStore } from '@/store/authStore';
import type { Database } from '@/types/database.types';

const supabase = createClient();
let authInitialized = false;
let authListenerAttached = false;

type SchoolRow = Database['public']['Tables']['schools']['Row'];

// ---------------------------------------------------------------------------
// Client-side session → context cache (sessionStorage).
// The /api/auth/context fetch is expensive (two DB calls). We cache the
// result in sessionStorage keyed by a fingerprint of the access-token so:
//   1. Hard reloads reuse the cached context without a round-trip.
//   2. After sign-out / token refresh the cache is automatically stale.
// ---------------------------------------------------------------------------
const AUTH_CONTEXT_TTL = 300_000; // 5 minutes

function authContextCacheKey(token: string) {
  return `auth-ctx:${token.slice(-32)}`;
}

type AuthContextPayload = {
  role: Database['public']['Enums']['user_role'] | null;
  school: SchoolRow | null;
};

function readAuthContextCache(token: string): AuthContextPayload | null {
  try {
    const raw = sessionStorage.getItem(authContextCacheKey(token));
    if (!raw) return null;
    const entry = JSON.parse(raw) as { payload: AuthContextPayload; expiresAt: number };
    if (entry.expiresAt < Date.now()) {
      sessionStorage.removeItem(authContextCacheKey(token));
      return null;
    }
    return entry.payload;
  } catch {
    return null;
  }
}

function writeAuthContextCache(token: string, payload: AuthContextPayload) {
  try {
    sessionStorage.setItem(
      authContextCacheKey(token),
      JSON.stringify({ payload, expiresAt: Date.now() + AUTH_CONTEXT_TTL })
    );
  } catch {
    // sessionStorage quota exceeded – silently skip
  }
}

async function syncAuthUser(
  user: User | null,
  accessToken: string | null,
  setAuthState: ReturnType<typeof useAuthStore.getState>['setAuthState'],
  clearAuth: ReturnType<typeof useAuthStore.getState>['clearAuth']
) {
  if (!user) {
    clearAuth();
    return;
  }

  try {
    if (!accessToken) {
      setAuthState({ user, school: null, role: null });
      return;
    }

    // Check sessionStorage cache first — skips the network fetch on repeat visits
    const cached = readAuthContextCache(accessToken);
    if (cached) {
      setAuthState({ user, school: cached.school, role: cached.role });
      return;
    }

    const response = await fetch('/api/auth/context', {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store'
    });

    if (!response.ok) {
      setAuthState({ user, school: null, role: null });
      return;
    }

    const payload = (await response.json()) as AuthContextPayload;
    writeAuthContextCache(accessToken, payload);

    setAuthState({
      user,
      school: payload.school ?? null,
      role: payload.role ?? null
    });
  } catch {
    setAuthState({ user, school: null, role: null });
  }
}

export function useAuth() {
  const authState = useAuthStore();

  useEffect(() => {
    let active = true;

    if (!authInitialized) {
      authInitialized = true;
      authState.setLoading(true);

      void supabase.auth.getSession().then(async ({ data }) => {
        if (!active) {
          return;
        }

        await syncAuthUser(
          data.session?.user ?? null,
          data.session?.access_token ?? null,
          authState.setAuthState,
          authState.clearAuth
        );
      });
    }

    if (!authListenerAttached) {
      authListenerAttached = true;

      supabase.auth.onAuthStateChange(async (_event, session) => {
        // On SIGNED_OUT clear the session-storage cache
        if (!session) {
          try { sessionStorage.clear(); } catch { /* ignore */ }
        }
        await syncAuthUser(
          session?.user ?? null,
          session?.access_token ?? null,
          authState.setAuthState,
          authState.clearAuth
        );
      });
    }

    return () => {
      active = false;
    };
  }, [authState.clearAuth, authState.setAuthState, authState.setLoading]);

  const refreshAuth = async () => {
    const { data } = await supabase.auth.getSession();
    // Bust the cache so next call fetches fresh context
    if (data.session?.access_token) {
      try {
        sessionStorage.removeItem(authContextCacheKey(data.session.access_token));
      } catch { /* ignore */ }
    }
    await syncAuthUser(
      data.session?.user ?? null,
      data.session?.access_token ?? null,
      authState.setAuthState,
      authState.clearAuth
    );
  };

  return {
    ...authState,
    refreshAuth
  };
}