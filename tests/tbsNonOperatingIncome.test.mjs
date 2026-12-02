import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  OTHER_INCOME_TYPE,OTHER_INCOME_ACCOUNT,OTHER_INCOME_ACCOUNT_CODE,
  isIncomeType,isOtherIncomeType,pnlWithOtherIncome,
} from '../src/tbsOtherIncome.js';
import {incomeThroughDate} from '../src/tbsBalanceSheetIncome.js';
import {monthlySalesSeries} from '../src/tbsExecutiveMonthlySales.js';
import {executiveMetrics,executiveNarrative} from '../src/tbsExecutiveReportRules.js';
import {presentFinancialReportRows,reportPrintRowStyle} from '../src/tbsFinancialReportPresentation.js';
import {cardAwareTransactionPostings} from '../src/tbsCardPaymentAccounting.js';

test('account 8000 is Other Income, not Revenue or an operating expense',()=>{
 assert.equal(OTHER_INCOME_ACCOUNT_CODE,'8000');
 assert.deepEqual(OTHER_INCOME_ACCOUNT,{
  code:'8000',name:'Non-Operating Income',type:'Other Income',isCogs:false,
 });
 assert.ok(isOtherIncomeType(OTHER_INCOME_TYPE));
 assert.ok(isIncomeType('Other Income'));
 assert.ok(isIncomeType('Revenue'));
 assert.equal(isOtherIncomeType('Revenue'),false);
 assert.equal(isIncomeType('Expense'),false);
});

test('Non-Operating Income appears after operational expenses but only affects net profit',()=>{
 assert.deepEqual(pnlWithOtherIncome({
  sales:50000,cogs:20000,operatingExpenses:18000,otherIncome:2500,
 }),{
  totalSales:50000,totalCogs:20000,totalOperatingExpenses:18000,
  totalOtherIncome:2500,grossProfit:30000,operatingIncome:12000,netIncome:14500,
 });
 const refund=pnlWithOtherIncome({sales:1000,operatingExpenses:250,otherIncome:-50});
 assert.equal(refund.totalSales,1000);
 assert.equal(refund.operatingIncome,750);
 assert.equal(refund.netIncome,700);
});

test('bank deposit posted as Other Income balances the Balance Sheet accumulated income, not sales',()=>{
 const accounts=[
  {code:'1010',type:'Asset',name:'BPPR Commercial'},
  {code:'4010',type:'Revenue',name:'Service Revenue'},
  OTHER_INCOME_ACCOUNT,
 ];
 const tx={id:'income1',date:'2026-05-11',description:'Interest income',
  sourceGL:'1010',gl:'8000',amount:2500,status:'MATCH'};
 const postings=cardAwareTransactionPostings([tx],accounts,new Map()).postings;
 const other=postings.filter(p=>p.gl==='8000');
 const asset=postings.filter(p=>p.gl==='1010');
 assert.equal(other.reduce((s,p)=>s+p.amount,0),2500);
 assert.equal(asset.reduce((s,p)=>s+p.amount,0),2500);
 const invoiceSubtotal=()=>0;
 assert.equal(incomeThroughDate(postings,accounts,[],invoiceSubtotal,'2026-05-31'),2500);
 assert.equal(incomeThroughDate(postings,accounts,[],invoiceSubtotal,'2026-04-30'),0);
});

test('period cutoff includes Other Income alongside ordinary Revenue and Expenses in retained earnings',()=>{
 const accounts=[
  {code:'4010',type:'Revenue'},
  {code:'5010',type:'Expense'},
  OTHER_INCOME_ACCOUNT,
 ];
 const rows=[
  {date:'2026-01-20',gl:'4010',amount:50000},
  {date:'2026-01-21',gl:'5010',amount:18000},
  {date:'2026-01-23',gl:'8000',amount:2500},
  {date:'2026-02-10',gl:'8000',amount:500},
 ];
 assert.equal(incomeThroughDate(rows,accounts,[],()=>0,'2026-01-31'),34500);
 assert.equal(incomeThroughDate(rows,accounts,[],()=>0,'2026-02-28'),35000);
});

