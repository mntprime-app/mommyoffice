// Test-only mock of '@/lib/supabase/client' (no network, no session).
export function createClient() {
  return { auth: { getSession: async () => ({ data: { session: null } }) } };
}
