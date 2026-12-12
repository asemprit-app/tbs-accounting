import test from 'node:test';
import assert from 'node:assert/strict';
import {operationalPaymentRows,operationalPaymentWarnings} from '../src/tbsPaymentAudit.js';
const today='2026-12-12', clientId='c';
const payrollRuns=[
 {id:'r1',status:'FINAL',periodStart:'2026-11-16',periodEnd:'2026-11-30',payDate:'2026-12-02'},
 {id:'r2',status:'FINAL',periodStart:'2026-12-01',periodEnd:'2026-12-15',payDate:'2026-12-16'},
 {id:'r3',status:'FINAL',periodStart:'2026-11-16',periodEnd:'2026-11-30',payDate:'2026-12-03'}
];
const payrollLines=payrollRuns.map((r,i)=>({id:'p'+i,payrollRunId:r.id,employeeId:'e',gross:100}));
const employees=[{id:'e',name:'Ana'}];
const services=[
 {id:'s1',status:'FINAL',employeeName:'ABC',invoiceNumber:'INV-7',date:'2026-11-15',grossOverride:100},
 {id:'s2',status:'FINAL',employeeName:'abc',invoiceNumber:' inv-7 ',date:'2026-12-01',grossOverride:100},
 {id:'s3',status:'FINAL',employeeName:'ABC',invoiceNumber:'INV-8',date:'2026-12-05',grossOverride:100},
 {id:'s4',status:'FINAL',employeeName:'XYZ',invoiceNumber:'INV-7',date:'2026-12-05',grossOverride:100}
];
const input={clientId,payrollRuns,payrollLines,employees,services,today};
const cert=(source_type,source_id,source_date)=>({source_type,source_id,source_date,source_amount:100,verification_status:'VERIFIED',confirmed_paid_date:'2026-12-04',tax_period:'2026-12',reference:'check-1'});
test('Payroll coverage, not payment month, is the operational period',()=>{
 const rows=operationalPaymentRows(input), a=rows.find(x=>x.sourceId==='p0'), b=rows.find(x=>x.sourceId==='p1');
 assert.equal(a.period,'2026-11-16 a 2026-11-30');
 assert.equal(a.state,'PENDING');assert.equal(b.state,'UPCOMING');
 assert.equal(b.prior.length,2);
});
test('Duplicate confirmed payroll coverage and supplier invoice are detected; distinct supplier and invoice are not duplicates',()=>{
 const rows=operationalPaymentRows({...input,certifications:[cert('PAYROLL','p0','2026-12-02'),cert('SERVICES','s1','2026-11-15')]});
 assert.equal(rows.find(x=>x.sourceId==='p2').duplicatePaid.length,1);
 assert.equal(rows.find(x=>x.sourceId==='s2').duplicatePaid.length,1);
 assert.equal(rows.find(x=>x.sourceId==='s3').duplicatePaid.length,0);
 assert.equal(rows.find(x=>x.sourceId==='s4').duplicatePaid.length,0);
 assert.match(operationalPaymentWarnings(rows,['PAYROLL|p0'],'2026-12-12',today).join(' '),/YA REGISTRADO COMO PAGADO/);
});
test('An edited confirmed record remains a warning, never silently unpaid',()=>{
 const rows=operationalPaymentRows({...input,payrollLines:payrollLines.map(l=>l.id==='p0'?{...l,gross:150}:l),certifications:[cert('PAYROLL','p0','2026-12-02')]});
 const r=rows.find(x=>x.sourceId==='p0');
 assert.equal(r.recordedPaid,true);assert.equal(r.state,'REVIEW');
 assert.match(r.operationalAlerts.join(' '),/cambió/);
});
