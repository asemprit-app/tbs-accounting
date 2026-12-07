import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  invoiceReimbursableAmount,invoiceReimbursableEntries,
  invoiceReceivableEntries,INVOICE_REIMBURSEMENT_GL,INVOICE_REIMBURSEMENT_ACCOUNT,
} from '../src/tbsAccountsReceivable.js';

const apostrophe={
  id:'3173-id',date:'2026-02-02',number:'3173',client:'Apostrophe Bookstore LLC',
  paid:0,payments:[],retention:true,
  lines:[
    {desc:'Servicio Financiero',qty:1,rate:290,lineType:'service'},
    {desc:'Servicio Administrativo',qty:1,rate:75,lineType:'service'},
    {desc:'Decreto Anual',qty:1,rate:55,lineType:'reimbursable'},
  ],
};
const grappa={
  id:'tbs79-id',date:'2026-09-01',number:'TBS-0079',client:'Restaurante Grappa INC',
  paid:0,payments:[],lines:[
    {desc:'Servicios',qty:3,rate:250,lineType:'service'},
    {desc:'Transmisión de Planilla Corp.',qty:3,rate:80,lineType:'reimbursable'},
  ]
};
const totalLineAmount=inv=>inv.lines.reduce((sum,l)=>sum+Number(l.qty)*Number(l.rate),0);

test('Apostrophe and Grappa retain reimbursable classification and credit 1150 by invoice date',()=>{
  const rows=invoiceReimbursableEntries([apostrophe,grappa]);
  assert.equal(INVOICE_REIMBURSEMENT_GL,'1150');
  assert.equal(INVOICE_REIMBURSEMENT_ACCOUNT.type,'Asset');
  assert.deepEqual(rows.map(p=>[p.gl,p.date,p.amount,p.source]),[
    ['1150','2026-02-02',-55,'Invoice Reimbursable Expense'],
    ['1150','2026-09-01',-240,'Invoice Reimbursable Expense']
  ]);
  assert.equal(invoiceReimbursableAmount(apostrophe),55);
  assert.equal(invoiceReimbursableAmount(grappa),240);
  assert.equal(rows.filter(p=>p.date<='2026-08-31').reduce((sum,p)=>sum+p.amount,0),-55);
  assert.equal(rows.reduce((sum,p)=>sum+p.amount,0),-295);
  assert.equal(apostrophe.lines[2].lineType,'reimbursable');
  assert.equal(grappa.lines[1].lineType,'reimbursable');
});

test('A/R bills the reimbursable amount without recording extra sales',()=>{
  const cases=[apostrophe,grappa];
  for(const inv of cases){
    const rows=invoiceReceivableEntries([inv],totalLineAmount,'1100');
    const offset=invoiceReimbursableEntries([inv]);
    const invoiceRevenue=inv.lines.filter(l=>l.lineType!=='reimbursable')
      .reduce((sum,l)=>sum+Number(l.qty)*Number(l.rate),0);
    const aR=rows.reduce((sum,r)=>sum+r.amount,0);
    const advance=offset.reduce((sum,r)=>sum+r.amount,0);
    assert.equal(aR+advance,invoiceRevenue);
  }
});

test('Fixed-amount reimbursement is independent of invoice withholding and accepts legacy lines',()=>{
  assert.deepEqual(invoiceReimbursableEntries([{date:'2026-08-02',number:'normal',lines:[{qty:1,rate:12}]}]),[]);
  assert.deepEqual(invoiceReimbursableEntries([{date:'',lines:[{qty:1,rate:15,lineType:'reimbursable'}]}]),[]);
  assert.equal(invoiceReimbursableAmount({lines:[{qty:2,rate:15.255,lineType:'reimbursable'}]}),30.51);
  assert.equal(invoiceReimbursableEntries([{date:'2026-11-01',lines:[{qty:1,rate:-25,lineType:'reimbursable'}]}])[0].amount,25);
});

test('Reports uses automatic 1150 credit and retains separate invoice sales calculation',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const start=app.indexOf('function ReportsView(');
  const end=app.indexOf('\nfunction ',start+20);
  const report=app.slice(start,end);
  assert.match(report,/invoiceReimbursableEntries\(invoices\)/);
  assert.match(report,/list\.push\(\.\.\.invoicedReimbursementPostings\)/);
  assert.match(report,/INVOICE_REIMBURSEMENT_ACCOUNT/);
  assert.match(report,/const assetAccts = reportAccounts\.filter/);
  assert.match(report,/const invoiceRevenueInPeriod = invoices\.filter/);
  assert.match(report,/p\.gl === gl && p\.date <= asOfDate/);
});
