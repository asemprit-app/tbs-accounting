import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 pointsForPurchase,tierFor,nextTier,loyaltyLiability,liabilityDelta,proposeLoyaltyJournalEntry,lastDayOfMonth,
 normalizePhone,isValidPhone,maskPhone,tokenFromScan,codeFromScan,loyaltyErrorMessage,summaryCards,memberUrl,ticketUrl,
} from '../src/tbsLoyalty.js';
import {journalEntryBalance} from '../src/tbsJournalBalance.js';

test('points per amount and per visit match the database rule',()=>{
 assert.equal(pointsForPurchase({earn_mode:'per_amount',earn_rate:1},25.99),25);
 assert.equal(pointsForPurchase({earn_mode:'per_amount',earn_rate:2},12.5),25);
 assert.equal(pointsForPurchase({earn_mode:'per_amount',earn_rate:0.1},0.3),0);
 assert.equal(pointsForPurchase({earn_mode:'per_amount',earn_rate:1},-5),0);
 assert.equal(pointsForPurchase({earn_mode:'per_visit',earn_rate:20},0),20);
});
test('tiers resolve by lifetime points',()=>{
 const tiers=[{name:'Oro',min:800},{name:'Bronce',min:0},{name:'Plata',min:300}];
 assert.equal(tierFor(tiers,0),'Bronce');assert.equal(tierFor(tiers,300),'Plata');assert.equal(tierFor(tiers,5000),'Oro');
 assert.equal(nextTier(tiers,299).name,'Plata');assert.equal(nextTier(tiers,800),null);
});
test('phone helpers',()=>{
 assert.equal(normalizePhone('(787) 555-0101'),'7875550101');
 assert.ok(isValidPhone('787-555-0101'));assert.ok(!isValidPhone('12345'));
 assert.equal(maskPhone('7875550101'),'******0101');
});
test('liability and delta use exact cents',()=>{
 assert.equal(loyaltyLiability(5065,0.05),253.25);
 assert.equal(loyaltyLiability(3,0.1),0.3);
 assert.equal(liabilityDelta(253.25,100.1),153.15);
 assert.equal(liabilityDelta(0.3,0.1+0.2),0);
});
test('journal entry: liability increase debits expense and credits liability, balanced',()=>{
 const je=proposeLoyaltyJournalEntry({id:'je1',period:'2026-11',delta:153.15,liabilityGl:'2450',expenseGl:'6850',programName:'Pulso'});
 assert.equal(je.date,'2026-11-30');assert.equal(je.lines[0].gl,'6850');assert.equal(je.lines[0].debit,'153.15');
 assert.equal(je.lines[1].gl,'2450');assert.equal(je.lines[1].credit,'153.15');
 assert.ok(journalEntryBalance(je.lines).balanced);
});
test('journal entry: liability decrease reverses; no entry when nothing changed or accounts missing',()=>{
 const je=proposeLoyaltyJournalEntry({id:'je2',period:'2026-02',delta:-40,liabilityGl:'2450',expenseGl:'6850'});
 assert.equal(je.date,'2026-02-28');assert.equal(je.lines[0].gl,'2450');assert.equal(je.lines[0].debit,'40.00');assert.ok(journalEntryBalance(je.lines).balanced);
 assert.equal(proposeLoyaltyJournalEntry({id:'x',period:'2026-02',delta:0,liabilityGl:'1',expenseGl:'2'}),null);
 assert.equal(proposeLoyaltyJournalEntry({id:'x',period:'2026-02',delta:5,liabilityGl:'',expenseGl:'2'}),null);
 assert.equal(lastDayOfMonth('2028-02-01'),'2028-02-29');
});
test('scanner helpers extract tokens and receipt codes safely',()=>{
 const token='a'.repeat(64);
 assert.equal(tokenFromScan(memberUrl('https://x.app/',token)),token);
 assert.equal(tokenFromScan(token),token);assert.equal(tokenFromScan('hola'),'');
 assert.equal(codeFromScan(ticketUrl('https://x.app','abc123def456')),'ABC123DEF456');
 assert.equal(codeFromScan('<script>'),'');
});
test('database errors map to plain Spanish; unknown errors never leak details',()=>{
 assert.match(loyaltyErrorMessage({message:'TBLP:TICKET_ALREADY_CLAIMED'}),/ya fue reclamado/);
 assert.match(loyaltyErrorMessage({message:'duplicate key value violates unique constraint "x"'}),/No se pudo completar/);
});
test('summary cards show N/D instead of invented numbers',()=>{
 const cards=summaryCards({members_total:3,identified_pct:null,sales_base_source:'tickets'});
 assert.equal(cards.find(c=>c.key==='identified_pct').value,'N/D');
});

