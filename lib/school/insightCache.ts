/**
 * Server-side in-memory cache for school insight datasets.
 * Keyed by schoolId, expires after TTL_MS (30 seconds).
 * This avoids re-fetching 9 Supabase tables on every AI chat message.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { fetchSchoolInsightDatasets } from '@/lib/school/insights';

type InsightDatasets = Awaited<ReturnType<typeof fetchSchoolInsightDatasets>>;

type CacheEntry = {
  data: InsightDatasets;
  expiresAt: number;
};

const TTL_MS = 30_000; // 30 seconds
const cache = new Map<string, CacheEntry>();

export async function getCachedInsightDatasets(
  admin: SupabaseClient<Database>,
  schoolId: string
): Promise<InsightDatasets> {
  const now = Date.now();
  const entry = cache.get(schoolId);

  if (entry && entry.expiresAt > now) {
    return entry.data;
  }

  const data = await fetchSchoolInsightDatasets(admin, schoolId);
  cache.set(schoolId, { data, expiresAt: now + TTL_MS });
  return data;
}

/** Call this whenever mutations happen so next request gets fresh data */
export function invalidateInsightCache(schoolId: string) {
  cache.delete(schoolId);
}
