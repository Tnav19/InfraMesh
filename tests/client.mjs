import assert from "node:assert/strict";
const base="http://127.0.0.1:58081/api/v1/", mail="http://127.0.0.1:58025/api/v1/";
export function client(){
 const email=crypto.randomUUID()+"@example.com", password=crypto.randomUUID();
 let cookie="";
 async function call(path,method="GET",body,status=200,override,headers={}){
 const res=await fetch(base+path,{method,headers:{"content-type":"application/json","x-inframesh":"1",cookie:override??cookie,...headers},body:JSON.stringify(body)});
 const text=await res.text();
 assert.equal(res.status,status,method+" "+path);
 const values=res.headers.getSetCookie();
 if(values.length) cookie=values.map(c=>c.split(";")[0]).join("; ");
 return status===422?text:JSON.parse(text);
 }
 async function link(kind){
 for(let i=0;i<30;i++){
 const list=await (await fetch(mail+"messages")).json();
 for(const msg of list.messages.filter(m=>m.To[0].Address===email)){
 const data=await (await fetch(mail+"message/"+msg.ID)).json();
 const found=data.Text.match(new RegExp("#"+kind+"=([a-f0-9]+)"));
 if(found)return {token:found[1]};
 }
 await Bun.sleep(1000);
 }throw Error("Email missing "+kind)
 }
 async function start(){
 const body={email,password,name:"Phase One Test"};
 await call("auth/register","POST",body);
 await call("auth/login","POST",body,403);
 const token=await link("verify");
 await call("auth/verify","POST",token);
 await call("auth/verify","POST",token,400);
 await call("auth/login","POST",body);
 const old=cookie;
 await call("auth/refresh","POST");
 await call("auth/refresh","POST",undefined,401,old);
 return call("users/me");
 }
 return {call,email,password,start,link,cookies:()=>cookie}
}
