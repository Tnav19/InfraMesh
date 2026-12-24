CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL, email text UNIQUE NOT NULL, password_hash text NOT NULL,
 verified boolean NOT NULL DEFAULT false,
 verification bytea UNIQUE, expires timestamptz
);
CREATE TABLE sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 refresh_hash bytea UNIQUE NOT NULL, expires timestamptz NOT NULL
);
CREATE TABLE organizations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL
);
CREATE TYPE member_role AS ENUM ('Owner','Admin','Cloud Engineer','Security Analyst','FinOps Analyst','Viewer');
CREATE TABLE memberships (
 org_id uuid REFERENCES organizations ON DELETE CASCADE,
 user_id uuid REFERENCES users ON DELETE CASCADE,
 role member_role NOT NULL, PRIMARY KEY(org_id,user_id)
);
CREATE UNIQUE INDEX one_owner ON memberships(org_id) WHERE role='Owner';
CREATE TABLE invitations (
 org_id uuid REFERENCES organizations ON DELETE CASCADE,
 email text NOT NULL, role member_role NOT NULL CHECK(role!='Owner'),
 token bytea UNIQUE NOT NULL, expires timestamptz NOT NULL,
 PRIMARY KEY(org_id,email)
);
CREATE TABLE projects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 name text NOT NULL, environment text NOT NULL CHECK(environment IN ('Development','Staging','Production')),
 description text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(org_id,name)
);
CREATE TABLE mail_queue (
 id bigserial PRIMARY KEY, recipient text NOT NULL, subject text NOT NULL, body text NOT NULL,
 due timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL DEFAULT 0
);
CREATE TABLE auth_limits (key text PRIMARY KEY, hits int NOT NULL, resets timestamptz NOT NULL);

