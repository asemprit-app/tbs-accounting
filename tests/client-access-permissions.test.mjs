import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CLIENT_ACCESS_OWNER_ID,CLIENT_ACCESS_OWNER_EMAIL,CLIENT_ACCESS_LEVELS,CLIENT_ACCESS_OPTIONS,clientAccessTabs,clientAccessNavItems,canManageClientAccess,normalizeClientAccessLevel} from '../src/tbsClientAccess.js';

test('four client access levels are distinct and unknown levels fail closed',()=>{
 assert.deepEqual(CLIENT_ACCESS_LEVELS,['admin','invoicing','loyalty','portal']);
 assert.equal(CLIENT_ACCESS_OPTIONS.length,4);
 assert.deepEqual(clientAccessTabs('admin'),['client-portal','payroll','services','client-requests']);
 assert.deepEqual(clientAccessTabs('invoicing'),['client-portal','invoices','customers','products','client-requests']);
 assert.deepEqual(clientAccessTabs('loyalty'),['client-portal','loyalty','client-requests']);
 assert.deepEqual(clientAccessTabs('portal'),['client-portal','client-requests']);
 assert.equal(normalizeClientAccessLevel('supervisor'),'portal');
 for(const level of CLIENT_ACCESS_LEVELS){
  const tabs=clientAccessNavItems(['client-portal','payroll','services','client-requests','invoices','customers','products','loyalty','transactions','reports','staff-access'].map(id=>({id})),level).map(x=>x.id);
  assert.deepEqual(new Set(tabs),new Set(clientAccessTabs(level)));
 }
});
test('only the verified owner staff supervisor can manage client access',()=>{
 const owner={id:CLIENT_ACCESS_OWNER_ID,email:CLIENT_ACCESS_OWNER_EMAIL};
 assert.equal(canManageClientAccess(owner,{role:'staff',access_level:'supervisor'}),true);
 assert.equal(canManageClientAccess({...owner,id:'different'},{role:'staff',access_level:'supervisor'}),false);
 assert.equal(canManageClientAccess({...owner,email:'other@example.com'},{role:'staff',access_level:'supervisor'}),false);
 assert.equal(canManageClientAccess(owner,{role:'staff',access_level:'admin'}),false);
 assert.equal(canManageClientAccess(owner,{role:'client',access_level:'supervisor'}),false);
});
test('server checks owner identity before listing or changing client accounts, and preserves password when omitted',()=>{
 const api=readFileSync(new URL('../api/create-client-user.js',import.meta.url),'utf8');
 assert.ok(api.indexOf('canManageClientAccess(callerData.user,callerProfile)')<api.indexOf("body.action==='list'"));
 assert.ok(api.includes("!CLIENT_ACCESS_LEVELS.includes(accessLevel)"));
 assert.ok(api.includes('profile?.client_id&&profile.client_id!==clientId'));
 assert.ok(api.includes('!newlyCreated&&password'));
 assert.ok(api.includes('linked?.access_level!==accessLevel'));
 assert.ok(api.includes("canSeeTbsClient(clientId,'client-external-account')"));
});
test('module boundaries are enforced by restrictive RLS, not only navigation',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261221045128_client_access_module_permissions.sql',import.meta.url),'utf8');
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(sql,/tbs_owner_only_profile_insert/);
 assert.match(sql,/tbs_owner_only_profile_update/);
 assert.match(sql,/tbs_owner_profile_write_guard/);
 assert.match(sql,/tbs_client_module_guard.*as restrictive for all to authenticated/);
 assert.match(sql,/public\.has_client_access\(p_client\)/);
 assert.match(sql,/tbs_client_invoice_write_guard/);
 assert.match(sql,/Only TBS can register payments/);
 assert.match(sql,/tbs_access\.approved_snapshot/);
 assert.match(sql,/tbs_access\.module_allowed\(p_client,'loyalty'\)/);
 assert.match(app,/canGrantClientAccess && showClientAccess/);
 assert.match(app,/clientAccessNavItems\(allItems,clientAccessLevel\)/);
 assert.match(app,/canInvoicing && tab === 'invoices'/);
 assert.match(app,/canLoyalty && tab === 'loyalty'/);
});

test('default Client Requests scope is limited to the existing own-client portal access',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261221052547_client_requests_default_access.sql',import.meta.url),'utf8');
 assert.match(sql,/alter policy tbs_client_module_guard on public\.tbs_client_requests/);
 assert.match(sql,/using \(tbs_access\.module_allowed\(client_id,'portal'\)\)/);
 assert.match(sql,/with check \(tbs_access\.module_allowed\(client_id,'portal'\)\)/);
 assert.doesNotMatch(sql,/alter table public\.profiles/);
});
