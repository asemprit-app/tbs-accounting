import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 CUSTOMER_CREDITS_GL,CUSTOMER_CREDITS_ACCOUNT,creditDepositAllocations,
 customerCreditBalances,customerCreditLiabilityPostings,customerAllocationAmounts,
} from '../src/tbsCustomerCredits.js';
import {invoiceReceivableEntries,arBankCategoryPosting} from '../src/tbsAccountsReceivable.js';
const bank={id:'deposit-1',date:'2026-01-15',amount:1200,sourceGL:'1010',gl:'1100',status:'MATCH',creditCustomer:'ACME'};
const invoice={id:'inv-1',number:'INV-001',client:'ACME',date:'2026-01-10',paid:1000,
 payments:[{id:'p1',amount:1000,date:'2026-01-15',transactionId:bank.id}],
};
const invoiceTotal=i=>i.id==='inv-1'?1000:30;
const ledger=(rows,gl,asOf)=>Math.round(rows.filter(p=>p.gl===gl&&(!asOf||p.date<=asOf))
 .reduce((sum,p)=>sum+(Number(p.amount)||0),0)*100)/100;

test('overpayment of 1200 applies 1000 and retains 200 for ACME',()=>{
 const summary=creditDepositAllocations([bank],[invoice]);
 assert.equal(summary.length,1);
 assert.equal(summary[0].depositAmount,1200);
 assert.equal(summary[0].applied,1000);
 assert.equal(summary[0].available,200);
 assert.equal(summary[0].customer,'ACME');
 assert.deepEqual(customerCreditBalances([bank],[invoice]),{ACME:200});
 assert.equal(arBankCategoryPosting(bank,'1100',new Set([bank.id])),null);
 assert.equal(CUSTOMER_CREDITS_ACCOUNT.type,'Liability');
});
test('retained credit is a liability, bank deposit is not duplicated as income or AR',()=>{
 const entries=customerCreditLiabilityPostings([bank],[invoice]);
 assert.equal(entries.length,2);
 assert.equal(ledger(entries,CUSTOMER_CREDITS_GL),200);
 const ar=invoiceReceivableEntries([invoice],invoiceTotal,'1100');
 assert.equal(ledger(ar,'1100'),0);
 assert.equal(ledger(entries,'4010'),0);
 assert.equal(arBankCategoryPosting({...bank,gl:'1100'},'1100',new Set()),null);
});
test('future invoice consumes 150? limit to available and leave 180 after applying 20',()=>{
 assert.deepEqual(customerAllocationAmounts(200,[20]),{total:20,remainder:180,canSave:true,isCredit:true});
 assert.equal(customerAllocationAmounts(200,[250]).canSave,false);
 assert.equal(customerAllocationAmounts(200,[-1]).canSave,false);
 assert.equal(customerAllocationAmounts(200,[NaN]).canSave,false);
 assert.equal(customerAllocationAmounts(200,[]).canSave,true);
});
test('future invoice application reverses the customer liability without any new bank entry',()=>{
 const second={id:'inv-2',client:'ACME',number:'INV-002',date:'2026-02-01',paid:20,
  payments:[{id:'p2',amount:20,date:'2026-02-18',transactionId:bank.id}]};
 const invoices=[invoice,second];
 const entries=customerCreditLiabilityPostings([bank],invoices);
 assert.equal(entries.filter(x=>x.source==='Customer Advance').length,1);
 assert.equal(ledger(entries,CUSTOMER_CREDITS_GL,'2026-01-31'),200);
 assert.equal(ledger(entries,CUSTOMER_CREDITS_GL,'2026-02-17'),200);
 assert.equal(ledger(entries,CUSTOMER_CREDITS_GL,'2026-02-18'),180);
 assert.deepEqual(customerCreditBalances([bank],invoices,'2026-01-31'),{ACME:200});
 assert.deepEqual(customerCreditBalances([bank],invoices,'2026-02-28'),{ACME:180});
});
test('full credit applied later leaves zero liability and preserves as-of history',()=>{
 const second={id:'inv-2',client:'ACME',number:'INV-002',date:'2026-02-01',paid:200,
  payments:[{id:'p2',amount:200,date:'2026-02-18',transactionId:bank.id}]};
 const entries=customerCreditLiabilityPostings([bank],[invoice,second]);
 assert.equal(ledger(entries,CUSTOMER_CREDITS_GL,'2026-01-31'),200);
 assert.equal(ledger(entries,CUSTOMER_CREDITS_GL,'2026-02-28'),0);
 assert.equal(creditDepositAllocations([bank],[invoice,second])[0].available,0);
});
test('customer credit with no open invoices is preserved and can be tracked',()=>{
 const summary=creditDepositAllocations([bank],[]);
 assert.equal(summary[0].available,1200);
 assert.deepEqual(customerCreditBalances([bank],[]),{ACME:1200});
 assert.equal(ledger(customerCreditLiabilityPostings([bank],[]),CUSTOMER_CREDITS_GL),1200);
});
test('deleting the linked invoice restores the entire credit, not lost cash or revenue',()=>{
 assert.equal(customerCreditBalances([bank],[invoice]).ACME,200);
 assert.equal(customerCreditBalances([bank],[]).ACME,1200);
});
test('credits never cross customer deposits and remain isolated by source transaction',()=>{
 const second={...bank,id:'deposit-2',creditCustomer:'OTHER',amount:500};
 assert.deepEqual(customerCreditBalances([bank,second],[invoice]),{ACME:200,OTHER:500});
});
test('a deposit with no credit owner keeps legacy AR category behavior',()=>{
 const unowned={...bank,creditCustomer:''};
 assert.equal(creditDepositAllocations([unowned],[invoice]).length,0);
 assert.equal(arBankCategoryPosting(unowned,'1100',new Set()),-1200);
});
test('application only accepts cents within deposited amount',()=>{
 assert.deepEqual(customerAllocationAmounts(1200,[1000,200]),{total:1200,remainder:0,canSave:true,isCredit:false});
 assert.deepEqual(customerAllocationAmounts(1200,[1000.01]),{total:1000.01,remainder:199.99,canSave:true,isCredit:true});
 assert.equal(customerAllocationAmounts(1200,[1200.01]).canSave,false);
});
test('client-side wiring persists credit customer, blocks full allocation rule and shows customer credit',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/credit_customer: t\.creditCustomer/);
 assert.match(app,/creditCustomer: row\.credit_customer/);
 assert.match(app,/customerCreditLiabilityPostings\(transactions,invoices\)/);
 assert.match(app,/customerCreditBalances\(transactions,invoices,to\)/);
 assert.match(app,/Customer credit as of/);
 assert.match(app,/Allocate & save credit/);
 assert.match(app,/Save customer credit/);
 assert.match(app,/creditCustomer:customer,gl:arGL,status:'MATCH'/);
 assert.doesNotMatch(app,/Allocate exactly \$\{money\(available\)\}/);
});
