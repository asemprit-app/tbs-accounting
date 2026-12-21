import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isPendingClientRequest,prCalendarDate,requestDeadline,pendingClientRequestRows,filterPendingClientRequests,pendingRequestReportRows,fetchPendingClientRequests} from '../src/tbsPendingClientRequests.js';

const clients=[{id:'a',name:'Hacienda Almácigo'},{id:'b',name:'TBS'}],people=[{id:'u',email:'staff@example.test'}];
const req=(id,client_id,status,due_date,created_at='2026-08-01T01:00:00Z')=>({id,client_id,status,due_date,created_at,title:'Estado bancario',details:'Favor enviar documento',created_by:'u'});
const today='2026-12-21';
const entries=[req('old','a','OPEN','2026-09-30'),req('future','b','OPEN','2026-12-30'),req('today','b','OPEN',today),req('none','a','OPEN',null),req('complete','a','COMPLETED','2026-12-01'),req('cancel','a','CANCELLED','2026-12-01'),req('private','x','OPEN','2026-12-01')];
test('pending requests span all periods, exclude closed and inaccessible clients, and rank by deadline',()=>{
 const rows=pendingClientRequestRows(entries,clients,people,today);
 assert.deepEqual(rows.map(r=>r.id),['old','today','future','none']);
 assert.equal(rows[0].requestedDate,'2026-07-31');
 assert.equal(rows[0].lateDays,82);
 assert.equal(rows[0].requester,'staff@example.test');
 assert.equal(rows[0].assignee,'Sin asignar');
 assert.equal(pendingClientRequestRows([{...entries[0],assigned_to:'u',status:'CLIENT_RESPONDED'}],clients,people,today)[0].assignee,'staff@example.test');
 assert.equal(isPendingClientRequest('COMPLETED'),false);
 assert.equal(isPendingClientRequest('CANCELLED'),false);
});
test('calendar calculations apply Puerto Rico dates and distinguish today, future and no deadline',()=>{
 assert.equal(prCalendarDate('2026-12-22T02:00:00Z'),today);
 assert.deepEqual(requestDeadline(today,today),{deadline:'today',lateDays:0});
 assert.deepEqual(requestDeadline('2026-12-22',today),{deadline:'upcoming',lateDays:0});
 assert.deepEqual(requestDeadline(null,today),{deadline:'none',lateDays:null});
 assert.deepEqual(requestDeadline('2026-12-20',today),{deadline:'overdue',lateDays:1});
});
test('filters intersect and export uses exactly the selected rows with descriptive details',()=>{
 const rows=pendingClientRequestRows(entries,clients,people,today);
 const filtered=filterPendingClientRequests(rows,{clientId:'a',deadline:'overdue',search:'almacigo'});
 assert.deepEqual(filtered.map(r=>r.id),['old']);
 const report=pendingRequestReportRows(filtered);
 assert.equal(report.length,2);
 assert.deepEqual(report[1],['Hacienda Almácigo','Estado bancario\nFavor enviar documento','Solicitó: staff@example.test\nResponsable: Sin asignar','2026-07-31','2026-09-30','Abierta · Vencida',82]);
});
test('query pages all active requests with explicit allowed client IDs and no month condition',async()=>{
 const calls=[];
 const records=Array.from({length:1001},(_,i)=>({id:String(i).padStart(4,'0')}));
 const db={from(table){
  assert.equal(table,'tbs_client_requests');
  let after=null,filters={};
  const q={select(){return q},in(k,v){filters[k]=v;return q},not(k,op,v){filters[k]=[op,v];return q},order(k){assert.equal(k,'id');return q},limit(n){assert.equal(n,1000);return q},gt(k,v){assert.equal(k,'id');after=v;return q},then(resolve){calls.push({filters,after});return Promise.resolve({data:after?records.slice(1000):records.slice(0,1000)}).then(resolve)}};
  return q;
 }};
 assert.equal((await fetchPendingClientRequests(db,['a','a','b'])).length,1001);
 assert.deepEqual(calls,[{filters:{client_id:['a','b'],status:['in','(COMPLETED,CANCELLED)']},after:null},{filters:{client_id:['a','b'],status:['in','(COMPLETED,CANCELLED)']},after:'0999'}]);
 assert.deepEqual(await fetchPendingClientRequests(db,[]),[]);
});
test('CFO navigation is renamed and includes an independent actionable report without weakening access',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const overview=readFileSync(new URL('../src/TBSMonthlyCloseOverview.jsx',import.meta.url),'utf8');
 const report=readFileSync(new URL('../src/TBSPendingClientRequests.jsx',import.meta.url),'utf8');
 const detail=readFileSync(new URL('../src/TBSClientRequests.jsx',import.meta.url),'utf8');
 assert.ok(app.includes("id: 'monthly-close-overview', label: 'CFO Overview'"));
 assert.ok(app.includes("isSupervisor && tab === 'monthly-close-overview'"));
 assert.ok(overview.includes("view==='requests'&&<TBSPendingClientRequests clients={clients}/>"));
 assert.ok(report.includes("requestId={activeDetail.id} isStaff detailOnly onRequestChanged={refresh}"));
 assert.ok(report.includes("pendingRequestReportRows(visible)"));
 assert.ok(detail.includes("eq('client_id',clientId)"));
 assert.ok(detail.includes("query.eq('id',requestId).limit(1)"));
 assert.ok(detail.includes('onRequestChanged?.()'));
});
