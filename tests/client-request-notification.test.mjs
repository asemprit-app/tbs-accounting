import test from 'node:test';
import assert from 'node:assert/strict';
import {clientRequestBearer,createClientRequestHandler,clientRequestEmail} from '../api/send-client-request.js';
import {PRIVATE_TBS_CLIENT_ID} from '../src/tbsPrivateClientAccess.js';
const requestId='00000000-0000-4000-8000-000000000001',clientId='00000000-0000-4000-8000-000000000002';
const env={SUPABASE_URL:'https://example.invalid',SUPABASE_SECRET_KEY:'server',VITE_SUPABASE_ANON_KEY:'public',RESEND_API_KEY:'test',RESEND_FROM:'TBS <mail@example.invalid>'};
function setup({role='staff',level='admin',valid=true,visible=true,status='OPEN',directoryEmails=['contact@example.invalid'],accountEmails=[],mailOK=true,auditOK=true}={}){
 const calls=[],sent=[],audits=[];
 const acceptedAt='2026-12-21T06:00:00.000Z';
 function query(table,scope){
  const filters={};
  const q={select(){return q},insert(row){assert.equal(table,'tbs_client_request_email_events');assert.equal(scope,'admin');assert.ok(sent.length>audits.length);audits.push(row);return q},single(){return Promise.resolve(auditOK?{data:{accepted_at:acceptedAt}}:{error:{message:'audit unavailable'}})},eq(k,v){filters[k]=v;return q},limit(){calls.push({table,scope,filters});return Promise.resolve({data:table==='customers'?directoryEmails.map(email=>({linked_client_id:clientId,email})):accountEmails.map((email,i)=>({id:String(i)}))})},maybeSingle(){
   calls.push({table,scope,filters});
   return Promise.resolve({data:table==='profiles'?{role,access_level:level}:visible?(table==='clients'?{id:clientId}:{id:requestId,client_id:clientId,status,title:'Estado bancario',details:'Favor enviar noviembre.',due_date:'2026-12-28'}):null});
  }};
  return q;
 }
 const createSupabaseClient=(_url,key,options)=>{
  if(key==='public'){
   assert.equal(options.global.headers.Authorization,'Bearer test.token.jwt');
   return {from:table=>query(table,'scoped')};
  }
  return {auth:{getUser:async token=>{assert.equal(token,'test.token.jwt');return valid?{data:{user:{id:'user1'}}}:{error:{message:'Expired'}}},admin:{getUserById:async id=>({data:{user:{email:accountEmails[Number(id)],email_confirmed_at:'2026-01-01'}}})}},from:table=>query(table,'admin')};
 };
 const fetcher=async(url,opts)=>{assert.equal(url,'https://api.resend.com/emails');sent.push(JSON.parse(opts.body));return {ok:mailOK,json:async()=>({id:'provider-message-1'})}};
 const handler=createClientRequestHandler({createSupabaseClient,fetcher,env});
 const invoke=async(authorization='Bearer test.token.jwt',body={requestId,email:'attacker@example.invalid'})=>{
  let response;
  const res={setHeader(){},status(code){return {json(body){response={code,body};return response}}}};
  await handler({method:'POST',headers:{authorization},body},res);
  return response;
 };
 return {invoke,calls,sent,audits,acceptedAt};
}
test('accepts a normal Authorization Bearer header and rejects malformed ones',()=>{
 assert.equal(clientRequestBearer('Bearer test.token.jwt'),'test.token.jwt');
 assert.equal(clientRequestBearer('bearer test.token.jwt'),'test.token.jwt');
 assert.equal(clientRequestBearer('Bearer\\stest.token.jwt'),'');
 assert.equal(clientRequestBearer(''),'');
 assert.equal(clientRequestBearer('Bearer a b'),'');
});
for(const level of ['admin','supervisor'])test('staff '+level+' can send full request to linked contact without any client account',async()=>{
 const {invoke,calls,sent,audits,acceptedAt}=setup({level});
 assert.deepEqual(await invoke(),{code:200,body:{success:true,accepted:1,attempted:1,recipient:'contact@example.invalid',auditRecorded:true,acceptedAt}});
 assert.deepEqual(audits,[{request_id:requestId,sent_by:'user1',provider_message_id:'provider-message-1'}]);
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].to,['contact@example.invalid']);
 assert.match(sent[0].text,/Estado bancario/);assert.match(sent[0].text,/Favor enviar noviembre/);assert.match(sent[0].text,/28\/12\/2026/);
 assert.match(sent[0].text,/No necesita tener acceso a TBS Engine/);
 assert.equal(sent[0].reply_to,'admin@twelvestrategies.com');
 assert.equal(calls.find(c=>c.table==='tbs_client_requests').scope,'scoped');
 const criteria=calls.find(c=>c.table==='customers').filters;
 assert.deepEqual(criteria,{client_id:PRIVATE_TBS_CLIENT_ID,linked_client_id:clientId});
 assert.equal(calls.some(c=>c.table==='profiles'&&c.filters.client_id),false);
});
test('fallback to a unique verified account regardless of its access level',async()=>{
 const {invoke,calls,sent}=setup({directoryEmails:[],accountEmails:['portal@example.invalid']});
 assert.equal((await invoke()).code,200);
 assert.deepEqual(sent[0].to,['portal@example.invalid']);
 assert.deepEqual(calls.find(c=>c.table==='profiles'&&c.filters.client_id).filters,{client_id:clientId,role:'client'});
});
test('preview resolves the registered contact without sending mail',async()=>{
 const {invoke,calls,sent,audits}=setup();
 const res=await invoke(undefined,{action:'preview',clientId});
 assert.equal(res.code,200);assert.equal(res.body.email,'contact@example.invalid');
 assert.equal(sent.length,0);assert.equal(audits.length,0);assert.equal(calls.find(c=>c.table==='clients').scope,'scoped');
});
test('invalid sessions, clients, inaccessible requests, closed or ambiguous requests cannot send email',async()=>{
 for(const [options,code] of [[{valid:false},401],[{role:'client'},403],[{visible:false},404],[{status:'COMPLETED'},409],[{directoryEmails:[],accountEmails:[]},409],[{directoryEmails:['a@example.invalid','b@example.invalid']},409],[{directoryEmails:['invalid']},409],[{directoryEmails:[],accountEmails:['a@example.invalid','b@example.invalid']},409]]){
  const {invoke,sent}=setup(options);
  assert.equal((await invoke()).code,code);
  assert.equal(sent.length,0);
 }
});
test('provider rejection does not report success',async()=>{
 const {invoke,sent,audits}=setup({mailOK:false});
 assert.equal((await invoke()).code,502);
 assert.equal(sent.length,1);
 assert.equal(audits.length,0);
});
test('request email clearly explains no due date, no portal obligation, and secure handling',()=>{
 const email=clientRequestEmail({title:'Documents'});
 assert.match(email.text,/Sin fecha específica/);
 assert.match(email.text,/No necesita tener acceso/);
 assert.match(email.text,/medio seguro/);
});

