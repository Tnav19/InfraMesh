// Run from the repository root. Local developer login only, no provider credentials.
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {writeFileSync,readFileSync,existsSync} from "node:fs";
function sql(input){
 return execFileSync("docker",["compose","exec","-T","postgres","psql","-v","ON_ERROR_STOP=1","-Atq","-U","inframesh"],{input,encoding:"utf8"}).trim();
}
if(sql("SELECT name FROM runtime_environment")!=="development")throw Error("Development database required");
const path=".env.sandbox";
if(!existsSync(path)){
 writeFileSync(path,"EMAIL=owner-"+randomUUID().slice(0,8)+"@inframesh.test\nPASSWORD="+randomUUID()+"\n",{flag:"wx",mode:0o600});
}
const [email,password]=readFileSync(path,"utf8").trim().split(/\r?\n/).map(v=>v.slice(v.indexOf("=")+1));
if(!/^owner-[a-f0-9]{8}@inframesh\.test$/.test(email))throw Error("Invalid sandbox identity");
const api=async(route,body)=>fetch("http://127.0.0.1:58080/api/v1/"+route,{method:"POST",headers:{"x-inframesh":"1","content-type":"application/json"},body:JSON.stringify(body)});
const registration=await api("auth/register",{email,password,name:"Development Owner"});
if(!registration.ok&&registration.status!==409)throw Error("Registration failed");
if(registration.ok){
 for(let i=0;i<25;i++){
  await Bun.sleep(1000);
  const root="http://127.0.0.1:8025/api/v1/";
  const message=(await(await fetch(root+"messages")).json()).messages.find(m=>m.To[0].Address===email);
  if(message){
   const text=(await(await fetch(root+"message/"+message.ID)).json()).Text;
   const token=text.match(/#verify=([a-f0-9]+)/)[1];
   if(!(await api("auth/verify",{token})).ok)throw Error("Verification failed");
   break;
  }
 }
}
if(!(await api("auth/login",{email,password})).ok)throw Error("Sandbox credentials invalid");
sql(`
DO $$
DECLARE tenant uuid; owner_id uuid; project uuid;
BEGIN
 SELECT id INTO STRICT owner_id FROM users WHERE email='${email}' AND verified;
 SELECT id INTO tenant FROM organizations WHERE slug='inframesh-dev';
 IF tenant IS NOT NULL THEN
   IF NOT EXISTS(SELECT FROM memberships m JOIN organizations o ON o.id=m.org_id WHERE o.id=tenant AND sandbox AND m.user_id=owner_id AND role='Owner') THEN RAISE EXCEPTION 'Workspace already owned'; END IF;
   RETURN;
 END IF;
 INSERT INTO organizations(name,slug,sandbox) VALUES('InfraMesh Development','inframesh-dev',true) RETURNING id INTO tenant;
 INSERT INTO memberships(org_id,user_id,role) VALUES(tenant,owner_id,'Owner');
 INSERT INTO projects(org_id,name,environment,description) VALUES
 (tenant,'Commerce API','Development','Checkout, inventory and service workloads'),
 (tenant,'Data platform','Development','Reporting and storage');
 INSERT INTO cloud_connections(org_id,provider,name,account,regions,mock,status,due,role_arn,tenant_id,client_id) VALUES
 (tenant,'AWS','aws-dev-sandbox','000000000001',ARRAY['us-east-1','us-west-2'],true,'queued',now(),'arn:aws:iam::000000000001:role/Sandbox',null,null),
 (tenant,'Azure','azure-dev-sandbox','00000000-0000-4000-8000-000000000002',ARRAY['eastus','westeurope'],true,'queued',now(),null,gen_random_uuid(),gen_random_uuid()),
 (tenant,'GCP','gcp-dev-sandbox','gcp-dev-sandbox',ARRAY['us-central1','europe-west1'],true,'queued',now(),null,null,null);
 INSERT INTO budgets(org_id,cents,threshold) VALUES(tenant,450000,80);
END $$;`);
console.log("InfraMesh Development ready. Local login saved in .env.sandbox");
