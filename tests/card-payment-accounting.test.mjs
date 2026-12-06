import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cardAwareTransactionPostings,matchMirroredCardPayments,potentiallyUnmatchedCardTransfers,sourceBalanceMovement,categoryBalanceMovement} from '../src/tbsCardPaymentAccounting.js';
const accounts=[{code:'BANK',type:'Asset'},{code:'CARD',type:'Liability'},{code:'EXP',type:'Expense'},{code:'EQUITY',type:'Equity'},{code:'INCOME',type:'Revenue'},{code:'EQUIP',type:'Asset'}];
const sum=(postings,gl)=>postings.filter(p=>p.gl===gl).reduce((n,p)=>n+p.amount,0);
const bank=(id='bank')=>({id,date:'2026-09-24',description:'CC PAYMENT',sourceGL:'BANK',gl:'CARD',amount:-1000});
const card=(id='card')=>({id,date:'2026-09-26',description:'BANK PAYMENT',sourceGL:'CARD',gl:'BANK',amount:1000});

test('bank-only payment debits card liability and credits cash',()=>{
  const {postings,matches}=cardAwareTransactionPostings([bank()],accounts);
  assert.equal(matches.length,0);
  assert.equal(sum(postings,'BANK'),-1000);
  assert.equal(sum(postings,'CARD'),-1000);
});
test('card-only payment reduces card liability and credits bank asset',()=>{
  const {postings}=cardAwareTransactionPostings([card()],accounts);
  assert.equal(sum(postings,'BANK'),-1000);
  assert.equal(sum(postings,'CARD'),-1000);
});
test('two feed rows are one transfer, not two transfers, nor offsets',()=>{
  const {postings,matches}=cardAwareTransactionPostings([bank(),card()],accounts);
  assert.equal(matches.length,1);
  assert.equal(postings.length,4); // first feed + second feed + offset
  assert.equal(sum(postings,'BANK'),-1000);
  assert.equal(sum(postings,'CARD'),-1000);
  assert.equal(sum(postings,'EXP'),0);
  const asOf = postings.filter(p => p.date <= '2026-09-24');
  assert.equal(sum(asOf,'BANK'),-1000);
  assert.equal(sum(asOf,'CARD'),-1000);
});
test('legacy card self-category pairs with bank feed and is not double counted',()=>{
  const self={...card(),gl:'CARD'};
  const {postings,matches}=cardAwareTransactionPostings([bank(),self],accounts);
  assert.equal(matches.length,1);
  assert.equal(postings.length,4);
  assert.equal(sum(postings,'CARD'),-1000);
});
test('card charge increases debt and expense; opposite signs on card payment',()=>{
  const charge={id:'charge',date:'2026-09-25',sourceGL:'CARD',gl:'EXP',amount:-200};
  const {postings}=cardAwareTransactionPostings([charge],accounts);
  assert.equal(sum(postings,'CARD'),200);
  assert.equal(sum(postings,'EXP'),200);
});
test('buying a balance-sheet asset from bank increases asset, decreases cash',()=>{
  const purchase={id:'equip',date:'2026-09-25',sourceGL:'BANK',gl:'EQUIP',amount:-300};
  const {postings}=cardAwareTransactionPostings([purchase],accounts);
  assert.equal(sum(postings,'BANK'),-300);
  assert.equal(sum(postings,'EQUIP'),300);
});
test('bank withdrawal to repay shareholder equity decreases equity and cash',()=>{
  const t={id:'draw',date:'2026-09-25',sourceGL:'BANK',gl:'EQUITY',amount:-100};
  const {postings}=cardAwareTransactionPostings([t],accounts);
  assert.equal(sum(postings,'BANK'),-100);
  assert.equal(sum(postings,'EQUITY'),-100);
});
test('same amount paid twice with ambiguous pairs is not automatically matched',()=>{
  const b1=bank('b1'), b2=bank('b2'), c=card('c');
  assert.equal(matchMirroredCardPayments([b1,b2,c],accounts).length,0);
});
test('mirror matching needs both accounts and nearby dates',()=>{
  assert.equal(matchMirroredCardPayments([bank(),{...card(),date:'2026-10-12'}],accounts).length,0);
  assert.equal(matchMirroredCardPayments([bank(),{...card(),gl:'EXP'}],accounts).length,0);
});
test('category pointing to same source never reverses bank/card movement',()=>{
  const {postings}=cardAwareTransactionPostings([{...card(),gl:'CARD'}],accounts);
  assert.equal(postings.length,1);
  assert.equal(sum(postings,'CARD'),-1000);
});
test('source-liability sign aligns with bank reconciliation sourceAccountAmount',()=>{
  const byCode=new Map(accounts.map(a=>[a.code,a]));
  assert.equal(sourceBalanceMovement(card(),byCode),-1000);
  assert.equal(categoryBalanceMovement(card(),byCode),-1000);
});

