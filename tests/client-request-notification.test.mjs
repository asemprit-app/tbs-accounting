import test from 'node:test';
import assert from 'node:assert/strict';
import {clientRequestBearer,createClientRequestHandler} from '../api/send-client-request.js';

const requestId='00000000-0000-4000-8000-000000000001';
const env={SUPABASE_URL:'https://example.invalid',SUPABASE_SECRET_KEY:'server',VITE_SUPABASE_ANON_KEY:'public',RESEND_API_KEY:'test',RESEND_FROM:'TBS <mail@example.invalid>'};
function setup({role='staff',level='admin',valid=true,visible=true,status='OPEN',recipient=true,mailOK=true}={}){
 const calls=[],sent=[];
 function query(table,scope){
  const filters={};
  const q={select(){return q},eq(k,v){filters[k]=v;return q},limit(){calls.push({table,scope,filters});return Promise.resolve({data:recipient?[{id:'client-user'}]:[]})},maybeSingle(){
   calls.push({table,scope,filters});
   return Promise.resolve({data:table==='profiles'?{role,access_level:level}:visible?{id:requestId,client_id:'client-1',status}:null});
  }};
  return q;
 }
 const createSupabaseClient=(_url,key,options)=>{
  if(key==='public'){
   assert.equal(options.global.headers.Authorization,'Bearer test.token.jwt');
   return {from:table=>query(table,'scoped')};
  }
  return {auth:{getUser:async token=>{assert.equal(token,'test.token.jwt');return valid?{data:{user:{id:'user1'}}}:{error:{message:'Expired'}}},admin:{getUserById:async()=>({data:{user:{email:'client@example.invalid',email_confirmed_at:'2026-01-01'}}})}},from:table=>query(table,'admin')};
 };
 const fetcher=async(url,opts)=>{assert.equal(url,'https://api.resend.com/emails');sent.push(JSON.parse(opts.body));return {ok:mailOK}};
 const handler=createClientRequestHandler({createSupabaseClient,fetcher,env});
 const invoke=async(authorization='Bearer test.token.jwt')=>{
  let response;
  const res={setHeader(){},status(code){return {json(body){response={code,body};return response}}}};
  await handler({method:'POST',headers:{authorization},body:{requestId,email:'attacker@example.invalid'}},res);
  return response;
 };
 return {invoke,calls,sent};
}
test('accepts a normal Authorization Bearer header and rejects malformed ones',()=>{
 assert.equal(clientRequestBearer('Bearer test.token.jwt'),'test.token.jwt');
 assert.equal(clientRequestBearer('bearer test.token.jwt'),'test.token.jwt');
 assert.equal(clientRequestBearer('Bearer\\stest.token.jwt'),'');
 assert.equal(clientRequestBearer(''),'');
 assert.equal(clientRequestBearer('Bearer a b'),'');
});
for(const level of ['admin','supervisor'])test('accepts authenticated staff '+level+' and notifies only server-verified recipients',async()=>{
 const {invoke,calls,sent}=setup({level});
 assert.deepEqual(await invoke(),{code:200,body:{success:true,accepted:1,attempted:1}});
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].to,['client@example.invalid']);
 assert.ok(sent[0].text.includes('\n\n'));
 assert.equal(calls.find(c=>c.table==='tbs_client_requests').scope,'scoped');
 const criteria=calls.find(c=>c.table==='profiles'&&c.filters.client_id).filters;
 assert.deepEqual(criteria,{client_id:'client-1',role:'client',access_level:'admin'});
});
test('invalid sessions, clients, inaccessible requests and closed requests cannot send email',async()=>{
 for(const [options,code] of [[{valid:false},401],[{role:'client'},403],[{visible:false},404],[{status:'COMPLETED'},409],[{recipient:false},409]]){
  const {invoke,sent}=setup(options);
  assert.equal((await invoke()).code,code);
  assert.equal(sent.length,0);
 }
});
test('provider rejection does not report success',async()=>{
 const {invoke,sent}=setup({mailOK:false});
 assert.equal((await invoke()).code,502);
 assert.equal(sent.length,1);
});
