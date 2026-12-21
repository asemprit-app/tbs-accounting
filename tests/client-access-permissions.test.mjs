import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CLIENT_ACCESS_OWNER_ID,CLIENT_ACCESS_OWNER_EMAIL,CLIENT_ACCESS_LEVELS,CLIENT_ACCESS_OPTIONS,CLIENT_ACCESS_COMBINATIONS,encodeClientAccessModules,clientAccessModules,hasClientAccessModule,clientAccessTabs,clientAccessNavItems,canManageClientAccess,normalizeClientAccessLevel} from '../src/tbsClientAccess.js';

test('Client Requests is the sole default and all sixteen module combinations are exact',()=>{
 assert.deepEqual(CLIENT_ACCESS_LEVELS,['portal','admin','invoicing','loyalty']);
 assert.equal(CLIENT_ACCESS_OPTIONS.length,4);
 assert.equal(CLIENT_ACCESS_COMBINATIONS.length,16);
 assert.equal(new Set(CLIENT_ACCESS_COMBINATIONS).size,16);
 assert.deepEqual(clientAccessTabs('admin'),['payroll','services','client-requests']);
 assert.deepEqual(clientAccessTabs('invoicing'),['invoices','customers','products','client-requests']);
 assert.deepEqual(clientAccessTabs('loyalty'),['loyalty','client-requests']);
 assert.deepEqual(clientAccessTabs('portal'),['client-portal','client-requests']);
 assert.deepEqual(clientAccessTabs('requests'),['client-requests']);
 assert.deepEqual(clientAccessTabs('admin,invoicing'),['payroll','services','invoices','customers','products','client-requests']);
 assert.deepEqual(clientAccessTabs('portal,admin,invoicing,loyalty'),['client-portal','payroll','services','invoices','customers','products','loyalty','client-requests']);
 assert.equal(normalizeClientAccessLevel('supervisor'),'requests');
 assert.equal(normalizeClientAccessLevel(undefined),'requests');
 assert.equal(encodeClientAccessModules([]),'requests');
 assert.equal(encodeClientAccessModules(['loyalty','portal','admin']),'portal,admin,loyalty');
 assert.equal(encodeClientAccessModules(['admin','supervisor']),null);
 assert.equal(encodeClientAccessModules('admin'),null);
 for(const level of CLIENT_ACCESS_COMBINATIONS){
  assert.equal(encodeClientAccessModules(clientAccessModules(level)),level);
  const tabs=clientAccessNavItems(['client-portal','payroll','services','client-requests','invoices','customers','products','loyalty','transactions','reports','staff-access'].map(id=>({id})),level).map(x=>x.id);
  assert.deepEqual(new Set(tabs),new Set(clientAccessTabs(level)));
  assert.equal(tabs.includes('client-portal'),hasClientAccessModule(level,'portal'));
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
 assert.ok(api.includes("!CLIENT_ACCESS_COMBINATIONS.includes(accessLevel)"));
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

test('composable modules are enforced in database and both loaders are independently gated',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261221054243_composable_client_access_requests_default.sql',import.meta.url),'utf8');
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const api=readFileSync(new URL('../api/create-client-user.js',import.meta.url),'utf8');
 assert.match(sql,/alter column access_level set default 'requests'/);
 assert.match(sql,/set access_level='portal,'\|\|access_level/);
 assert.match(sql,/p_module='requests'/);
 assert.match(sql,/p_module=any\(string_to_array\(p.access_level,','\)\)/);
 assert.match(sql,/module_allowed\(client_id,'requests'\)/);
 assert.match(sql,/module_allowed\(p_client_id,'portal'\)/);
 assert.match(app,/type="checkbox" checked=\{accessModules.includes\(o.value\)\}/);
 assert.match(app,/setAccessModules\(clientAccessModules\(u\?\.accessLevel\)\)/);
 assert.match(app,/invoicingRows\(\(\)=>fetchAllRows\('invoices'/);
 assert.match(app,/payrollRows\(\(\)=>supabase.from\('employees'/);
 assert.match(app,/defaultClientTab=canPortal\?'client-portal':'client-requests'/);
 assert.match(api,/encodeClientAccessModules\(body.accessModules\)/);
 assert.match(app,/label: isStaff \? 'Client Portal' : 'Mi negocio'/);
});
