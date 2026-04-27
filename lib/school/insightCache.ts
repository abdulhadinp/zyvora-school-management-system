/**
 * Server-side in-memory cache for school insight datasets.
 * Keyed by schoolId, expires after TTL_MS.
 * This avoids re-fetching 9 Supabase tables on every request.
 *
 * TTL is set to 2 minutes — long enough to make repeated page visits
 * near-instant, short enough that data feels live.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { fetchSchoolInsightDatasets } from '@/lib/school/insights';

type InsightDatasets = Awaited<ReturnType<typeof fetchSchoolInsightDatasets>>;

type CacheEntry = {
  data: InsightDatasets;
  expiresAt: number;
};

const TTL_MS = 120_000; // 2 minutes — was 30 s
const cache = new Map<string, CacheEntry>();

// Inflight dedup: if two requests arrive simultaneously for the same school,
// only one Supabase fetch is made; the second awaits the same Promise.
const inflight = new Map<string, Promise<InsightDatasets>>();

export async function getCachedInsightDatasets(
  admin: SupabaseClient<Database>,
  schoolId: string
): Promise<InsightDatasets> {
  const now = Date.now();
  const entry = cache.get(schoolId);

  if (entry && entry.expiresAt > now) {
    return entry.data;
  }

  // Check for an already-running fetch for the same school
  const existing = inflight.get(schoolId);
  if (existing) {
    return existing;
  }

  const promise = fetchSchoolInsightDatasets(admin, schoolId).then((data) => {
    cache.set(schoolId, { data, expiresAt: Date.now() + TTL_MS });
    inflight.delete(schoolId);
    return data;
  }).catch((err) => {
    inflight.delete(schoolId);
    throw err;
  });

  inflight.set(schoolId, promise);
  return promise;
}

/** Call this whenever mutations happen so the next request gets fresh data */
export function invalidateInsightCache(schoolId: string) {
  cache.delete(schoolId);
  // Don't cancel inflight — it will complete and overwrite, which is fine
}
