-- Run against the local test database only. All records roll back.
BEGIN;
DO $$
DECLARE
 org uuid; uid uuid; pid uuid; aid uuid;
 moment timestamptz := date_trunc('week',now())+interval '9 hour';
 yesterday date := (now() AT TIME ZONE 'UTC')::date-1;
BEGIN
 INSERT INTO organizations(name) VALUES('Test FinOps') RETURNING id INTO org;
 INSERT INTO users(name,email,password_hash,verified) VALUES('Tester',gen_random_uuid()||'@example.com','test',true) RETURNING id INTO uid;
 INSERT INTO memberships VALUES(org,uid,'Owner',true);
 INSERT INTO projects(org_id,name,environment) VALUES(org,'Storage','Staging') RETURNING id INTO pid;
 INSERT INTO cloud_connections(org_id,name,account,role_arn,regions,default_project,costs,costs_at)
 VALUES(org,'Example','123456789012','test',ARRAY['us-east-1'],pid,jsonb_build_array(
 jsonb_build_object('service','Compute','date',yesterday,'amount','17.10','tag',pid::text),
 jsonb_build_object('service','Storage','date',yesterday,'amount','3.05','tag',''),
 jsonb_build_object('service','Storage','date',yesterday,'amount','4','tag','missing')),now()) RETURNING id INTO aid;
 ASSERT (SELECT sum(amount) FROM allocated_costs WHERE org_id=org AND project_id=pid)=20.15;
 ASSERT (SELECT sum(amount) FROM allocated_costs WHERE org_id=org AND project_id IS NULL)=4;
 INSERT INTO budgets(org_id,project_id,cents,threshold) VALUES(org,pid,2000,80);
 PERFORM schedule_finops(moment);
 PERFORM schedule_finops(moment);
 ASSERT (SELECT count(*) FROM mail_queue WHERE org_id=org AND subject='InfraMesh weekly cloud report')=1;
 ASSERT (SELECT count(*) FROM mail_queue WHERE org_id=org AND subject='InfraMesh cloud budget alert')=
   CASE WHEN extract(day FROM yesterday+1)=1 THEN 0 ELSE 2 END;
 UPDATE memberships SET role='Viewer' WHERE org_id=org;
 ASSERT NOT EXISTS(SELECT FROM mail_queue WHERE org_id=org);
 DELETE FROM projects WHERE id=pid;
 ASSERT NOT EXISTS(SELECT FROM budgets WHERE org_id=org);
 ASSERT (SELECT default_project IS NULL FROM cloud_connections WHERE id=aid);
END $$;
ROLLBACK;
