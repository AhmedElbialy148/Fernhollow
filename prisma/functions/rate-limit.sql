-- Fixed-window rate limiter. Postgres-backed so it works across serverless instances
-- without adding another service. Returns true while the caller is within the limit.
CREATE OR REPLACE FUNCTION check_rate_limit(p_key TEXT, p_max INT, p_window_seconds INT)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_hits INT;
  v_window INTERVAL := make_interval(secs => p_window_seconds);
BEGIN
  INSERT INTO rate_limits AS r (key, window_start, hits)
  VALUES (p_key, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    hits         = CASE WHEN r.window_start <= now() - v_window THEN 1 ELSE r.hits + 1 END,
    window_start = CASE WHEN r.window_start <= now() - v_window THEN now() ELSE r.window_start END
  RETURNING hits INTO v_hits;

  -- Opportunistic cleanup so abandoned keys do not accumulate.
  IF random() < 0.01 THEN
    DELETE FROM rate_limits WHERE window_start < now() - INTERVAL '1 day';
  END IF;

  RETURN v_hits <= p_max;
END;
$$;