const sql=readFileSync(new URL('../supabase/migrations/20261218_tblp_loyalty_program.sql',import.meta.url),'utf8');
test('migration: every loyalty table has RLS, a staff policy and no anon access',()=>{
 for(const t of ['loyalty_programs','loyalty_rewards','loyalty_members','loyalty_devices','loyalty_tickets','loyalty_ledger','loyalty_period_closes'])
  assert.ok(sql.includes("'"+t+"'"),t+' is part of the RLS block');
 assert.match(sql,/enable row level security/);assert.match(sql,/tbs_is_staff\(\)/);
 assert.match(sql,/revoke all on public\.%I from public,anon,authenticated/);
 assert.doesNotMatch(sql,/grant [^;]*to anon[^;]*on public\.loyalty_[a-z_]+\s/i);
});
test('migration: every SECURITY DEFINER function pins search_path and is not executable by default',()=>{
 const defs=sql.split(/create or replace function/i).slice(1).filter(b=>/security definer/i.test(b.split('$$')[0]));
 assert.ok(defs.length>=12);
 for(const d of defs)assert.match(d.split('$$')[0],/set search_path=public/);
 assert.match(sql,/revoke all on function public\.%s from public,anon,authenticated/);
});
test('migration: tokens and keys are stored hashed; ledger enforces sign rules and scoping',()=>{
 assert.match(sql,/token_hash bytea not null unique/);assert.match(sql,/key_hash bytea not null unique/);
 assert.doesNotMatch(sql,/\btoken text\b/);
 assert.match(sql,/kind in \('earn','welcome'\) and points>0/);
 assert.match(sql,/foreign key \(member_id,program_id\)/);
});
test('public page uses RPC functions only, never tables',()=>{
 const page=readFileSync(new URL('../src/loyaltyPublic.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(page,/\.from\(/);assert.match(page,/\.rpc\(/);
});
test('Engine entry point: journal entries go through the app callback, not direct inserts',()=>{
 const screen=readFileSync(new URL('../src/TBSLoyalty.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(screen,/from\('journal_entries'\)/);assert.match(screen,/onPostJournalEntry\(entry\)/);
});

test('migration: member edits are limited to the owner account, logged, and not possible by direct table UPDATE',()=>{
 const edit=readFileSync(new URL('../supabase/migrations/20261219_tblp_member_edit.sql',import.meta.url),'utf8');
 assert.match(edit,/asemprit@twelvestrategies\.com/);
 assert.match(edit,/security definer set search_path=public/);
 assert.match(edit,/revoke update on public\.loyalty_members/);
 assert.match(edit,/revoke all on function public\.loyalty_staff_update_member\(uuid,text,text\) from public,anon,authenticated/);
 assert.doesNotMatch(edit,/grant execute on function public\.loyalty_staff_update_member\(uuid,text,text\) to[^;]*anon/);
 assert.match(edit,/insert into public\.loyalty_member_edits/);
 assert.equal(loyaltyErrorMessage({message:'TBLP:NOT_ALLOWED'}),'Solo la cuenta autorizada puede editar miembros.');
});

test('customer display migration: device-scoped, anon executable, 10 minute window', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261220_tblp_customer_display.sql', import.meta.url), 'utf8');
  assert.match(sql, /tbs_loyalty_device\(p_device_key\)/);
  assert.match(sql, /device_id=d\.id/);
  assert.match(sql, /interval '10 minutes'/);
  assert.match(sql, /grant execute on function public\.loyalty_cashier_latest_ticket\(text\) to anon,authenticated/);
});
