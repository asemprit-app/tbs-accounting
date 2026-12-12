import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 payrollNetPayment,servicesNetPayment,paymentAuditRows,puertoRicoToday,
} from '../src/tbsPaymentAudit.js';

const clientId='cb01';
const employees=[{id:'e1',name:'Ana Torres'}];
const payrollRuns=[
 {id:'r1',client_id:clientId,status:'FINAL',payDate:'2026-11-20',
  periodStart:'2026-11-01',periodEnd:'2026-11-15'},
 {id:'r2',client_id:clientId,status:'DRAFT',payDate:'2026-12-15'},
 {id:'r3',client_id:clientId,status:'FINAL',payDate:'2027-01-15'},
];
const payrollLines=[
 {id:'p1',client_id:clientId,payrollRunId:'r1',employeeId:'e1',gross:1000,
  federalIncomeTax:0,prIncomeTax:40,socialSecurity:62,medicare:14.5,
  sinot:3,otherDeductions:15,reimbursement:10},
 {id:'p2',client_id:clientId,payrollRunId:'r2',employeeId:'e1',gross:3000},
 {id:'p3',client_id:clientId,payrollRunId:'r3',employeeId:'e1',gross:200},
];
const services=[
 {id:'s1',client_id:clientId,status:'FINAL',employeeName:'Proveedor Sur',
  resourceType:'service_provider',date:'2026-10-28',grossOverride:500,
  retentionAmount:50,ivuPct:11.5,reimbursement:15,invoiceNumber:'INV-7'},
 {id:'s2',client_id:clientId,status:'DRAFT',employeeName:'Borrador',
  resourceType:'service_provider',date:'2026-10-29',grossOverride:350,retentionAmount:35},
 {id:'s3',client_id:'other',status:'FINAL',employeeName:'Ajeno',
  resourceType:'service_provider',date:'2026-10-29',grossOverride:900,retentionAmount:90},
 {id:'s4',client_id:clientId,status:'FINAL',employeeName:'Trabajo Services',
  resourceType:'employee',date:'2026-11-28',grossOverride:150,retentionAmount:15},
];
const retentionPayments=[
 {id:'t1',client_id:clientId,category:'fica_remittance',tax_period:'2026-10',
  paid_date:'2026-11-15',amount:215,reference:'IRS-123',verification_status:'PENDING'},
 {id:'t2',client_id:clientId,category:'services_remittance',tax_period:'2026-12',
  paid_date:'2026-11-15',amount:35,reference:'SURI-123',verification_status:'PENDING'},
 {id:'t3',client_id:'other',category:'fica_remittance',tax_period:'2026-11',
  paid_date:'2026-12-10',amount:500,reference:'ANOTHER'},
];
const input={clientId,employees,payrollRuns,payrollLines,services,retentionPayments,today:'2026-12-11'};
const find=(rows,k)=>rows.find(x=>x.key===k);

test('payroll net matches existing Payroll lineNet function exactly',()=>{
 assert.equal(payrollNetPayment(payrollLines[0]),875.5);
 assert.equal(payrollNetPayment({...payrollLines[0],gross:0,otherDeductions:0,reimbursement:0}),-109.5);
});
test('services net includes IVU and reimbursed advances but excludes retention',()=>{
 assert.equal(servicesNetPayment(services[0]),522.5);
 assert.equal(servicesNetPayment(services[3]),135);
});
test('FINAL payroll and services are reviewable but never automatically marked paid',()=>{
 const rows=paymentAuditRows(input);
 assert.equal(rows.length,6);
 const payroll=find(rows,'PAYROLL|p1');
 assert.equal(payroll.person,'Ana Torres');
 assert.equal(payroll.amount,875.5);
 assert.equal(payroll.sourcePeriod,'2026-11');
 assert.equal(payroll.coveragePeriod,'2026-11-01 a 2026-11-15');
 assert.equal(payroll.verified,false);
 assert.equal(payroll.state,'PENDING');
 const service=find(rows,'SERVICES|s1');
 assert.equal(service.actualDate,'');
 assert.equal(service.state,'PENDING');
 assert.equal(service.invoiceNumber,'INV-7');
 assert.ok(rows.every(x=>x.person!=='Ajeno'&&x.person!=='Borrador'));
});
test('future FINAL payroll is scheduled, not due or paid',()=>{
 const rows=paymentAuditRows(input);
 assert.equal(find(rows,'PAYROLL|p3').state,'UPCOMING');
 assert.match(find(rows,'PAYROLL|p3').description,/programado/);
});
test('retention remittance period can precede its payment date; future tax period is flagged',()=>{
 const rows=paymentAuditRows(input);
 assert.equal(find(rows,'RETENTION|t1').recordedTaxPeriod,'2026-10');
 assert.equal(find(rows,'RETENTION|t1').sourceDate,'2026-11-15');
 assert.equal(find(rows,'RETENTION|t1').state,'PENDING');
 assert.equal(find(rows,'RETENTION|t2').state,'REVIEW');
 assert.match(find(rows,'RETENTION|t2').alerts.join(' '),/posterior al mes del pago/);
});
test('verification requires unmodified source snapshots',()=>{
 const certifications=[
  {source_type:'PAYROLL',source_id:'p1',verification_status:'VERIFIED',
   confirmed_paid_date:'2026-11-20',tax_period:'2026-11',reference:'ACH-100',
   source_amount:875.5,source_date:'2026-11-20'},
  {source_type:'SERVICES',source_id:'s1',verification_status:'VERIFIED',
   confirmed_paid_date:'2026-11-04',tax_period:'2026-11',reference:'CHK-20',
   source_amount:522.5,source_date:'2026-10-28'},
 ];
 const rows=paymentAuditRows({...input,certifications});
 assert.equal(find(rows,'PAYROLL|p1').state,'VERIFIED');
 assert.equal(find(rows,'SERVICES|s1').state,'VERIFIED');
 const changed=paymentAuditRows({...input,certifications,
  payrollLines:payrollLines.map(x=>x.id==='p1'?{...x,gross:1100}:x)});
 assert.equal(find(changed,'PAYROLL|p1').state,'REVIEW');
 assert.match(find(changed,'PAYROLL|p1').alerts.join(' '),/cambió después/);
});
test('a prior remittance 5 months behind payment is a warning, not assumed illegal',()=>{
 const r=paymentAuditRows({...input,retentionPayments:[{
   id:'old',client_id:clientId,category:'payroll_pr',tax_period:'2026-01',
   paid_date:'2026-11-18',amount:20,reference:'old',verification_status:'PENDING',
 }]});
 assert.equal(find(r,'RETENTION|old').state,'REVIEW');
 assert.match(find(r,'RETENTION|old').alerts.join(' '),/cuatro meses/);
});
test('Retentions and Payroll/Services all surface reusable audit control',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const view=readFileSync(new URL('../src/TBSRetentionsView.jsx',import.meta.url),'utf8');
 const panel=readFileSync(new URL('../src/TBSPaymentVerificationPanel.jsx',import.meta.url),'utf8');
 assert.match(app,/<TBSPaymentVerificationPanel key=\{clientId\+'-payroll-audit'\}/);
 assert.match(app,/<TBSPaymentVerificationPanel key=\{clientId\+'-services-audit'\}/);
 assert.match(view,/<TBSPaymentVerificationPanel key=\{clientId\+'-audit'\}/);
 assert.match(panel,/tbs_payment_certifications/);
 assert.match(panel,/verification_status/);
 assert.match(panel,/onRetentionPaymentUpdated/);
});
