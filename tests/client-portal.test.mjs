import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {portalMonthWindows,buildPortalSnapshotRows,benchmarkLight,benchmarkSentence,latestCompleteSnapshot,BENCHMARK_METRICS} from '../src/tbsClientPortal.js';

const netMargin=BENCHMARK_METRICS.find(m=>m.key==='net_margin');
const expenseRatio=BENCHMARK_METRICS.find(m=>m.key==='expenses_to_revenue');

test('Portal months are the 12 calendar months ending with the report month',()=>{
 const w=portalMonthWindows('2026-11-30');
 assert.equal(w.length,12);
 assert.deepEqual(w[0],{periodStart:'2025-12-01',from:'2025-12-01',to:'2025-12-31'});
 assert.deepEqual(w[11],{periodStart:'2026-11-01',from:'2026-11-01',to:'2026-11-30'});
 assert.equal(portalMonthWindows('2028-02-15',1)[0].to,'2028-02-29');
 assert.deepEqual(portalMonthWindows(''),[]);
});

test('Snapshots reuse executive metrics and flag months without activity',()=>{
 const rows=buildPortalSnapshotRows('c1','2026-02-28',(from)=>from==='2026-02-01'
  ?{revenue:1000,cogs:300,hasCogs:true,expenses:800,otherIncome:0,netIncome:200,cash:500,cashMovement:50,receivables:120,assets:900,liabilities:100,periodRecords:true}
  :{revenue:0,expenses:0,netIncome:0,periodRecords:false},2);
 assert.equal(rows.length,2);
 assert.equal(rows[0].period_start,'2026-01-01');
 assert.equal(rows[0].data_complete,false);
 const feb=rows[1];
 assert.equal(feb.client_id,'c1');
 assert.equal(feb.data_complete,true);
 assert.equal(feb.metrics.net_margin,20);
 assert.equal(feb.metrics.gross_margin,70);
 assert.equal(feb.metrics.expenses_to_revenue,80);
 assert.equal(feb.metrics.revenue,1000);
 assert.equal(buildPortalSnapshotRows('', '2026-02-28', ()=>({})).length,0);
});

test('Traffic light follows sector quartiles and metric direction',()=>{
 const b={p25:5,median:10,p75:15};
 assert.equal(benchmarkLight(netMargin,12,b),'green');
 assert.equal(benchmarkLight(netMargin,7,b),'yellow');
 assert.equal(benchmarkLight(netMargin,2,b),'red');
 assert.equal(benchmarkLight(expenseRatio,9,b),'green');
 assert.equal(benchmarkLight(expenseRatio,14,b),'yellow');
 assert.equal(benchmarkLight(expenseRatio,20,b),'red');
 assert.equal(benchmarkLight(netMargin,null,b),null);
 assert.equal(benchmarkLight(netMargin,10,undefined),null);
 assert.match(benchmarkSentence(netMargin,12,b),/entre 5\.0% y 15\.0%/);
 assert.match(benchmarkSentence(netMargin,12,undefined),/suficientes/);
});

test('Latest snapshot ignores incomplete months',()=>{
 assert.equal(latestCompleteSnapshot([{period_start:'2026-03-01',data_complete:false},{period_start:'2026-02-01',data_complete:true}]).period_start,'2026-02-01');
 assert.equal(latestCompleteSnapshot([]),null);
});

test('Benchmark RPC only returns aggregates for 5+ peers with monthly reports',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261221040000_client_portal_benchmarks.sql',import.meta.url),'utf8');
 assert.match(sql,/having count\(\*\) >= 5/);
 assert.match(sql,/financial_reports_required/);
 assert.match(sql,/security definer/);
 assert.match(sql,/tbs_current_client_id\(\)/);
 assert.match(sql,/revoke all on function public\.tbs_portal_benchmarks\(uuid, date\) from public, anon/);
});

import {isPortalOnlyProfile,portalOnlyNavItems,approvedPortalRows,normalizeClientAccessLevel} from '../src/tbsClientAccess.js';

test('Portal-only clients see Mi negocio and default Client Requests',()=>{
 assert.equal(isPortalOnlyProfile({role:'client',access_level:'portal'}),true);
 assert.equal(isPortalOnlyProfile({role:'client',access_level:'admin'}),false);
 assert.equal(isPortalOnlyProfile({role:'staff',access_level:'portal'}),false);
 assert.deepEqual(portalOnlyNavItems([{id:'payroll'},{id:'client-portal'},{id:'services'},{id:'client-requests'}]).map(i=>i.id),['client-portal','client-requests']);
 assert.equal(normalizeClientAccessLevel('admin'),'admin');
 assert.equal(normalizeClientAccessLevel(undefined),'requests');
});

test('Months before September 2026 count as approved without a close record',()=>{
 assert.deepEqual(approvedPortalRows([{period_start:'2026-08-01',data_complete:true},{period_start:'2026-09-01',data_complete:true}],[]).map(r=>r.period_start),['2026-08-01']);
});

test('Staff preview shows only complete months with an approved Monthly Close',()=>{
 const rows=[{period_start:'2026-10-01',data_complete:true},{period_start:'2026-11-01',data_complete:true},{period_start:'2026-09-01',data_complete:false}];
 const closes=[{period_start:'2026-10-01',status:'CLOSED'},{period_start:'2026-11-01',status:'IN_PROGRESS'},{period_start:'2026-09-01',status:'CLOSED'}];
 assert.deepEqual(approvedPortalRows(rows,closes).map(r=>r.period_start),['2026-10-01']);
});

test('Portal-only access is enforced in the database, not just hidden in the UI',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261221043000_client_portal_only_access.sql',import.meta.url),'utf8');
 assert.match(sql,/as restrictive for all to authenticated/);
 assert.match(sql,/mc\.status = 'CLOSED'/);
 assert.match(sql,/period_start < date '2026-09-01'/);
 const api=readFileSync(new URL('../api/create-client-user.js',import.meta.url),'utf8');
 assert.match(api,/access_level: accessLevel/);
});
