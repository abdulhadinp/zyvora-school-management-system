import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database.types';

type BrowserClientOptions = {
  persistSession?: boolean;
};

export function createClient(options: BrowserClientOptions = {}) {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    {
      auth: {
        persistSession: options.persistSession ?? true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );
}