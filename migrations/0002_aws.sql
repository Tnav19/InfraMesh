CREATE TABLE aws_connections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 name text NOT NULL,
 account text NOT NULL CHECK(account ~ '^[0-9]{12}$'),
 role_arn text NOT NULL,
 external_id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 regions text[] NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','queued','syncing','ready','partial','failed')),
 due timestamptz,
 lease uuid,
 attempted timestamptz,
 authenticated timestamptz,
 inventory_at timestamptz,
 costs_at timestamptz,
 errors jsonb NOT NULL DEFAULT '{}',
 inventory jsonb NOT NULL DEFAULT '[]',
 costs jsonb NOT NULL DEFAULT '[]',
 UNIQUE(org_id,account)
);
CREATE INDEX aws_schedule ON aws_connections(due) WHERE due IS NOT NULL;
