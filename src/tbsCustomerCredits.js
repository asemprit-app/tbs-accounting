// Unapplied bank deposits belong to customers, not to invoice revenue.
// We keep one original bank transaction; invoice payments consume its credit.
// All currency calculations use integer cents.
export const CUSTOMER_CREDITS_GL='2295';
export const CUSTOMER_CREDITS_ACCOUNT={
 code:CUSTOMER_CREDITS_GL,name:'Customer Credits / Advances from Customers',
 type:'Liability',isCogs:false,
};
const moneyCents=value=>Math.round((Number(value)||0)*100);
const asMoney=value=>Math.round(value)/100;
const dateValue=value=>String(value||'');
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(dateValue(value));

export function creditDepositAllocations(transactions=[],invoices=[],asOf='') {
 const payments=new Map();
 for(const inv of invoices) {
  for(const p of (Array.isArray(inv.payments)?inv.payments:[])) {
   if(!p?.transactionId)continue;
   if(!payments.has(p.transactionId))payments.set(p.transactionId,[]);
   payments.get(p.transactionId).push({
    customer:String(inv.client||'').trim(),
    invoiceId:inv.id,
    invoiceNumber:inv.number,
    amountCents:moneyCents(p.amount),
    date:validDate(p.date)?p.date:inv.date,
   });
  }
 }
 return transactions.filter(t=>String(t.creditCustomer||'').trim()&&moneyCents(t.amount)>0
   &&validDate(t.date)&&(!asOf||t.date<=asOf))
  .map(t=>{
   const linked=(payments.get(t.id)||[]).filter(p=>
     !asOf || (p.date&&p.date<=asOf));
   const bankCents=moneyCents(t.amount);
   const appliedCents=linked.reduce((sum,p)=>sum+p.amountCents,0);
   const wrongCustomer=linked.some(p=>p.customer!==String(t.creditCustomer).trim());
   return {
    transactionId:t.id,customer:String(t.creditCustomer).trim(),
    date:t.date,depositAmount:asMoney(bankCents),
    applied:asMoney(appliedCents),
    available:asMoney(Math.max(0,bankCents-appliedCents)),
    rawRemainder:asMoney(bankCents-appliedCents),
    overAllocated:appliedCents>bankCents||wrongCustomer,
    payments:linked,
   };
  });
}
export function customerCreditBalances(transactions=[],invoices=[],asOf='') {
 const result={};
 for(const deposit of creditDepositAllocations(transactions,invoices,asOf)) {
  result[deposit.customer]=asMoney(moneyCents(result[deposit.customer]||0)
    +Math.max(0,moneyCents(deposit.rawRemainder)));
 }
 return result;
}
export function customerCreditLiabilityPostings(transactions=[],invoices=[]) {
 const rows=[];
 for(const deposit of creditDepositAllocations(transactions,invoices)) {
  rows.push({
   id:deposit.transactionId+'-customer-credit-deposit',
   date:deposit.date,gl:CUSTOMER_CREDITS_GL,
   amount:deposit.depositAmount,source:'Customer Advance',
   transactionId:deposit.transactionId,
   description:'Customer deposit — '+deposit.customer,
  });
  for(const p of deposit.payments){
   if(p.amountCents<=0)continue;
   rows.push({
    id:deposit.transactionId+'-customer-credit-application-'+p.invoiceId+'-'+rows.length,
    // A credit may be used on a later invoice, but never before the
    // bank deposit or before the invoice exists.
    date:[deposit.date,p.date].filter(validDate).sort().at(-1)||deposit.date,
    gl:CUSTOMER_CREDITS_GL,
    amount:asMoney(-p.amountCents),source:'Customer Credit Applied',
    transactionId:deposit.transactionId,
    description:'Credit applied — '+deposit.customer+' — Invoice '+(p.invoiceNumber||''),
   });
  }
 }
 return rows;
}
export function customerAllocationAmounts(available,amounts=[]) {
 const availableCents=moneyCents(available);
 let used=0,invalid=false;
 for(const amount of amounts){
  if(!Number.isFinite(Number(amount))||moneyCents(amount)<0)invalid=true;
  used+=moneyCents(amount);
 }
 return {
  total:asMoney(used),
  remainder:asMoney(availableCents-used),
  canSave:!invalid&&availableCents>0&&used>=0&&used<=availableCents,
  isCredit:!invalid&&used<availableCents,
 };
}
