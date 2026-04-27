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

    const response = await fetch('/api/auth/context', {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store'
    });

    if (!response.ok) {
      setAuthState({ user, school: null, role: null });
      return;
    }

    const payload = (await response.json()) as {
      role: Database['public']['Enums']['user_role'] | null;
      school: SchoolRow | null;
    };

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