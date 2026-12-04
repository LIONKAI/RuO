import { createBrowserClient } from '@supabase/ssr';

/** Cliente Supabase para componentes 'use client' (sin next/headers). */
export function supabaseBrowser() {
    return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
