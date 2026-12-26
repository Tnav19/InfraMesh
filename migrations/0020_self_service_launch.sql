-- Self-service GDPR export, audit-preserving account deletion, and SSO identity unlinking.

GRANT DELETE ON oidc_identities TO inframesh_api;

CREATE FUNCTION owns_any_workspace(person uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
 SELECT EXISTS(SELECT FROM memberships WHERE user_id = person AND role = 'Owner')
$$;

CREATE FUNCTION export_user_data(person uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
 SELECT jsonb_build_object(
   'exported_at', now(),
   'user', (
     SELECT jsonb_build_object(
       'id', id,
       'name', name,
       'email', email,
       'verified', verified,
       'mfa_enabled', mfa_secret IS NOT NULL
     )
     FROM users WHERE id = person
   ),
   'organizations', coalesce((SELECT jsonb_agg(o) FROM my_organizations(person) o), '[]'::jsonb),
   'oidc_identities', coalesce((
     SELECT jsonb_agg(jsonb_build_object('issuer', issuer, 'subject', subject))
     FROM oidc_identities WHERE user_id = person
   ), '[]'::jsonb),
   'sessions', coalesce((
     SELECT jsonb_agg(jsonb_build_object('id', id, 'device', device, 'method', method, 'created_at', created_at, 'last_used', last_used, 'expires', expires) ORDER BY last_used DESC)
     FROM sessions WHERE user_id = person
   ), '[]'::jsonb),
   'account_activity', coalesce((
     SELECT jsonb_agg(e) FROM (
       SELECT event, created_at FROM account_activity WHERE user_id = person ORDER BY id DESC LIMIT 500
     ) e
   ), '[]'::jsonb)
 )
$$;

-- Preserves immutable audit foreign keys while removing personal identity and all credentials.
CREATE FUNCTION anonymize_user_account(person uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
 IF owns_any_workspace(person) THEN
   RETURN false;
 END IF;
 DELETE FROM sessions WHERE user_id = person;
 DELETE FROM recovery_codes WHERE user_id = person;
 DELETE FROM login_challenges WHERE user_id = person;
 DELETE FROM account_activity WHERE user_id = person;
 DELETE FROM oidc_identities WHERE user_id = person;
 DELETE FROM memberships WHERE user_id = person;
 UPDATE users
 SET name = 'Deleted user',
     email = 'deleted-' || person::text || '@deleted.invalid',
     password_hash = 'disabled',
     verified = false,
     verification = NULL,
     expires = NULL,
     reset_digest = NULL,
     reset_until = NULL,
     mfa_secret = NULL,
     pending_secret = NULL,
     pending_until = NULL,
     last_step = -1
 WHERE id = person;
 RETURN FOUND;
END $$;

REVOKE EXECUTE ON FUNCTION owns_any_workspace(uuid), export_user_data(uuid), anonymize_user_account(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION owns_any_workspace(uuid), export_user_data(uuid), anonymize_user_account(uuid) TO inframesh_api;
