import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatRequestTimestamp,fetchRequestEmailHistory} from '../src/tbsRequestEmailHistory.js';

test('timestamps use Puerto Rico calendar, hour, minute, second and never invent a historical send',()=>{
 assert.match(formatRequestTimestamp('2026-12-21T02:01:02Z'),/12\/20\/2026, 10:01:02 PM \(PR\)/);
 assert.equal(formatRequestTimestamp(null),'Not recorded');
 assert.equal(formatRequestTimestamp('bad'),'Not recorded');
});
test('email evidence is fetched only for selected request IDs and grouped chronologically',async()=>{
 const calls=[];const events=[{id:'3',request_id:'a',accepted_at:'2026-12-21'}, {id:'2',request_id:'b',accepted_at:'2026-12-20'}, {id:'1',request_id:'a',accepted_at:'2026-12-19'}];
 const db={from(table){
  assert.equal(table,'tbs_client_request_email_events');let selected;const q={select(fields){assert.equal(fields,'id,request_id,accepted_at');return q},in(key,ids){assert.equal(key,'request_id');selected=ids;return q},order(){return q},range(start,end){calls.push({selected,start,end});return Promise.resolve({data:events})}};
  return q;
 }};
 const history=await fetchRequestEmailHistory(db,['a','b','a']);
 assert.deepEqual(calls,[{selected:['a','b'],start:0,end:999}]);
 assert.deepEqual(history.a.map(e=>e.id),['3','1']);assert.equal(history.b[0].id,'2');
 assert.deepEqual(await fetchRequestEmailHistory(db,[]),{});
});
test('UI distinguishes creation, recorded acceptance, missing history and delivery',()=>{
 const screen=readFileSync(new URL('../src/TBSClientRequests.jsx',import.meta.url),'utf8');
 const schema=readFileSync(new URL('../supabase/migrations/20261221060124_client_request_email_acceptance_history.sql',import.meta.url),'utf8');
 assert.match(screen,/Request created:/);
 assert.match(screen,/Email sent history \(provider accepted\)/);
 assert.match(screen,/Last email accepted:/);
 assert.match(screen,/not confirmation of inbox delivery/);
 assert.match(screen,/No recorded email acceptance/);
 assert.match(schema,/enable row level security/);
 assert.match(schema,/revoke all .* from public, anon, authenticated/);
 assert.match(schema,/grant select \(id,request_id,accepted_at\) .* to authenticated/);
 assert.match(schema,/where r.id = tbs_client_request_email_events.request_id/);
});