test('same-day reciprocal feeds do not double count and produce only two legs', () => {
  const b=bank();
  const c={...card(),date:b.date};
  const {postings,matches}=cardAwareTransactionPostings([b,c],accounts);
  assert.equal(matches.length,1);
  assert.equal(postings.length,2);
  assert.equal(sum(postings,'BANK'),-1000);
  assert.equal(sum(postings,'CARD'),-1000);
});
test('card-side feed can precede bank-side feed without temporary report imbalance',()=>{
  const b=bank();
  const c={...card(),date:'2026-09-22'};
  const {postings}=cardAwareTransactionPostings([b,c],accounts);
  const beforeBank=postings.filter(p=>p.date< b.date);
  assert.equal(sum(beforeBank,'BANK'),-1000);
  assert.equal(sum(beforeBank,'CARD'),-1000);
  assert.equal(sum(postings,'BANK'),-1000);
  assert.equal(sum(postings,'CARD'),-1000);
});
test('card self-coded payment before bank feed keeps ending liability correct',()=>{
  const b=bank();
  const c={...card(),date:'2026-09-22',gl:'CARD'};
  const {postings}=cardAwareTransactionPostings([b,c],accounts);
  assert.equal(sum(postings,'BANK'),-1000);
  assert.equal(sum(postings,'CARD'),-1000);
});

test('misclassified counterpart is flagged for human review, never silently reclassified',()=>{
  const b={...bank(),gl:'EQUITY'}, c=card();
  const {postings,matches}=cardAwareTransactionPostings([b,c],accounts);
  assert.equal(matches.length,0);
  assert.equal(potentiallyUnmatchedCardTransfers([b,c],accounts).length,1);
  assert.equal(sum(postings,'EQUITY'),-1000); // leave user classification unchanged
});
test('paired card payment is not reported as needing review',()=>{
  assert.equal(potentiallyUnmatchedCardTransfers([bank(),card()],accounts).length,0);
});

test('Panda-like positive card purchases and negative card payments keep statement signs',()=>{
  const signs=new Map([['CARD',1]]);
  const charge={id:'new-charge',date:'2026-09-01',sourceGL:'CARD',gl:'EXP',amount:154.70};
  const payment={id:'card-payment',date:'2026-09-08',sourceGL:'CARD',gl:'BANK',amount:-1189.82};
  const withdrawal={id:'bank-payment',date:'2026-09-09',sourceGL:'BANK',gl:'CARD',amount:-1189.82};
  const {postings,matches}=cardAwareTransactionPostings([charge,payment,withdrawal],accounts,signs);
  assert.equal(matches.length,1);
  assert.equal(sum(postings,'CARD'),154.70-1189.82);
  assert.equal(sum(postings,'EXP'),154.70);
  assert.equal(sum(postings,'BANK'),-1189.82);
});
test('Panda like card payment kept to one ledger movement with two statement dates',()=>{
  const signs=new Map([['CARD',1]]);
  const withdrawal={id:'b',date:'2026-09-09',sourceGL:'BANK',gl:'CARD',amount:-1189.82};
  const receipt={id:'c',date:'2026-09-08',sourceGL:'CARD',gl:'BANK',amount:-1189.82};
  const {postings,matches}=cardAwareTransactionPostings([withdrawal,receipt],accounts,signs);
  assert.equal(matches.length,1);
  assert.equal(sum(postings,'BANK'),-1189.82);
  assert.equal(sum(postings,'CARD'),-1189.82);
});

