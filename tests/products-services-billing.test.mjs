import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productsServicesBilledAnalytics } from '../src/tbsProductsServicesAnalytics.js';

const products=[
  {id:'p1',name:'Payroll processing',description:'',price:75,active:true},
  {id:'p2',name:'Planilla CRIM ',description:'2025',price:45,active:true},
  {id:'p3',name:'Inactive service',description:'',price:100,active:false}
];
const invoices=[
  {id:'inv1',number:'INV-101',client:'Client A',date:'2026-07-01',paid:75,
    lines:[{desc:'Payroll processing',qty:1,rate:75,lineType:'service'},
      {desc:'Decreto anual',qty:1,rate:55,lineType:'reimbursable'},
      {desc:'Tasa gubernamental',qty:2,rate:10,lineType:'reimbursable'}]},
  {id:'inv2',number:'INV-102',client:'Client A',date:'2026-08-01',paid:0,
    lines:[{productId:'p1',desc:'Custom name for payroll',qty:2,rate:70,lineType:'service'},
      {desc:'Planilla CRIM  — 2025',qty:1,rate:45,lineType:'service'}]},
  {id:'inv3',number:'INV-103',client:'Client B',date:'2026-09-01',paid:1000,
    lines:[{desc:'Payroll processing',qty:1,rate:85,lineType:'service'},
      {desc:'Other adhoc service',qty:1,rate:50,lineType:'service'},
      {desc:'No charge service',qty:1,rate:0,lineType:'service'},
      {desc:'Reimbursement',qty:1,rate:240,lineType:'reimbursable'}]},
];

test('amount billed is based on line amount and number of unique customers, not paid amount',()=>{
  const a=productsServicesBilledAnalytics(products,invoices);
  assert.equal(a.serviceBilled,75+140+45+85+50);
  assert.equal(a.serviceCustomerCount,2);
  assert.equal(a.products.find(x=>x.id==='p1').billed,300);
  assert.equal(a.products.find(x=>x.id==='p1').customerCount,2);
  assert.equal(a.products.find(x=>x.id==='p1').invoiceCount,3);
  assert.equal(a.products.find(x=>x.id==='p2').billed,45);
  assert.equal(a.products.find(x=>x.id==='p3').billed,0);
  assert.equal(a.uncatalogedBilled,50);
});

test('reimbursable lines roll up to their exact invoices and customers but never into service revenue',()=>{
  const a=productsServicesBilledAnalytics(products,invoices);
  assert.equal(a.reimbursableBilled,315);
  assert.equal(a.reimbursableCustomerCount,2);
  assert.equal(a.reimbursementInvoiceCount,2);
  assert.deepEqual(a.reimbursementInvoices.map(r=>[r.invoice,r.billed]),[['INV-103',240],['INV-101',75]]);
  assert.equal(a.reimbursementInvoices.find(x=>x.invoice==='INV-101').items.length,2);
});

test('as-of invoice dates select historical lines independent of current paid status',()=>{
  const a=productsServicesBilledAnalytics(products,invoices,{from:'2026-07-01',to:'2026-08-31'});
  assert.equal(a.invoiceCount,2);
  assert.equal(a.serviceBilled,260);
  assert.equal(a.serviceCustomerCount,1);
  assert.equal(a.reimbursableBilled,75);
  assert.equal(a.reimbursementInvoiceCount,1);
});

test('manually entered descriptions not exactly matching the catalog remain uncataloged',()=>{
  const a=productsServicesBilledAnalytics(products,[{id:'i',date:'2026-08-01',client:'C',number:'3',
    lines:[{desc:'Payroll processing was cancelled',qty:1,rate:20,lineType:'service'}]}]);
  assert.equal(a.products.find(x=>x.id==='p1').billed,0);
  assert.equal(a.uncatalogedBilled,20);
});

test('Products & Services links analytics and persists chosen catalog product on invoice lines',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  assert.match(app,/<ProductsView products=\{products\} setProducts=\{setProducts\} invoices=\{invoices\} \/>/);
  assert.match(app,/<ProductsBillingPanel products=\{products\} invoices=\{invoices\} \/>/);
  assert.match(app,/lines\[i\] = \{ \.\.\.lines\[i\], productId: p\.id,/);
  assert.match(app,/if \(field === 'desc'\) delete lines\[i\]\.productId;/);
});
