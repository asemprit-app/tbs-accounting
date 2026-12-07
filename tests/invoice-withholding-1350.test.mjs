import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  INVOICE_WITHHOLDING_GL, INVOICE_WITHHOLDING_ACCOUNT,
  invoiceWithholdingAmount, invoiceWithholdingEntries, invoiceReceivableEntries,
} from '../src/tbsAccountsReceivable.js';

const invoice = (overrides={}) => ({
  id:'invoice-1',number:'TBS-001',client:'Example Client',date:'2026-08-05',
  lines:[{qty:1,rate:190,applyRetention:true}],retention:true,
  retentionMode:'percent',retentionPct:10,retentionAmount:0,
  payments:[],paid:0,...overrides,
});
const gross = inv => inv.lines.reduce((n,line)=>n+Number(line.qty)*Number(line.rate),0);
const netDue = inv => gross(inv)-invoiceWithholdingAmount(inv);
const accountTotal = (rows,gl,date) => rows
  .filter(p=>p.gl===gl&&p.date<=date)
  .reduce((n,p)=>n+p.amount,0);

test('withheld 10% invoice recognizes exact asset 1350 at issue date; revenue remains gross',()=>{
  const inv=invoice();
  const ar=invoiceReceivableEntries([inv],netDue,'1100');
  const withheld=invoiceWithholdingEntries([inv]);
  assert.equal(INVOICE_WITHHOLDING_GL,'1350');
  assert.equal(INVOICE_WITHHOLDING_ACCOUNT.type,'Asset');
  assert.equal(invoiceWithholdingAmount(inv),19);
  assert.equal(accountTotal(ar,'1100','2026-08-31'),171);
  assert.equal(accountTotal(withheld,'1350','2026-08-31'),19);
  assert.equal(accountTotal(ar,'1100','2026-08-31')+accountTotal(withheld,'1350','2026-08-31'),gross(inv));
  assert.equal(accountTotal(withheld,'1350','2026-08-04'),0);
});

test('fixed-amount invoice withholding and eligible-only line base post once to 1350',()=>{
  const eligible=invoice({
    retentionMode:'amount',retentionAmount:15.50,
    lines:[{qty:1,rate:290,applyRetention:true},{qty:1,rate:55,applyRetention:false,lineType:'reimbursable'}],
  });
  assert.equal(invoiceWithholdingAmount(eligible),15.50);
  assert.equal(invoiceWithholdingEntries([eligible]).length,1);
  const percentage=invoice({
    lines:[{qty:1,rate:290,applyRetention:true},{qty:1,rate:55,applyRetention:false,lineType:'reimbursable'}],
  });
  assert.equal(invoiceWithholdingAmount(percentage),29);
  assert.equal(invoiceWithholdingAmount(invoice({retention:false})),0);
  assert.equal(invoiceWithholdingEntries([invoice({retention:false})]).length,0);
});

test('invoice-level rounding and changing the withheld percentage update the derived asset',()=>{
  const odd=invoice({lines:[{qty:1,rate:17.77}],retentionPct:10});
  assert.equal(invoiceWithholdingAmount(odd),1.78);
  assert.equal(invoiceWithholdingEntries([odd])[0].amount,1.78);
  assert.equal(invoiceWithholdingAmount({...odd,retentionPct:5}),.89);
});

test('report wires withheld-tax postings into its Asset 1350 ledger and date-bound Balance Sheet',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const start=app.indexOf('function ReportsView(');
  const end=app.indexOf('\nfunction ',start+20);
  const report=app.slice(start,end);
  assert.match(report,/invoiceWithholdingEntries\(invoices\)/);
  assert.match(report,/list\.push\(\.\.\.withholdingPostings\)/);
  assert.match(report,/INVOICE_WITHHOLDING_ACCOUNT/);
  assert.match(report,/const assetAccts = reportAccounts\.filter\(a => a\.type === 'Asset'\)/);
  assert.match(report,/postings\.filter\(p => p\.gl === gl && p\.date <= asOfDate\)/);
});
