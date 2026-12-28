-- Called on a schedule by .github/workflows/keep-alive.yml, because Supabase pauses free
-- projects with little database activity. Returns only the time and reads no tables, so it is
-- the one function the public key may call (granted in zz-lockdown.sql).
CREATE OR REPLACE FUNCTION keep_alive()
RETURNS TIMESTAMPTZ
LANGUAGE sql
VOLATILE
AS $$ SELECT clock_timestamp() $$;
