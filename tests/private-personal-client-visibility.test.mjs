import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  PRIVATE_TBS_CLIENT_ID,
  PRIVATE_PERSONAL_CLIENT_ID,
  PRIVATE_TBS_OWNER_USER_ID,
  PRIVATE_WORKSPACE_IDS,
  canSeeTbsClient,
  visibleClientsForUser,
} from '../src/tbsPrivateClientAccess.js';

const owner=PRIVATE_TBS_OWNER_USER_ID;
const otherStaff='62b36814-96fb-4c05-a118-9dad3f351f4e';
const clients=[
  {id:'00000000-0000-4000-8000-000000000101',name:'Client A'},
  {id:PRIVATE_TBS_CLIENT_ID,name:'Twelve Business Strategies'},
  {id:'00000000-0000-4000-8000-000000000102',name:'Client B'},
  {id:PRIVATE_PERSONAL_CLIENT_ID,name:'Personal'},
];

test('Personal and Twelve Business Strategies are both protected private client IDs',()=>{
 assert.deepEqual(PRIVATE_WORKSPACE_IDS,[PRIVATE_TBS_CLIENT_ID,PRIVATE_PERSONAL_CLIENT_ID]);
 assert.equal(canSeeTbsClient(PRIVATE_PERSONAL_CLIENT_ID,owner),true);
 assert.equal(canSeeTbsClient(PRIVATE_TBS_CLIENT_ID,owner),true);
 for(const blocked of [otherStaff,null,undefined,'']){
   assert.equal(canSeeTbsClient(PRIVATE_PERSONAL_CLIENT_ID,blocked),false);
   assert.equal(canSeeTbsClient(PRIVATE_TBS_CLIENT_ID,blocked),false);
 }
});

test('a staff user sees all and only other clients, never Personal, even with cached client lists',()=>{
 const visible=visibleClientsForUser(clients,otherStaff);
 assert.deepEqual(visible,clients.filter(c=>c.name==='Client A'||c.name==='Client B'));
 assert.deepEqual(visibleClientsForUser(clients,owner),clients);
 assert.equal(visibleClientsForUser(clients,null).some(c=>c.id===PRIVATE_PERSONAL_CLIENT_ID),false);
});

test('private-client restriction does not affect ordinary clients',()=>{
 const regular=clients.filter(c=>!PRIVATE_WORKSPACE_IDS.includes(c.id));
 assert.deepEqual(visibleClientsForUser(regular,undefined),regular);
 assert.deepEqual(visibleClientsForUser(null,undefined),[]);
});

test('client selector filters by authenticated user and excludes hidden last-selected client',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/visibleClientsForUser\(cl, session\.user\.id\)/);
 assert.match(app,/savedId && permittedClients\.find\(c => c\.id === savedId\)/);
 assert.match(app,/canSeeTbsClient\(data\.client_id, session\.user\.id\)/);
});
