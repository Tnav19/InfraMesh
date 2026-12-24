-- Provision dedicated non-owner runtime login roles for PostgreSQL 17.
-- Run as a database administrator AFTER applying migrations (or pre-create NOLOGIN roles).
-- Pass strong generated passwords via psql variables; never commit real passwords.
--
-- Example:
--   psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -v api_password="$API_DB_PASSWORD" \
--     -v jobs_password="$JOBS_DB_PASSWORD" \
--     -v sync_password="$SYNC_DB_PASSWORD" \
--     -f scripts/provision-db-roles.sql

DO $$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['inframesh_api','inframesh_jobs','inframesh_sync'] LOOP
   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = r) THEN
     EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT NOBYPASSRLS', r);
   ELSIF EXISTS (SELECT FROM pg_roles WHERE rolname = r AND (rolsuper OR rolbypassrls OR rolcanlogin)) THEN
     RAISE EXCEPTION 'Unsafe existing runtime role %', r;
   END IF;
 END LOOP;
END $$;

DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'inframesh_api_login') THEN
   CREATE ROLE inframesh_api_login LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
 END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'inframesh_jobs_login') THEN
   CREATE ROLE inframesh_jobs_login LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
 END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'inframesh_sync_login') THEN
   CREATE ROLE inframesh_sync_login LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
 END IF;
END $$;

ALTER ROLE inframesh_api_login PASSWORD :'api_password';
ALTER ROLE inframesh_jobs_login PASSWORD :'jobs_password';
ALTER ROLE inframesh_sync_login PASSWORD :'sync_password';

GRANT inframesh_api TO inframesh_api_login WITH INHERIT FALSE, SET TRUE;
GRANT inframesh_jobs TO inframesh_jobs_login WITH INHERIT FALSE, SET TRUE;
GRANT inframesh_sync TO inframesh_sync_login WITH INHERIT FALSE, SET TRUE;

-- Ensure each login only has its own runtime role and cannot create objects in public.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, inframesh_api_login, inframesh_jobs_login, inframesh_sync_login;
