'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/types/database.types';

const supabase = createClient();
type NotificationRow = Database['public']['Tables']['notifications']['Row'];

const POLL_INTERVAL_MS = 180_000; // 3 minutes

export function useNotifications(schoolId: string | null | undefined) {
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchNotifications = useCallback(async () => {
    if (!schoolId) {
      setRows([]);
      setUnreadCount(0);
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';

      if (!accessToken) return;

      const response = await fetch('/api/school/notifications?limit=30', {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store'
      });

      if (!response.ok) return;

      const payload = (await response.json()) as {
        rows: NotificationRow[];
        unreadCount: number;
      };

      setRows(payload.rows ?? []);
      setUnreadCount(payload.unreadCount ?? 0);
    } catch {
      // silent — notification errors should not disrupt the app
    }
  }, [schoolId]);

  useEffect(() => {
    setLoading(true);
    void fetchNotifications().finally(() => setLoading(false));

    timerRef.current = setInterval(() => {
      void fetchNotifications();
    }, POLL_INTERVAL_MS);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [fetchNotifications]);

  const markRead = useCallback(
    async (ids?: string[]) => {
      if (!schoolId) return;

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token ?? '';

        await fetch('/api/school/notifications', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
          },
          body: JSON.stringify(ids ? { ids } : { markAllRead: true })
        });

        // Optimistic update
        setRows((current) =>
          current.map((n) =>
            !ids || ids.includes(n.id) ? { ...n, is_read: true } : n
          )
        );
        if (!ids || ids.length === 0) {
          setUnreadCount(0);
        } else {
          setUnreadCount((count) => Math.max(0, count - ids.length));
        }
      } catch {
        // silent
      }
    },
    [schoolId]
  );

  const deleteNotification = useCallback(
    async (id: string) => {
      if (!schoolId) return;

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token ?? '';

        await fetch(`/api/school/notifications?id=${id}`, {
          method: 'DELETE',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined
        });

        setRows((current) => current.filter((n) => n.id !== id));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // silent
      }
    },
    [schoolId]
  );

  return {
    rows,
    unreadCount,
    loading,
    refresh: fetchNotifications,
    markRead,
    deleteNotification
  };
}
