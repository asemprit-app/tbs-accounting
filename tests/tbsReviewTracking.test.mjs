import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prToday,requestedDate,reviewTracking,reviewTrackingTotals,filterReviewTracking,reviewDraft,reviewPatch,reviewTrackingReport} from '../src/tbsReviewTracking.js';
const today='2026-12-19';
const base={id:'r1',client_id:'c1',title:'Estado bancario',description:'Falta noviembre',assigned_to:'u1',requested_on:'2026-12-10',follow_up_on:'2026-12-19',due_date:'2026-12-18',next_action:'Llamar al cliente',priority:'HIGH',status:'OPEN',period_start:'2026-11-01',created_at:'2026-12-10T16:00:00Z',updated_at:'2026-12-19T16:00:00Z'};
test('uses Puerto Rico calendar date and retains legacy request date',()=>{
 assert.equal(prToday(new Date('2026-12-20T02:00:00Z')),today);
 assert.equal(requestedDate({created_at:'2026-12-20T02:00:00Z'}),today);
});
test('open urgent items, due today follow-ups, overdue date and incomplete plan are distinct; closed items do not count',()=>{
 const complete={...base,status:'RESOLVED'};
 const missing={...base,id:'r2',assigned_to:null,follow_up_on:null,due_date:null,next_action:null,priority:'NORMAL'};
 assert.deepEqual(reviewTrackingTotals([base,complete,missing],today),{pending:2,critical:1,overdue:1,followUpDue:1,noPlan:1,unassigned:1});
 assert.equal(reviewTracking(complete,today).followUpDue,false);
});
test('filters by client, assigned staff, search, statuses and date flags',()=>{
 const other={...base,id:'r2',client_id:'c2',assigned_to:'u2',status:'RESOLVED'};
 assert.deepEqual(filterReviewTracking([base,other],{client:'c1',person:'MINE',actorId:'u1',search:'estado',today}),[base]);
 assert.deepEqual(filterReviewTracking([base,other],{status:'RESOLVED',today}),[other]);
 assert.deepEqual(filterReviewTracking([base,other],{flag:'overdue',today}),[base]);
});
test('new requests require a plan and responsibility; resolve demands a solution',()=>{
 assert.throws(()=>reviewPatch(reviewDraft(),{creating:true}),/asunto/i);
 assert.throws(()=>reviewPatch({...reviewDraft(base),assigned_to:''},{creating:true}),/responsable/);
 assert.throws(()=>reviewPatch({...reviewDraft(base),follow_up_on:'2026-12-01'},{creating:true}),/anterior/);
 const patch=reviewPatch(reviewDraft(base),{creating:true});assert.equal(patch.status,'OPEN');assert.equal(patch.assigned_to,'u1');
 assert.throws(()=>reviewPatch({...reviewDraft(base),status:'RESOLVED'},{original:base,actorId:'u1'}),/solución/);
 const resolved=reviewPatch({...reviewDraft(base),status:'RESOLVED',resolution_note:'Se recibió y verificó.'},{original:base,actorId:'u1'});
 assert.equal(resolved.reviewed_by,'u1');assert.equal(resolved.resolution_note,'Se recibió y verificó.');
});
test('detail report includes exact requested data for filtered records, without other client records',()=>{
 const report=reviewTrackingReport([base],{month:'2026-11',clientNames:{c1:'Cliente A'},people:[{id:'u1',email:'responsable@example.com'}],today});
 assert.equal(report.length,2);assert.equal(report[1].rows.length,2);
 const detail=report[1].rows[1];assert.ok(detail.includes('Cliente A'));assert.ok(detail.includes('Llamar al cliente'));assert.ok(detail.includes('responsable@example.com'));assert.ok(detail.includes(today));
});
test('shared tracking panel uses optimistic locking, append-only follow-ups, and supervisor overview scope',()=>{
 const panel=readFileSync(new URL('../src/TBSReviewTracking.jsx',import.meta.url),'utf8');
 const overview=readFileSync(new URL('../src/TBSMonthlyCloseOverview.jsx',import.meta.url),'utf8');
 const center=readFileSync(new URL('../src/TBSControlCenter.jsx',import.meta.url),'utf8');
 assert.match(panel,/\.eq\('updated_at',row\.updated_at\)/);
 assert.match(panel,/event_type:'FOLLOW_UP'/);
 assert.match(panel,/exportReportSheets\(reviewTrackingReport\(visible/);
 assert.match(overview,/Asuntos y seguimiento/);
 assert.match(overview,/rows=\{allowedReviews\}/);
 assert.match(center,/rows=\{periodReviews\}/);
 assert.match(center,/\.eq\('period_start',start\)/);
});
