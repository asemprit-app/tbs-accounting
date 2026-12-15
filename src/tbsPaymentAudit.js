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
export const PAYMENT_AUDIT_STATUS=['PENDING','VERIFIED','NEEDS_CORRECTION','HISTORICAL_PAID'];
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

// Operational payments are tied to the underlying payroll coverage or supplier
// invoice/service date, never to the month of a tax remittance.
const normalized=v=>str(v).toLowerCase().replace(/\s+/g,' ');
export function operationalPaymentRows({clientId='',payrollRuns=[],payrollLines=[],employees=[],services=[],certifications=[],today=puertoRicoToday()}={}){
 const rows=paymentAuditRows({clientId,payrollRuns,payrollLines,employees,services,certifications,today})
  .filter(r=>r.type!=='RETENTION').map(r=>{
   const line=r.type==='PAYROLL'?payrollLines.find(l=>str(l.id)===r.sourceId):null;
   const service=r.type==='SERVICES'?services.find(s=>str(s.id)===r.sourceId):null;
   const personKey=r.type==='PAYROLL'?str(line?.employeeId||line?.employee_id):normalized(r.person);
   const invoiceKey=normalized(r.invoiceNumber);
   const period=r.type==='PAYROLL'?r.coveragePeriod:r.sourceDate;
   const historical=r.status==='HISTORICAL_PAID';
   const recordedPaid=r.status==='VERIFIED'||historical;
   const changed=recordedPaid&&(money(r.cert?.source_amount)!==money(r.amount)||str(r.cert?.source_date)!==r.sourceDate);
   const paid=recordedPaid&&!changed&&(historical?r.sourceDate<=today:!!r.actualDate&&r.actualDate<=today);
   return {...r,personKey,invoiceKey,period,recordedPaid,paid,historical,
    state:paid?(historical?'HISTORICAL_PAID':'VERIFIED'):changed||r.status==='NEEDS_CORRECTION'||recordedPaid?'REVIEW':r.sourceDate>today?'UPCOMING':'PENDING',
    operationalAlerts:changed?['El importe o fecha cambió después de registrar el pago. No pagar nuevamente sin revisar.']:[]};
  });
 return rows.map(r=>{
   const peers=rows.filter(p=>p.key!==r.key&&p.type===r.type&&p.personKey&&p.personKey===r.personKey);
   const sameObligation=p=>r.type==='PAYROLL'?!!r.period&&p.period===r.period:
     r.invoiceKey?!!p.invoiceKey&&p.invoiceKey===r.invoiceKey:
     !p.invoiceKey&&p.sourceDate===r.sourceDate&&money(p.amount)===money(r.amount);
   const duplicates=peers.filter(sameObligation);
   const duplicatePaid=duplicates.filter(p=>p.recordedPaid);
   const prior=peers.filter(p=>!p.recordedPaid&&!sameObligation(p)&&p.sourceDate<r.sourceDate&&p.sourceDate<=today);
   const alerts=[...r.operationalAlerts];
   if(duplicatePaid.length)alerts.push('Posible pago duplicado: '+duplicatePaid.map(p=>p.period+' · '+(p.invoiceNumber?'factura '+p.invoiceNumber+' · ':'')+(p.historical?'histórico reconocido como pagado':'pagado '+(p.actualDate||'sin fecha'))).join('; '));
   else if(duplicates.length)alerts.push('Hay otro registro para el mismo período o factura. Verifica antes de pagar.');
   if(!r.recordedPaid&&prior.length)alerts.push('Hay '+prior.length+' registro(s) anterior(es) sin confirmación de pago; el más antiguo es '+prior.map(p=>p.sourceDate).sort()[0]+'.');
   if(r.sourceDate>today&&!r.recordedPaid)alerts.push('Este pago está programado para una fecha posterior a hoy.');
   return {...r,duplicates,duplicatePaid,prior,operationalAlerts:alerts};
 }).sort((a,b)=>a.sourceDate.localeCompare(b.sourceDate)||a.person.localeCompare(b.person,'es'));
}

export function operationalPaymentWarnings(rows,keys,paymentDate,today=puertoRicoToday()){
 const messages=[];
 for(const key of keys){
  const r=rows.find(x=>x.key===key);
  if(!r){messages.push('Registro no FINAL, sin importe pendiente o no disponible: '+key+'.');continue;}
  const detail=r.person+' · '+r.period+(r.invoiceNumber?' · factura '+r.invoiceNumber:'')+' · $'+r.amount.toFixed(2);
  messages.push(detail+(r.recordedPaid?' · YA REGISTRADO COMO PAGADO '+(r.historical?'(histórico, sin comprobante individual)':r.actualDate||''):' · sin confirmación de pago'));
  messages.push(...r.operationalAlerts);
  if(paymentDate&&paymentDate<r.sourceDate)messages.push('La fecha seleccionada es anterior a la fecha del registro: '+r.sourceDate+'.');
 }
 if(paymentDate>today)messages.push('La fecha del cheque es futura.');
 return [...new Set(messages)];
}
