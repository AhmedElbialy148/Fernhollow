-- Time-ordered UUID (version 7). Random bits come from gen_random_uuid(), which is built
-- into Postgres 13+, so no extension is needed.
CREATE OR REPLACE FUNCTION uuid7()
RETURNS uuid
AS $$
DECLARE
  uuid_bytes bytea;
BEGIN
  -- 48-bit millisecond timestamp, then 10 random bytes.
  uuid_bytes :=
    decode(lpad(to_hex((EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint), 12, '0'), 'hex')
    || substring(uuid_send(gen_random_uuid()) FROM 7);

  uuid_bytes := set_byte(uuid_bytes, 6, (get_byte(uuid_bytes, 6) & 15) | 112);  -- version 7
  uuid_bytes := set_byte(uuid_bytes, 8, (get_byte(uuid_bytes, 8) & 63) | 128);  -- variant 1

  RETURN encode(uuid_bytes, 'hex')::uuid;
END;
$$ LANGUAGE plpgsql VOLATILE;
