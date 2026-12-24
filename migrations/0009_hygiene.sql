-- Mail dead-letter columns and periodic cleanup for expired auth rows.
ALTER TABLE mail_queue
 ADD COLUMN failed_at timestamptz,
 ADD COLUMN last_error text;

CREATE INDEX mail_pending ON mail_queue(due,id) WHERE failed_at IS NULL;

-- Bound cleanup strictly to expired global auth/session rows via inframesh_jobs.
CREATE FUNCTION cleanup_expired_auth() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
 removed integer := 0;
 n integer;
BEGIN
 DELETE FROM oidc_flows WHERE expires <= now();
 GET DIAGNOSTICS n = ROW_COUNT; removed := removed + n;
 DELETE FROM login_challenges WHERE expires <= now();
 GET DIAGNOSTICS n = ROW_COUNT; removed := removed + n;
 DELETE FROM auth_limits WHERE resets <= now();
 GET DIAGNOSTICS n = ROW_COUNT; removed := removed + n;
 DELETE FROM sessions WHERE expires <= now();
 GET DIAGNOSTICS n = ROW_COUNT; removed := removed + n;
 RETURN removed;
END $$;

REVOKE EXECUTE ON FUNCTION cleanup_expired_auth() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cleanup_expired_auth() TO inframesh_jobs;
