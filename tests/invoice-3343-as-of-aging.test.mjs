import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {invoicePaidAsOfDate} from '../src/tbsAccountsReceivable.js';

const bivona3343={
  number:'3343',client:"Bivona's Pizza Bar",date:'2026-06-09',paid:190,
  payments:[
    {date:'2026-07-10',amount:110},
    {date:'2026-10-23',amount:80}
  ]
};
const total=190;
const outstanding=cutoff => bivona3343.date<=cutoff
  ? Math.max(0,Math.round((total-invoicePaidAsOfDate(bivona3343,cutoff))*100)/100)
  : null;

test('Bivona Pizza Bar invoice 3343: the October payment must not change August receivables',()=>{
  assert.equal(invoicePaidAsOfDate(bivona3343,'2026-06-30'),0);
  assert.equal(outstanding('2026-06-30'),190);
  assert.equal(invoicePaidAsOfDate(bivona3343,'2026-08-31'),110);
  assert.equal(outstanding('2026-08-31'),80);
  assert.equal(outstanding('2026-10-22'),80);
  assert.equal(outstanding('2026-10-23'),0);
});

test('Invoices screen shows historical balance independently of current Paid status',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const start=app.indexOf('function InvoicesView(');
  const end=app.indexOf('\nfunction ',start+20);
  const view=app.slice(start,end);
  assert.match(view,/invoiceOutstandingAsOf\(inv, agingAsOf\)/);
  assert.match(view,/Balance as of \{agingAsOf\}/);
  assert.match(view,/Status \(current\)/);
  assert.match(view,/Outstanding now:/);
  assert.match(view,/Outstanding as of \{agingAsOf\}:/);
  assert.match(view,/agingBucket\(inv, agingAsOf\)/);
});