test('executive metrics and monthly graph sales exclude Other Income, while net includes it',()=>{
 const metrics=executiveMetrics({
  revenue:50000,otherIncome:2500,expenses:38000,
  netIncome:14500,cogs:20000,hasCogs:true,cash:0,cashMovement:0,
 });
 assert.equal(metrics.revenue,50000);
 assert.equal(metrics.other_income,2500);
 assert.equal(metrics.net_income,14500);
 assert.equal(metrics.gross_margin,60);
 assert.equal(metrics.net_margin,29);
 const periods=monthlySalesSeries('2026-05-01','2026-06-30',(from)=>from.startsWith('2026-05')
  ?{revenue:50000,expenses:38000,otherIncome:2500,netIncome:14500,periodRecords:4}
  :{revenue:20000,expenses:15000,otherIncome:0,netIncome:5000,periodRecords:4});
 assert.deepEqual(periods.rows.map(x=>x.sales),[50000,20000]);
 assert.deepEqual(periods.rows.map(x=>x.otherIncome),[2500,0]);
 assert.deepEqual(periods.rows.map(x=>x.netIncome),[14500,5000]);
 assert.equal(periods.totalSales,70000);
 assert.equal(periods.totalOtherIncome,2500);
 assert.equal(periods.totalNet,19500);
 const narrative=executiveNarrative({
  revenue:50000,otherIncome:2500,expenses:38000,netIncome:14500,
  periodRecords:4,expenseRows:[],balanceDifference:0,
 },{},'general');
 assert.match(narrative.findings.join(' '),/otros ingresos no operacionales/i);
});

test('print and PDF presentation keep Other Income section after Operating Income',()=>{
 const rows=[
  ['4010','Service Revenue',50000],
  ['','Total Sales',50000],
  ['5010','Operating Expenses',18000],
  ['','Operating Expenses',18000],
  ['','Operating Income',32000],
  ['8000','Non-Operating Income',2500],
  ['','Total Non-Operating Income',2500],
  ['','Net Income',34500],
 ];
 const rendered=presentFinancialReportRows('pnl',rows);
 const indexOperating=rendered.findIndex(x=>x.cells[1]==='Operating Income');
 const indexOtherHeader=rendered.findIndex(x=>x.kind==='section'&&x.cells[1]==='Non-Operating Income');
 const indexOtherAccount=rendered.findIndex(x=>x.cells[0]==='8000');
 const indexNet=rendered.findIndex(x=>x.cells[1]==='Net Income');
 assert.ok(indexOtherHeader>indexOperating);
 assert.ok(indexOtherAccount>indexOtherHeader);
 assert.ok(indexNet>indexOtherAccount);
 assert.equal(reportPrintRowStyle('pnl',['','Total Non-Operating Income',2500]),'total');
 assert.equal(reportPrintRowStyle('pnl',['','Operating Income',32000]),'total');
});

test('Chart of Accounts, P&L, dashboard, executive Word/PDF wire the separate type',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/ACCOUNT_TYPE_ORDER = \['Asset', 'Liability', 'Equity', 'Revenue', 'Expense', OTHER_INCOME_TYPE\]/);
 assert.match(app,/const types = \['Asset', 'Liability', 'Equity', 'Revenue', 'Expense', OTHER_INCOME_TYPE\]/);
 assert.match(app,/const otherIncomeAccts = accounts.filter\(a => a.type === OTHER_INCOME_TYPE\)/);
 assert.match(app,/const totalOtherIncome = otherIncomeRows.reduce/);
 assert.match(app,/pnlWithOtherIncome\(\{/);
 assert.match(app,/Operating Income/);
 assert.match(app,/Total Non-Operating Income/);
 assert.match(app,/const otherIncomeMTD=txOtherIncomeMTD\+jeOtherIncomeMTD/);
 assert.match(app,/const netIncomeYTD = salesYTD \+ otherIncomeYTD - expensesYTD/);
 assert.match(app,/otherIncome:totalOtherIncome/);
 assert.match(app,/otherIncomeAccts\.reduce/);
 for(const path of ['tbsExecutiveReportPdf.js','tbsExecutiveReportWord.js','TBSMonthlySalesVisual.jsx']){
  const file=readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
  assert.match(file,/monthlyOtherIncomeTotal|totalOtherIncome/);
 }
});
