import test from 'node:test';
import assert from 'node:assert/strict';
import {operationalPaymentRows,operationalPaymentWarnings} from '../src/tbsPaymentAudit.js';
const services=[{id:'old',status:'FINAL',employeeName:'A',date:'2026-12-11',grossOverride:100,invoiceNumber:'1'},{id:'new',status:'FINAL',employeeName:'A',date:'2026-12-14',grossOverride:100,invoiceNumber:'1'}];
const cert={source_type:'SERVICES',source_id:'old',verification_status:'HISTORICAL_PAID',source_date:'2026-12-11',source_amount:100};
test('Historical paid baseline has no fabricated payment date, counts as paid and warns on duplicate',()=>{
 const rows=operationalPaymentRows({services,certifications:[cert],today:'2026-12-14'});
 const a=rows.find(r=>r.sourceId==='old'),b=rows.find(r=>r.sourceId==='new');
 assert.equal(a.state,'HISTORICAL_PAID');assert.equal(a.paid,true);assert.equal(a.actualDate,'');assert.equal(b.paid,false);assert.equal(b.duplicatePaid.length,1);
 assert.match(operationalPaymentWarnings(rows,[a.key],'2026-12-14','2026-12-14').join(' '),/histórico/);
});
test('Edited historical source is flagged for review, not silently treated as pending',()=>{
 const [r]=operationalPaymentRows({services:[{...services[0],grossOverride:110}],certifications:[cert],today:'2026-12-14'});
 assert.equal(r.state,'REVIEW');assert.equal(r.recordedPaid,true);assert.equal(r.paid,false);
});