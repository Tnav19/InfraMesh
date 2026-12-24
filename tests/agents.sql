BEGIN;
DO $$
DECLARE org uuid; actor uuid; reviewer_id uuid; scope uuid; req uuid; plan jsonb;
BEGIN
 INSERT INTO organizations(name,sandbox) VALUES('Agent fixture',true) RETURNING id INTO org;
 INSERT INTO users(name,email,password_hash,verified) VALUES('Requester',gen_random_uuid()||'@example.com','!',true) RETURNING id INTO actor;
 INSERT INTO users(name,email,password_hash,verified) VALUES('Reviewer',gen_random_uuid()||'@example.com','!',true) RETURNING id INTO reviewer_id;
 INSERT INTO memberships(org_id,user_id,role) VALUES(org,actor,'Cloud Engineer'),(org,reviewer_id,'Owner');
 INSERT INTO cloud_connections(org_id,name,provider,account,regions,mock,inventory)
 VALUES(org,'Mock','GCP','mock-tenant','{}',true,'[{"service":"Instance","category":"Compute","id":"machine","name":"demo","region":"us-east1","state":"RUNNING"}]') RETURNING id INTO scope;
 plan:=jsonb_build_object('connection_id',scope,'resource_id','machine','region','us-east1');
 plan:=plan||jsonb_build_object('before',request_baseline(org,'stop',plan));
 INSERT INTO change_requests(org_id,requester,reviewer,action,proposal,reason,status)
 VALUES(org,actor,reviewer_id,'stop',plan,'test','approved') RETURNING id INTO req;
 SET LOCAL ROLE inframesh_jobs;
 ASSERT execute_agent_change();
 RESET ROLE;
 ASSERT (SELECT status='applied' FROM change_requests WHERE id=req);
 ASSERT (SELECT resource->>'state'='stopped' FROM cloud_inventory WHERE connection_id=scope);
 ASSERT (SELECT resource->>'state'='RUNNING' FROM discovered_inventory WHERE connection_id=scope);
 INSERT INTO change_requests(org_id,requester,reviewer,action,proposal,reason,status)
 VALUES(org,actor,reviewer_id,'stop',plan,'stale','approved') RETURNING id INTO req;
 ASSERT execute_agent_change();
 ASSERT (SELECT status='failed' FROM change_requests WHERE id=req);
 plan:=plan||jsonb_build_object('before',request_baseline(org,'start',plan));
 INSERT INTO change_requests(org_id,requester,reviewer,action,proposal,reason,status)
 VALUES(org,actor,reviewer_id,'start',plan,'revoked','approved') RETURNING id INTO req;
 UPDATE memberships SET role='Viewer' WHERE user_id=actor;
 ASSERT execute_agent_change();
 ASSERT (SELECT status='failed' FROM change_requests WHERE id=req);
 ASSERT (SELECT resource->>'state'='stopped' FROM cloud_inventory WHERE connection_id=scope);
 INSERT INTO change_requests(org_id,requester,action,proposal,reason,expires_at)
 VALUES(org,actor,'start',plan,'expired',now()-interval '1 minute') RETURNING id INTO req;
 ASSERT execute_agent_change();
 ASSERT (SELECT status='expired' FROM change_requests WHERE id=req);
 ASSERT NOT execute_agent_change();
END $$;
ROLLBACK;