test('NSM approved bank/card reconciliation survives miscategorized Aug $10,000 mirror',()=>{
 const chart=[{code:'1010',type:'Asset'},{code:'2020',type:'Liability'},{code:'3410',type:'Equity'}];
 const bankSide={id:'nsm-bank-aug',date:'2026-08-05',description:'TELEPAGO VISA BANCO POPULAR',sourceGL:'1010',gl:'3410',amount:-10000};
 const cardSide={id:'nsm-card-aug',date:'2026-08-05',description:'SU TELEPAGO ... GRACIAS',sourceGL:'2020',gl:'1010',amount:10000};
 const {postings,matches}=cardAwareTransactionPostings([bankSide,cardSide],chart);
 assert.equal(matches.length,1);
 assert.equal(potentiallyUnmatchedCardTransfers([bankSide,cardSide],chart).length,0);
 assert.equal(sum(postings,'1010'),-10000);
 assert.equal(sum(postings,'2020'),-10000);
 assert.equal(sum(postings,'3410'),0);
});
test('NSM historical mirrored card feeds routed through wrong third account still count once',()=>{
 const chart=[{code:'1010',type:'Asset'},{code:'2020',type:'Liability'},{code:'2010',type:'Liability'}];
 const b={id:'b',date:'2026-03-10',description:'TELEPAGO VISA BANCO POPULAR',sourceGL:'1010',gl:'2010',amount:-7170.68};
 const c={id:'c',date:'2026-03-10',description:'SU TELEPAGO ... GRACIAS',sourceGL:'2020',gl:'2010',amount:7170.68};
 const {postings,matches}=cardAwareTransactionPostings([b,c],chart);
 assert.equal(matches.length,1);
 assert.equal(sum(postings,'1010'),-7170.68);
 assert.equal(sum(postings,'2020'),-7170.68);
 assert.equal(sum(postings,'2010'),0);
});
test('matching mislabeled card payments requires explicit nearby-date evidence and uniqueness',()=>{
 const chart=[{code:'1010',type:'Asset'},{code:'2020',type:'Liability'},{code:'3410',type:'Equity'}];
 const b={id:'b',date:'2026-08-05',description:'TELEPAGO VISA BANCO POPULAR',sourceGL:'1010',gl:'3410',amount:-10000};
 const c={id:'c',date:'2026-08-05',description:'SU TELEPAGO ... GRACIAS',sourceGL:'2020',gl:'1010',amount:10000};
 assert.equal(matchMirroredCardPayments([b,{...c,date:'2026-08-06'}],chart).length,1);
 assert.equal(matchMirroredCardPayments([b,{...c,date:'2026-08-12'}],chart).length,0);
 assert.equal(matchMirroredCardPayments([{...b,description:'Unrelated expense'},c],chart).length,0);
 assert.equal(matchMirroredCardPayments([b,{...c,id:'c1'},{...c,id:'c2'}],chart).length,0);
});

test('TBS 1010 card feeds avoid duplicate cash while retaining unsupported payments for review',()=>{
 const chart=[{code:'1010',type:'Asset'},{code:'2020',type:'Liability'},{code:'2021',type:'Liability'},{code:'2022',type:'Liability'},{code:'2023',type:'Liability'}];
 const rows=[
  {id:'b-jan07',date:'2026-01-07',sourceGL:'1010',gl:'2020',amount:-1500,description:'Created Transfer: Payment Thank You-Mobile'},
  {id:'c-jan07',date:'2026-01-07',sourceGL:'2021',gl:'1010',amount:1500,description:'Payment Thank You-Mobile'},
  {id:'b-jan09',date:'2026-01-09',sourceGL:'1010',gl:'2020',amount:-2541.08,description:'EFT PMT CHASE CREDIT CRD EPAY XXXXXXXXXXX1597'},
  {id:'c-jan08',date:'2026-01-08',sourceGL:'2021',gl:'1010',amount:2541.08,description:'Payment Thank You-Mobile'},
  {id:'b-nov16',date:'2026-11-16',sourceGL:'1010',gl:'2022',amount:-122.95,description:'EFT PMT CAPITAL ONE ONLINE PMT XXXXXXXXXXX4E07'},
  {id:'c-nov13',date:'2026-11-13',sourceGL:'2023',gl:'1010',amount:122.95,description:'CAPITAL ONE ONLINE PYMT'},
  {id:'c-unmatched',date:'2026-11-17',sourceGL:'2020',gl:'1010',amount:273.34,description:'Payment Thank You - Web'},
 ];
 const {postings,matches}=cardAwareTransactionPostings(rows,chart);
 assert.equal(matches.length,3);
 const expectedBank=-1500-2541.08-122.95;
 assert.ok(Math.abs(sum(postings,'1010')-(expectedBank-273.34))<0.005);
 assert.equal(postings.some(p=>p.transactionId==='c-unmatched'&&p.gl==='1010'),true,'unmatched category must remain visible for correction, not fabricated away');
});