test('email displays only the short first-party link and safely escapes request text',()=>{
 const email=clientRequestEmail({title:'<img src=x onerror=alert(1)>',details:'Please send A & B\n<script>bad()</script>',id:'private-request-id',client_id:'private-client-id'});
 assert.match(email.html,/href="https:\/\/tbs-accounting\.vercel\.app\/\?requests"[^>]*>Ver solicitud en TBS<\/a>/);
 assert.match(email.html,/&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.match(email.html,/A &amp; B<br>&lt;script&gt;bad\(\)&lt;\/script&gt;/);
 assert.doesNotMatch(email.html,/<script>|private-request-id|private-client-id|access_token/);
 assert.match(email.text,/https:\/\/tbs-accounting\.vercel\.app\/\?requests/);
});

test('every accepted resend has a separate immutable evidence entry',async()=>{
 const {invoke,audits,sent}=setup();
 assert.equal((await invoke()).body.auditRecorded,true);
 assert.equal((await invoke()).body.auditRecorded,true);
 assert.equal(audits.length,2);assert.equal(sent.length,2);
});
test('audit persistence failure does not misreport an accepted email or invite duplicate delivery',async()=>{
 const {invoke,sent,audits}=setup({auditOK:false});
 const response=await invoke();
 assert.equal(response.code,200);assert.equal(response.body.success,true);
 assert.equal(response.body.auditRecorded,false);assert.equal(response.body.acceptedAt,null);
 assert.equal(sent.length,1);assert.equal(audits.length,1);
});
