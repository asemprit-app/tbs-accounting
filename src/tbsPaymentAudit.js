// Payment verification analysis is read-only. It never treats FINAL as proof
// of disbursement and never derives a statutory due date from the calendar.
// The taxable period for a paid payroll/service item is the actual payment
// month, not necessarily the payroll coverage or service-performance month.
const minor=n=>Math.round((Number(n)||0)*100);
const amount=n=>minor(n)/100;
const str=v=>String(v??'').trim();
const isoDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(str(v));
const periodOf=date=>isoDate(date)?date.slice(0,7):'';
const money=n=>minor(n)/100;
export const PAYMENT_AUDIT_TYPES=['PAYROLL','SERVICES','RETENTION'];
export const PAYMENT_AUDIT_STATUS=['PENDING','VERIFIED','NEEDS_CORRECTION'];
const runDate=run=>str(run.payDate||run.pay_date);
const providerType=s=>s.resourceType||s.resource_type||'service_provider';
const serviceDate=s=>str(s.date||s.service_date);
const supplier=s=>str(s.employeeName||s.employee_name)||'Suplidor sin identificar';
export function payrollNetPayment(l){
 return amount((Number(l.gross)||0)-(Number(l.federalIncomeTax??l.federal_income_tax)||0)
 -(Number(l.prIncomeTax??l.pr_income_tax)||0)
 -(Number(l.socialSecurity??l.social_security)||0)
 -(Number(l.medicare)||0)-(Number(l.sinot)||0)
 -(Number(l.otherDeductions??l.other_deductions)||0)
 +(Number(l.reimbursement)||0));
}
export function servicesNetPayment(s){
 const override=s.grossOverride??s.gross_override;
 const hasOverride=override!==null&&override!==undefined&&override!=='';
 const tips=(Number(s.tipsRaw??s.tips_raw)||0)*
  (1-(Number(s.tipsRetentionPct??s.tips_retention_pct)||0)/100);
 const gross=hasOverride?Number(override)||0:(Number(s.hours)||0)*(Number(s.payRate??s.pay_rate)||0)+tips;
 const ivuOverride=s.ivuAmountOverride??s.ivu_amount_override;
 const hasIvu=ivuOverride!==null&&ivuOverride!==undefined&&ivuOverride!=='';
 const ivu=providerType(s)==='employee'?0:
   (hasIvu?Number(ivuOverride)||0:amount(gross*(Number(s.ivuPct??s.ivu_pct)||0)/100));
 return amount(gross-(Number(s.retentionAmount??s.retention_amount)||0)+ivu+(Number(s.reimbursement)||0));
}
const monthDistance=(from,to)=>{
 const a=str(from).split('-').map(Number),b=str(to).split('-').map(Number);
 return b.length===2&&a.length===2&&(a[0]>0&&b[0]>0)?(b[0]-a[0])*12+b[1]-a[1]:0;
};
export function paymentAuditRows({
 clientId='',payrollRuns=[],payrollLines=[],employees=[],services=[],
 retentionPayments=[],certifications=[],assessments=[],today='',
}={}){
 const current=isoDate(today)?today:'9999-12-31';
 const map=new Map((certifications||[]).map(c=>[str(c.source_type)+'|'+str(c.source_id),c]));
 const people=new Map((employees||[]).map(e=>[str(e.id),str(e.name)]));
 const finalRuns=new Map((payrollRuns||[]).filter(r=>r.status==='FINAL'&&isoDate(runDate(r)))
  .map(r=>[str(r.id),r]));
 const rows=[];
 for(const line of payrollLines||[]){
  if(line.client_id&&clientId&&line.client_id!==clientId)continue;
  const run=finalRuns.get(str(line.payrollRunId||line.payroll_run_id));
  if(!run)continue;
  const value=payrollNetPayment(line);
  if(value<=0)continue;
  const id=str(line.id),scheduled=runDate(run),cert=map.get('PAYROLL|'+id)||null;
  const empId=str(line.employeeId||line.employee_id);
  rows.push({key:'PAYROLL|'+id,type:'PAYROLL',sourceId:id,
   person:people.get(empId)||('Empleado '+(empId||'sin identificar')),
   sourceDate:scheduled,sourcePeriod:periodOf(scheduled),
   coveragePeriod:[str(run.periodStart||run.period_start),str(run.periodEnd||run.period_end)].filter(Boolean).join(' a '),
   amount:value,invoiceNumber:'',cert,recordedTaxPeriod:'',
   actualDate:str(cert?.confirmed_paid_date),taxPeriod:str(cert?.tax_period),
   reference:str(cert?.reference),note:str(cert?.verification_note),status:str(cert?.verification_status)||'PENDING'});
 }
 for(const s of services||[]){
  if(s.client_id&&clientId&&s.client_id!==clientId)continue;
  if(s.status!=='FINAL'||!isoDate(serviceDate(s)))continue;
  const value=servicesNetPayment(s);
  if(value<=0)continue;
  const id=str(s.id),date=serviceDate(s),cert=map.get('SERVICES|'+id)||null;
  rows.push({key:'SERVICES|'+id,type:'SERVICES',sourceId:id,
   person:supplier(s),sourceDate:date,sourcePeriod:periodOf(date),coveragePeriod:'',
   amount:value,invoiceNumber:str(s.invoiceNumber||s.invoice_number),cert,
   recordedTaxPeriod:'',
   actualDate:str(cert?.confirmed_paid_date),taxPeriod:str(cert?.tax_period),
   reference:str(cert?.reference),note:str(cert?.verification_note),status:str(cert?.verification_status)||'PENDING'});
 }
 for(const p of retentionPayments||[]){
  if(p.client_id&&clientId&&p.client_id!==clientId)continue;
  if(!isoDate(p.paid_date))continue;
  rows.push({key:'RETENTION|'+p.id,type:'RETENTION',sourceId:str(p.id),
   person:str(p.category),sourceDate:str(p.paid_date),sourcePeriod:str(p.tax_period),
   coveragePeriod:'',amount:money(p.amount),invoiceNumber:'',cert:p,
   recordedTaxPeriod:str(p.tax_period),actualDate:str(p.paid_date),taxPeriod:str(p.tax_period),
   reference:str(p.verification_reference||p.reference),
   note:str(p.verification_note),status:str(p.verification_status)||'PENDING'});
 }
 const assessmentsByKey=new Map();
 for(const a of assessments||[]){
  if(!isoDate(a.due_date)||!str(a.tax_period))continue;
  const key=str(a.category)+'|'+str(a.tax_period);
  const dates=assessmentsByKey.get(key)||[];
  dates.push(str(a.due_date));
  assessmentsByKey.set(key,dates);
 }
 return rows.map(r=>{
  const alerts=[];
  const future=r.type==='RETENTION'?r.actualDate>current:
   r.type==='PAYROLL'?r.sourceDate>current:false;
  const stale=!!r.cert && r.type!=='RETENTION' && r.status==='VERIFIED' && (
   money(r.cert.source_amount)!==money(r.amount) ||
   str(r.cert.source_date)!==r.sourceDate
  );
  if(stale) alerts.push('El importe o la fecha del registro original cambió después de verificarlo.');
  if(r.type==='RETENTION'){
   if(r.actualDate>current)alerts.push('La fecha registrada del pago es futura.');
   if(r.recordedTaxPeriod>periodOf(r.actualDate))
    alerts.push('Período contributivo posterior al mes del pago: confirmar con el comprobante.');
   if(monthDistance(r.recordedTaxPeriod,periodOf(r.actualDate))>4)
    alerts.push('El pago se registró para un período anterior por más de cuatro meses. Revisar la aplicación.');
   if(!str(r.cert?.reference) && !str(r.cert?.verification_reference))
    alerts.push('Verificar número de confirmación y evidencia del pago.');
   const due=assessmentsByKey.get(r.person+'|'+r.recordedTaxPeriod)||[];
   if(due.length&&r.actualDate>due[0])
    alerts.push('Fecha de pago posterior al vencimiento registrado ('+due[0]+').');
  } else if(r.type==='PAYROLL'){
   if(future)alerts.push('Fecha de pago de Payroll futura; verificar después de realizar el desembolso.');
   if(r.actualDate && r.actualDate>current)alerts.push('La fecha del pago confirmado es futura.');
   if(r.actualDate && r.actualDate<str(r.coveragePeriod).split(' a ').at(-1) && r.coveragePeriod)
    alerts.push('Pago anterior al fin del período trabajado: comprobar si fue anticipo.');
   if(r.actualDate&&r.taxPeriod!==periodOf(r.actualDate))
    alerts.push('El período de retención no coincide con la fecha real del pago.');
  } else {
   if(r.sourceDate>current)alerts.push('Servicio FINAL con fecha futura; revisar origen.');
   if(r.actualDate && r.actualDate>current)alerts.push('La fecha del pago confirmado es futura.');
   if(r.actualDate && r.taxPeriod!==periodOf(r.actualDate))
    alerts.push('El período de retención no coincide con la fecha real del pago.');
   if(r.actualDate&&r.actualDate<r.sourceDate)
    alerts.push('Pago anterior a la fecha del servicio: revisar si fue anticipo.');
  }
  if(r.status==='NEEDS_CORRECTION')alerts.unshift('Marcado para corrección: '+(r.note||'sin motivo registrado'));
  if(!r.reference && r.type!=='RETENTION' && r.status==='VERIFIED')
    alerts.push('La certificación no tiene referencia.');
  const verified=r.status==='VERIFIED'&&!stale&&alerts.length===0;
  const upcoming=r.type==='PAYROLL'&&future&&!r.actualDate;
  let state=verified?'VERIFIED':r.status==='NEEDS_CORRECTION'||stale?'REVIEW':
    upcoming?'UPCOMING':alerts.length?'REVIEW':'PENDING';
  const note=verified?'Pago verificado con referencia y fecha.':
    upcoming?'Desembolso programado; aún no confirmado.':
    r.type==='SERVICES'?'Services FINAL no acredita por sí solo que el suplidor haya cobrado.':
    r.type==='PAYROLL'?'Payroll FINAL no acredita por sí solo el depósito al empleado.':
    'El pago consta como registrado, pero requiere confirmación y período revisado.';
  return {...r,alerts,state,verified,upcoming,description:note};
 }).sort((a,b)=>(a.state==='REVIEW'?-1:0)-(b.state==='REVIEW'?-1:0)||
  b.sourceDate.localeCompare(a.sourceDate)||a.person.localeCompare(b.person,'es'));
}
export const puertoRicoToday=()=>{
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'})
  .formatToParts(new Date());
 const get=type=>parts.find(p=>p.type===type)?.value||'';
 return get('year')+'-'+get('month')+'-'+get('day');
};
