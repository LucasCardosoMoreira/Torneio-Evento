import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const restrictedSecret = process.env.EVENTO_SERVER_DB_SECRET;
  const key = secret || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || (!secret && !restrictedSecret)) throw new Error("SUPABASE_SERVER_NOT_CONFIGURED");

  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: {
      "X-Client-Info": "evento-vercel-server",
      ...(restrictedSecret ? { "X-Evento-Server-Secret": restrictedSecret } : {}),
    } },
  });
  return cached;
}
