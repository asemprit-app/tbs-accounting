import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {supplierRetentionDetails} from '../src/tbsSupplierRetentionDetails.js';

const cid='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const svc=[
  {id:'s1',client_id:cid,resource_type:'service_provider',status:'FINAL',
    employee_name:'  Acme  Servicios ',service_date:'2026-10-06',gross_override:1000,
    retention_amount:100,invoice_number:'I-1'},
  {id:'s2',client_id:cid,resourceType:'service_provider',status:'FINAL',
    employeeName:'ACME SERVICIOS',date:'2026-11-12',hours:5,payRate:100,
    tipsRaw:20,tipsRetentionPct:50,retentionAmount:55,ivuPct:11.5,reimbursement:15,invoiceNumber:'I-2'},
  {id:'s3',client_id:cid,resource_type:'service_provider',status:'FINAL',
    employee_name:'Consultor B',service_date:'2026-11-10',gross_override:300,
    retention_amount:30,ivu_amount_override:0,reimbursement:0,invoice_number:'I-3'},
  {id:'s4',client_id:cid,resource_type:'employee',status:'FINAL',
    employee_name:'Consultor B',service_date:'2026-11-10',gross_override:200,
    retention_amount:20},
  {id:'s5',client_id:cid,resource_type:'service_provider',status:'DRAFT',
    employee_name:'Draft supplier',service_date:'2026-11-13',gross_override:1000,retention_amount:100},
  {id:'s6',client_id:cid,resource_type:'service_provider',status:'FINAL',
    employee_name:'No retention',service_date:'2026-11-14',gross_override:500,retention_amount:0},
  {id:'s7',client_id:other,resource_type:'service_provider',status:'FINAL',
    employee_name:'Foreign client',service_date:'2026-11-15',gross_override:300,retention_amount:30},
];

test('supplier selector includes only FINAL retained service providers in the current client',()=>{
 const v=supplierRetentionDetails(svc,{clientId:cid});
 assert.equal(v.finalizedRetainedRecords,3);
 assert.equal(v.recordCount,3);
 assert.equal(v.supplierCount,2);
 assert.equal(v.suppliers.length,2);
 assert.deepEqual(v.periods,['2026-11','2026-10']);
 assert.equal(v.totals.retained,185);
 assert.equal(v.totals.gross,1810);
 assert.equal(v.lines.some(x=>x.supplierName==='Foreign client'),false);
});
test('normalized supplier names group historic spelling and aggregate details',()=>{
 const v=supplierRetentionDetails(svc,{clientId:cid});
 const acme=v.supplierRows.find(x=>x.supplierName.trim().toLowerCase().includes('acme'));
 assert.ok(acme);
 assert.equal(acme.records,2);
 assert.equal(acme.retained,155);
 const sub=supplierRetentionDetails(svc,{clientId:cid,supplierId:acme.supplierId});
 assert.equal(sub.recordCount,2);
 assert.equal(sub.totals.retained,155);
 assert.equal(sub.monthlyRows.length,2);
});
test('period filter respects service date and calculates gross, withholding, IVU, reimbursements',()=>{
 const all=supplierRetentionDetails(svc,{clientId:cid});
 const acme=all.supplierRows.find(x=>x.records===2);
 const v=supplierRetentionDetails(svc,{clientId:cid,supplierId:acme.supplierId,period:'2026-11'});
 assert.equal(v.recordCount,1);
 assert.equal(v.lines[0].invoiceNumber,'I-2');
 assert.equal(v.totals.gross,510);
 assert.equal(v.totals.retained,55);
 assert.equal(v.totals.subtotal,455);
 assert.equal(v.totals.ivu,58.65);
 assert.equal(v.totals.reimbursement,15);
 assert.equal(v.totals.net,528.65);
 assert.equal(v.monthlyRows[0].period,'2026-11');
});
test('service employees, DRAFT services and zero retention do not contaminate supplier totals',()=>{
 const v=supplierRetentionDetails(svc,{clientId:cid,period:'2026-11'});
 assert.equal(v.recordCount,2);
 assert.equal(v.totals.retained,85);
 assert.equal(v.totals.gross,810);
 const none=supplierRetentionDetails(svc,{clientId:cid,supplierId:'not-present'});
 assert.equal(none.lines.length,0);
 assert.equal(none.supplierCount,0);
 assert.equal(none.suppliers.length,2);
});
test('Retentions shows supplier and employee selectors and preserves consolidated ledger',()=>{
 const view=readFileSync(new URL('../src/TBSRetentionsView.jsx',import.meta.url),'utf8');
 const panel=readFileSync(new URL('../src/TBSSupplierRetentions.jsx',import.meta.url),'utf8');
 assert.match(view,/TBSSupplierRetentions key=\{clientId\+'-suppliers'\}/);
 assert.match(view,/services=\{services\} businessName=\{businessName\}/);
 assert.match(view,/<TBSEmployeeRetentions/);
 assert.match(view,/<TBSRetentionMatrix services=\{services\}/);
 assert.match(panel,/Seleccionar suplidor para retenciones/);
 assert.match(panel,/Exportar detalle CSV/);
 assert.match(panel,/supplierRetentionDetails\(services,\{clientId,supplierId,period\}\)/);
});
