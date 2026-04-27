type JsonValue = Record<string, unknown> | Array<unknown> | string | number | boolean | null;

type CacheEntry = {
  expiresAt: number;
  data: JsonValue;
};

// Increased from 20 s to 90 s — data is school-specific and mutated
// explicitly via clearCachedGetResponses() after every write.
const DEFAULT_TTL_MS = 90_000;

const responseCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<JsonValue>>();

function buildCacheKey(url: string, options?: RequestInit) {
  const method = (options?.method ?? 'GET').toUpperCase();
  const headers = options?.headers;

  let auth = '';

  if (headers instanceof Headers) {
    auth = headers.get('Authorization') ?? '';
  } else if (Array.isArray(headers)) {
    const match = headers.find(([key]) => key.toLowerCase() === 'authorization');
    auth = match?.[1] ?? '';
  } else if (headers) {
    auth = (headers as Record<string, string>)['Authorization'] ?? (headers as Record<string, string>)['authorization'] ?? '';
  }

  // Only keep a small auth fingerprint in memory cache key.
  const authFingerprint = auth ? auth.slice(-24) : 'anon';
  return `${method}:${url}:${authFingerprint}`;
}

export async function fetchJsonWithCache<T extends JsonValue>(
  url: string,
  options?: RequestInit,
  ttlMs = DEFAULT_TTL_MS
): Promise<T> {
  const method = (options?.method ?? 'GET').toUpperCase();

  if (method !== 'GET') {
    const response = await fetch(url, options);
    const data = (await response.json()) as T;

    if (!response.ok) {
      throw new Error((data as { error?: string }).error ?? `Request failed with ${response.status}`);
    }

    return data;
  }

  const key = buildCacheKey(url, options);
  const now = Date.now();
  const cached = responseCache.get(key);

  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  // Deduplicate inflight requests — if two components request the same
  // URL simultaneously only one fetch is issued.
  const activeRequest = inflightRequests.get(key);
  if (activeRequest) {
    return (await activeRequest) as T;
  }

  const requestPromise = (async () => {
    const response = await fetch(url, options);
    const data = (await response.json()) as T;

    if (!response.ok) {
      throw new Error((data as { error?: string }).error ?? `Request failed with ${response.status}`);
    }

    responseCache.set(key, {
      expiresAt: Date.now() + ttlMs,
      data
    });

    return data as JsonValue;
  })();

  inflightRequests.set(key, requestPromise);

  try {
    return (await requestPromise) as T;
  } finally {
    inflightRequests.delete(key);
  }
}

export function clearCachedGetResponses() {
  responseCache.clear();
  inflightRequests.clear();
}
