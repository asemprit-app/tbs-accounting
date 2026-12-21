import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CFO_ONLY_WORKSPACE_TABS,STAFF_NAV_GROUPS,CLIENT_NAV_GROUPS,canOpenStaffWorkspaceTab,staffAccessNavItems,groupWorkspaceNav} from '../src/tbsWorkspaceNavigation.js';
import {clientAccessNavItems,CLIENT_ACCESS_COMBINATIONS,hasClientAccessModule} from '../src/tbsClientAccess.js';

const ids=STAFF_NAV_GROUPS.flatMap(g=>g.ids);
const items=[...ids].reverse().map(id=>({id,label:id}));
test('all internal screens belong to exactly one workflow group',()=>{
 assert.equal(ids.length,22);assert.equal(new Set(ids).size,ids.length);
 assert.deepEqual(groupWorkspaceNav(items,{isStaff:true}).flatMap(g=>g.items.map(i=>i.id)),ids);
 assert.deepEqual(STAFF_NAV_GROUPS.map(g=>g.label),['Overview','Client operations','Accounting','Monthly close & reporting','CFO administration']);
});
test('ordinary staff and other supervisors cannot open the three CFO-only screens',()=>{
 for(const id of CFO_ONLY_WORKSPACE_TABS){
  assert.equal(canOpenStaffWorkspaceTab(id,{isCfo:false,isSupervisor:false}),false);
  assert.equal(canOpenStaffWorkspaceTab(id,{isCfo:false,isSupervisor:true}),false);
  assert.equal(canOpenStaffWorkspaceTab(id,{isCfo:true,isSupervisor:true}),true);
 }
 assert.equal(canOpenStaffWorkspaceTab('not-a-screen',{}),false);
 const staff=groupWorkspaceNav(staffAccessNavItems(items,{}),{isStaff:true});
 assert.ok(staff.every(group=>group.label!=='CFO administration'));
 for(const id of ['client-requests','transactions','payroll','services','monthly-close','tbs-review','operational-kpis','reports'])assert.ok(staff.some(g=>g.items.some(i=>i.id===id)));
});
test('all combinations retain Client Requests; Client Portal and TBLP require explicit grants',()=>{
 for(const level of CLIENT_ACCESS_COMBINATIONS){
  const filtered=clientAccessNavItems(items,level);
  const ordered=groupWorkspaceNav(filtered).flatMap(g=>g.items.map(i=>i.id));
  assert.deepEqual(ordered.slice(0,hasClientAccessModule(level,'portal')?2:1),hasClientAccessModule(level,'portal')?['client-portal','client-requests']:['client-requests']);
  assert.equal(ordered.includes('loyalty'),hasClientAccessModule(level,'loyalty'));
  assert.equal(ordered.includes('check-templates'),false);
  assert.deepEqual(new Set(ordered),new Set(filtered.map(i=>i.id)));
 }
});
test('navigation and screen guards use verified CFO profile, not only hidden menu buttons',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const templates=readFileSync(new URL('../src/TBSCheckTemplatesAdmin.jsx',import.meta.url),'utf8');
 const migration=readFileSync(new URL('../supabase/migrations/20261221053111_cfo_restricted_workspace_screens.sql',import.meta.url),'utf8');
 assert.match(app,/isCfo=\{canManageClientAccess\(session.user,profile\)\}/);
 assert.match(app,/staffAccessNavItems\(allItems,\{isCfo,isSupervisor\}\)/);
 assert.match(app,/if\(!canOpenTab\(next\)\)return/);
 assert.match(app,/canPortal && tab === 'client-portal'/);
 assert.match(app,/const canLoyalty=isStaff\?isCfo:hasClientAccessModule\(clientAccessLevel,CLIENT_ACCESS_LOYALTY\)/);
 assert.match(app,/isCfo && tab === 'check-templates'/);
 assert.match(app,/groupWorkspaceNav\(items,\{isStaff\}\)/);
 assert.match(templates,/rpc\('tbs_cfo_check_templates'\)/);
 assert.match(migration,/tbs_cfo_portal_internal_guard[\s\S]*?as restrictive for all to authenticated/);
 assert.match(migration,/p_module is distinct from 'loyalty' or tbs_access\.is_owner\(\)/);
 assert.match(migration,/tbs_cfo_check_templates\(\)[\s\S]*?security invoker/);
 assert.match(migration,/if not tbs_access\.is_owner\(\) then raise exception 'CFO only'/);
 assert.doesNotMatch(migration,/alter policy.*on public\.tbs_check_print_profiles/);
});
