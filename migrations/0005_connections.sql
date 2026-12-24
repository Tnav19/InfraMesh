-- A database belongs to a single deployment environment.
CREATE TABLE runtime_environment (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 name text NOT NULL CHECK(name IN ('development','testing','production'))
);
ALTER TABLE organizations ADD COLUMN slug text UNIQUE, ADD COLUMN sandbox boolean NOT NULL DEFAULT false,
 ADD UNIQUE(id,sandbox);
CREATE TABLE provider_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org_id uuid NOT NULL, provider text NOT NULL CHECK(provider IN ('AWS','Azure','GCP')),
 name text NOT NULL, mock boolean NOT NULL DEFAULT false,
 FOREIGN KEY(org_id,mock) REFERENCES organizations(id,sandbox) ON DELETE CASCADE,
 UNIQUE(org_id,provider,mock,id)
);
ALTER TABLE cloud_connections
 ADD COLUMN link_id uuid,
 ADD COLUMN mock boolean NOT NULL DEFAULT false,
 ADD COLUMN authorized_by uuid REFERENCES users ON DELETE SET NULL,
 ADD COLUMN authorized_at timestamptz,
 ADD COLUMN project_number text,
 ADD COLUMN service_account text,
 ADD COLUMN workload_provider text;
INSERT INTO provider_links(id,org_id,provider,name) SELECT id,org_id,provider,name FROM cloud_connections;
UPDATE cloud_connections SET link_id=id, status='pending', due=NULL, lease=NULL;
ALTER TABLE cloud_connections ALTER COLUMN link_id SET NOT NULL,
 ADD FOREIGN KEY(org_id,provider,mock,link_id) REFERENCES provider_links(org_id,provider,mock,id) ON DELETE CASCADE;
CREATE FUNCTION ensure_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.link_id IS NULL THEN
   INSERT INTO provider_links(org_id,provider,name,mock) VALUES(NEW.org_id,NEW.provider,NEW.name,NEW.mock) RETURNING id INTO NEW.link_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER account_link BEFORE INSERT ON cloud_connections FOR EACH ROW EXECUTE FUNCTION ensure_link();
CREATE FUNCTION remove_empty_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM provider_links WHERE id=OLD.link_id AND NOT EXISTS(SELECT FROM cloud_connections WHERE link_id=OLD.link_id);
 RETURN OLD;
END $$;
CREATE TRIGGER cleanup_link AFTER DELETE ON cloud_connections FOR EACH ROW EXECUTE FUNCTION remove_empty_link();
CREATE INDEX cloud_link_scopes ON cloud_connections(link_id);
