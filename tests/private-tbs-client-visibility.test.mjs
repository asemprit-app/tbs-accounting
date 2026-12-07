import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRIVATE_TBS_CLIENT_ID,
  PRIVATE_TBS_OWNER_USER_ID,
  canSeeTbsClient,
  visibleClientsForUser,
} from '../src/tbsPrivateClientAccess.js';

const privateClient={id:PRIVATE_TBS_CLIENT_ID,name:'Twelve Business Strategies'};
const regularClients=[
  {id:'2ec67ea7-4b7a-4e80-853b-61a8ca6eb927',name:'Farmacia Del Pozo'},
  {id:'5b2ace7f-d994-467e-bee1-3276675bdc53',name:'Paradisus Memory Care'},
];
const allClients=[regularClients[0],privateClient,regularClients[1]];

test('only the authorized auth user id sees private TBS workspace in client navigation',()=>{
  assert.equal(canSeeTbsClient(PRIVATE_TBS_CLIENT_ID, PRIVATE_TBS_OWNER_USER_ID),true);
  assert.equal(canSeeTbsClient(PRIVATE_TBS_CLIENT_ID,'62b36814-96fb-4c05-a118-9dad3f351f4e'),false);
  assert.equal(canSeeTbsClient(PRIVATE_TBS_CLIENT_ID,null),false);
  assert.deepEqual(visibleClientsForUser(allClients,'62b36814-96fb-4c05-a118-9dad3f351f4e'),regularClients);
  assert.deepEqual(visibleClientsForUser(allClients,PRIVATE_TBS_OWNER_USER_ID),allClients);
});

test('private TBS restriction does not hide or alter any other client',()=>{
  assert.deepEqual(visibleClientsForUser(regularClients,undefined),regularClients);
  assert.equal(canSeeTbsClient(regularClients[0].id,null),true);
  assert.deepEqual(visibleClientsForUser(null,PRIVATE_TBS_OWNER_USER_ID),[]);
});

test('App scopes the client selector, rejects unauthorized saved client and portal access',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  assert.match(app,/visibleClientsForUser\(cl, session\.user\.id\)/);
  assert.match(app,/savedId && permittedClients\.find\(c => c\.id === savedId\)/);
  assert.match(app,/setClients\(permittedClients\)/);
  assert.match(app,/canSeeTbsClient\(data\.client_id, session\.user\.id\)/);
});
