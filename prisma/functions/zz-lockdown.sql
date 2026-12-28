-- Deny by default. Applied last, after every table and function exists.
--
-- The browser only ever uses Supabase for auth; all data goes through the API routes, which
-- use the service role and enforce tenancy in shared/api/guards. So the public API roles need
-- no table access and only one function, keep_alive(), which returns the time. RLS is enabled
-- with no policies as a second layer: even if a grant is added by mistake, those roles still
-- read zero rows.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
-- Functions are executable by PUBLIC by default, which would expose every RPC.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.keep_alive() TO anon;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
