import React,{useEffect,useMemo,useState} from 'react';
import {supabase} from './supabaseClient';
import {paymentAuditRows,puertoRicoToday} from './tbsPaymentAudit.js';

const money=x=>Number(x||0).toLocaleString('en-US',{style:'currency',currency:'USD',
  minimumFractionDigits:2,maximumFractionDigits:2});
const field={border:'1px solid #CBD5E1',borderRadius:6,padding:'7px 9px',maxWidth:'100%',
  width:'100%',boxSizing:'border-box',background:'#fff'};
const btn={border:'1px solid #CBD5E1',borderRadius:6,padding:'7px 10px',
  background:'#fff',color:'#17365D',cursor:'pointer'};
const neutral={border:'1px solid #E2E8F0',padding:'12px 13px',borderRadius:8,background:'#F8FAFC'};
const labels={PAYROLL:'Payroll',SERVICES:'Services',RETENTION:'Pago de retenciones'};
const statusName={REVIEW:'Revisar',PENDING:'Sin certificar',VERIFIED:'Verificado',
  UPCOMING:'Programado'};
const readableDate=s=>s||'—';
const quote=s=>'"'+String(s??'').replace(/"/g,'""')+'"';
const minusMonths=(iso,n)=>{
  const d=new Date(iso+'T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth()-n);
  return d.toISOString().slice(0,10);
};
function defaultForm(row,today){
 const actual=row.actualDate || (row.type==='PAYROLL'&&row.sourceDate<=today?row.sourceDate:'');
 return {
  paidDate:actual,
  period:row.type==='RETENTION'?row.recordedTaxPeriod:actual.slice(0,7),
  reference:row.type==='RETENTION'
    ? (row.cert?.verification_reference||row.cert?.reference||'')
    : (row.cert?.reference||''),
  note:row.note||'',
 };
}

export default function TBSPaymentVerificationPanel({
  clientId,businessName='',scope='ALL',payrollRuns=[],payrollLines=[],
  employees=[],services=[],retentionPayments=[],assessments=[],
  onRetentionPaymentUpdated=null,initiallyOpen=true,
}){
 const [certifications,setCertifications]=useState([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [expanded,setExpanded]=useState(initiallyOpen);
 const [kind,setKind]=useState(scope);
 const [status,setStatus]=useState('ACTION');
 const [dateRange,setDateRange]=useState('3m');
 const [showLimit,setShowLimit]=useState(25);
 const [activeKey,setActiveKey]=useState('');
 const [form,setForm]=useState({paidDate:'',period:'',reference:'',note:''});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const today=puertoRicoToday();

 useEffect(()=>{
  let active=true;
  setLoading(true);setError('');setCertifications([]);
  setKind(scope);setDateRange('3m');setStatus('ACTION');setShowLimit(25);
  setActiveKey('');setMessage('');setExpanded(initiallyOpen);
  supabase.from('tbs_payment_certifications').select('*').eq('client_id',clientId)
    .then(({data,error:fetchError})=>{
      if(!active)return;
      setLoading(false);
      if(fetchError){setError(fetchError.message||'No se pudo obtener el control de pagos.');return;}
      setCertifications(data||[]);
    }).catch(e=>{if(active){setLoading(false);setError(e?.message||String(e));}});
  return ()=>{active=false;};
 },[clientId,scope,initiallyOpen]);

 const rows=useMemo(()=>paymentAuditRows({
  clientId,payrollRuns,payrollLines,employees,services,retentionPayments,
  certifications,assessments,today,
 }),[clientId,payrollRuns,payrollLines,employees,services,retentionPayments,certifications,assessments,today]);
 const scoped=rows.filter(row=>scope==='ALL'||row.type===scope);
 const actionCount=scoped.filter(row=>row.state==='REVIEW'||row.state==='PENDING').length;
 const verifiedCount=scoped.filter(row=>row.state==='VERIFIED').length;
 const upcomingCount=scoped.filter(row=>row.state==='UPCOMING').length;
 const visible=rows.filter(row=>
   (kind==='ALL'||row.type===kind) &&
   (status==='ALL'||status==='ACTION'&&(row.state==='REVIEW'||row.state==='PENDING')||
     status===row.state) &&
   (dateRange==='all'||row.sourceDate>=minusMonths(today,3))
 );
 const current=visible.find(r=>r.key===activeKey);
 const shown=visible.slice(0,showLimit);
 const selectedPeriod=String(form.period||'');
 const derivedMonth=String(form.paidDate||'').slice(0,7);

 function openRow(row){
  setActiveKey(row.key);
  setForm(defaultForm(row,today));
  setMessage('');
  setExpanded(true);
 }
 async function saveVerification(row,decision){
  if(busy)return;
  const isVerified=decision==='VERIFIED';
  const date=row.type==='RETENTION'?row.actualDate:String(form.paidDate||'');
  const period=row.type==='RETENTION'?row.recordedTaxPeriod:String(form.period||'');
  const reference=String(form.reference||'').trim();
  const note=String(form.note||'').trim();
  if(isVerified){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today){
    setMessage('No se puede certificar sin una fecha real de pago válida, igual o anterior a hoy.');return;
   }
   if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)){
    setMessage('Selecciona un período válido (YYYY-MM).');return;
   }
   if(row.type!=='RETENTION'&&period!==date.slice(0,7)){
    setMessage('En Payroll y Services, el período de retención debe ser el mes de la fecha real de pago.');return;
   }
   if(row.type==='RETENTION'&&period>date.slice(0,7)){
    setMessage('El período de la retención es posterior al pago. Corrige el período o documenta la excepción antes de certificar.');return;
   }
   if(!reference){setMessage('Incluye el número de confirmación, cheque, transferencia o evidencia.');return;}
   if(row.type!=='RETENTION' && row.sourceDate>today && !note){
    setMessage('El registro fuente tiene fecha futura. Documenta el motivo antes de verificar un pago.');return;
   }
  }else if(decision==='NEEDS_CORRECTION'&&!note){
   setMessage('Para marcar un problema, describe la discrepancia en Observaciones.');return;
  }
  if(!window.confirm((isVerified?'Certificar':'Marcar para corrección')+' · '+labels[row.type]+
    ' · '+row.person+' · '+money(row.amount)+' · fecha real '+(date||'sin confirmar')+
    ' · período '+(period||'sin establecer')+'?'))return;
  setBusy(true);setMessage('');
  try{
   let response;
   if(row.type==='RETENTION'){
    response=await supabase.from('retention_payments')
      .update({verification_status:decision,verification_reference:reference.slice(0,250),
        verification_note:note.slice(0,1000)})
      .eq('client_id',clientId).eq('id',row.sourceId).select('*').single();
    if(response.error)throw response.error;
    if(typeof onRetentionPaymentUpdated==='function')onRetentionPaymentUpdated(response.data);
   }else{
    const payload={
      client_id:clientId,source_type:row.type,source_id:row.sourceId,
      verification_status:decision,
      confirmed_paid_date:date||null,tax_period:period||null,
      reference:reference.slice(0,250),verification_note:note.slice(0,1000),
      source_amount:row.amount,source_date:row.sourceDate,
    };
    response=await supabase.from('tbs_payment_certifications').upsert(payload,{
      onConflict:'client_id,source_type,source_id',
    }).select('*').single();
    if(response.error)throw response.error;
    setCertifications(prev=>[...prev.filter(c=>
      !(c.source_type===row.type&&c.source_id===row.sourceId)),response.data]);
   }
   setMessage((decision==='VERIFIED'?'Certificación guardada.': 'Partida marcada para revisión.')+
    ' La documentación y el período quedan asociados al registro.');
   setActiveKey('');
  }catch(e){setMessage('No se pudo guardar la certificación: '+(e.message||String(e)));}
  finally{setBusy(false);}
 }

 function exportCsv(){
  const header=['Cliente','Origen','Beneficiario','Monto neto / pago','Fecha fuente','Fecha real de pago',
    'Período fiscal','Período laboral','Referencia factura','Estado','Alertas','Confirmación'];
  const data=visible.map(r=>[businessName||clientId,labels[r.type],r.person,
    r.amount.toFixed(2),r.sourceDate,r.actualDate,r.taxPeriod,r.coveragePeriod,
    r.invoiceNumber,statusName[r.state],r.alerts.join(' | '),r.reference]);
  const csv=[header,...data].map(line=>line.map(quote).join(',')).join('\r\n');
  const blob=new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;
  a.download='Control_Certificacion_Pagos_'+
    (businessName||clientId).replace(/[^a-z0-9_-]/gi,'_')+'.csv';
  document.body.appendChild(a);a.click();a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }

 return <section aria-label="Control de verificación de pagos" style={{border:'1px solid #CBD5E1',
  borderRadius:9,padding:16,background:'#fff',marginBottom:16}}>
  <div style={{display:'flex',alignItems:'start',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
   <div>
    <h3 style={{fontSize:17,margin:'0 0 5px'}}>Control de pagos · Fechas, períodos y certificación</h3>
    <p style={{fontSize:12,color:'#64748B',lineHeight:1.5,margin:'0 0 12px',maxWidth:820}}>
     La fecha de la nómina o del servicio no prueba el desembolso. Confirma la fecha real
     y la evidencia antes de certificar. En Payroll y Services se propone el mes del pago
     efectivo como período de retención; en remesas se valida el período contributivo declarado,
     que puede ser anterior al mes de pago.
    </p>
   </div>
   <div style={{display:'flex',gap:8,alignItems:'center'}}>
    <button type="button" style={btn} onClick={()=>setExpanded(v=>!v)}>
     {expanded?'Ocultar':'Abrir'} control
    </button>
    {expanded&&<button type="button" style={btn} onClick={exportCsv} disabled={!visible.length}>
      Exportar CSV
    </button>}
   </div>
  </div>
  {loading?<p style={{fontSize:12,color:'#64748B'}}>Cargando verificaciones de este cliente…</p>
  :error?<p role="alert" style={{fontSize:12,color:'#B91C1C'}}>No es posible certificar pagos:
    {error}</p>
  :<>
    <div style={{display:'flex',flexWrap:'wrap',gap:12,fontSize:12,color:'#475569',marginBottom:12}}>
      <strong>{actionCount} sin certificar o requieren revisión</strong>
      <span>{verifiedCount} verificados</span>
      <span>{upcomingCount} programados</span>
      <span>Fecha de control: {today} (Puerto Rico)</span>
    </div>
    {expanded&&<>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:10,marginBottom:12}}>
        <label style={{fontSize:12,color:'#475569'}}>Origen
          <select aria-label="Origen de pagos" style={field} value={kind}
            onChange={e=>{setKind(e.target.value);setShowLimit(25);}}>
            {scope==='ALL'&&<option value="ALL">Todos los pagos</option>}
            {(scope==='ALL'?['PAYROLL','SERVICES','RETENTION']:[scope])
              .map(x=><option value={x} key={x}>{labels[x]}</option>)}
          </select>
        </label>
        <label style={{fontSize:12,color:'#475569'}}>Estado
          <select aria-label="Estado de certificación" style={field} value={status}
            onChange={e=>{setStatus(e.target.value);setShowLimit(25);}}>
            <option value="ACTION">Pendientes / revisar</option>
            <option value="ALL">Todos</option>
            <option value="REVIEW">Revisar</option>
            <option value="PENDING">Sin certificar</option>
            <option value="VERIFIED">Verificados</option>
            <option value="UPCOMING">Programados</option>
          </select>
        </label>
        <label style={{fontSize:12,color:'#475569'}}>Fechas
          <select aria-label="Período de revisión de pagos" style={field} value={dateRange}
            onChange={e=>{setDateRange(e.target.value);setShowLimit(25);}}>
            <option value="3m">Últimos 3 meses</option>
            <option value="all">Todo el historial</option>
          </select>
        </label>
      </div>
      <p style={{fontSize:12,color:'#64748B',margin:'0 0 10px'}}>
       {visible.length} registro(s) en el filtro. Las advertencias son señales de revisión,
       no determinaciones automáticas de incumplimiento o de vencimiento legal.
      </p>
      <div style={{overflowX:'auto',border:'1px solid #E2E8F0',borderRadius:7,marginBottom:12}}>
       <table style={{width:'100%',minWidth:770,borderCollapse:'collapse',fontSize:12}}>
        <thead><tr style={{background:'#F1F5F9'}}>
          {['Origen','Beneficiario / Suplidor','Neto / Pago','Fecha fuente','Período aplicado','Estado','Revisión']
            .map(h=><th key={h} style={{textAlign:h==='Neto / Pago'?'right':'left',
              padding:9,borderBottom:'1px solid #CBD5E1'}}>{h}</th>)}
        </tr></thead>
        <tbody>{shown.map(r=><tr key={r.key}>
          <td style={{padding:8,borderBottom:'1px solid #E2E8F0'}}>{labels[r.type]}</td>
          <td style={{padding:8,borderBottom:'1px solid #E2E8F0'}}>
            <strong>{r.person}</strong>
            {r.invoiceNumber&&<div style={{color:'#64748B'}}>Factura {r.invoiceNumber}</div>}
          </td>
          <td style={{padding:8,textAlign:'right',borderBottom:'1px solid #E2E8F0',whiteSpace:'nowrap'}}>
            {money(r.amount)}</td>
          <td style={{padding:8,borderBottom:'1px solid #E2E8F0',whiteSpace:'nowrap'}}>
            {readableDate(r.sourceDate)}</td>
          <td style={{padding:8,borderBottom:'1px solid #E2E8F0'}}>
            {r.taxPeriod||r.sourcePeriod||'Por verificar'}
            {r.actualDate&&<div style={{color:'#64748B'}}>Pagado {r.actualDate}</div>}
          </td>
          <td style={{padding:8,borderBottom:'1px solid #E2E8F0'}}>
            <strong>{statusName[r.state]}</strong>
            {r.alerts.slice(0,2).map((a,i)=><div key={i}
              style={{color:'#9A3412',marginTop:4,maxWidth:285}}>{a}</div>)}
            {r.alerts.length>2&&<div>+{r.alerts.length-2} advertencia(s)</div>}
          </td>
          <td style={{padding:8,borderBottom:'1px solid #E2E8F0'}}>
            <button type="button" style={btn} onClick={()=>openRow(r)} disabled={busy}>
              {r.state==='VERIFIED'?'Ver evidencia':'Revisar / certificar'}
            </button>
          </td>
        </tr>)}</tbody>
       </table>
      </div>
      {visible.length===0&&<p style={{fontSize:12,color:'#64748B'}}>
        No hay pagos con estas condiciones. Selecciona Todo el historial o Todos los estados.</p>}
      {visible.length>showLimit&&<button style={btn} type="button"
        onClick={()=>setShowLimit(v=>v+25)}>Mostrar 25 adicionales</button>}
      {current&&<div style={{...neutral,marginTop:14}}>
        <h4 style={{fontSize:15,margin:'0 0 7px'}}>Revisión de pago · {current.person} · {money(current.amount)}</h4>
        <p style={{fontSize:12,color:'#475569',margin:'0 0 11px',lineHeight:1.55}}>
          {labels[current.type]} · Fecha del registro {current.sourceDate}.
          {current.coveragePeriod&&' Nómina '+current.coveragePeriod+'.'}
          {current.type==='SERVICES'&&' La fecha del servicio no confirma el pago.'}
        </p>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>
          <label style={{fontSize:12,color:'#475569',display:'grid',gap:4}}>
            Fecha real del pago
            <input type="date" style={field} max={today} value={form.paidDate}
              disabled={current.type==='RETENTION'||busy}
              onChange={e=>setForm(f=>({...f,paidDate:e.target.value,
                period:e.target.value.slice(0,7)}))}/>
          </label>
          <label style={{fontSize:12,color:'#475569',display:'grid',gap:4}}>
            Período de retención
            <input type="month" style={field} value={form.period}
              disabled={current.type==='RETENTION'||busy}
              onChange={e=>setForm(f=>({...f,period:e.target.value}))}/>
          </label>
          <label style={{fontSize:12,color:'#475569',display:'grid',gap:4}}>
            Confirmación / cheque / evidencia
            <input style={field} maxLength={250} value={form.reference}
              placeholder="N.º confirmación o documento" disabled={busy}
              onChange={e=>setForm(f=>({...f,reference:e.target.value}))}/>
          </label>
        </div>
        {current.type==='RETENTION'&&<p style={{fontSize:12,color:'#64748B',margin:'9px 0 5px'}}>
           Para cambiar la fecha o el período de una remesa, edita el pago original en Retenciones;
           esta certificación nunca lo modifica.
        </p>}
        <label style={{fontSize:12,color:'#475569',display:'grid',gap:4,marginTop:10}}>
          Observaciones / justificación de una excepción
          <textarea rows={2} maxLength={1000} style={{...field,resize:'vertical'}}
            value={form.note} disabled={busy} onChange={e=>setForm(f=>({...f,note:e.target.value}))}
            placeholder="Comprobante, diferencias de fecha, corrección pendiente…"/>
        </label>
        {current.alerts.length>0&&<div style={{fontSize:12,color:'#92400E',marginTop:10}}>
          {current.alerts.map((a,i)=><div key={i}>• {a}</div>)}
        </div>}
        <div style={{display:'flex',gap:8,marginTop:12,flexWrap:'wrap'}}>
          <button type="button" disabled={busy} style={{...btn,background:'#17365D',color:'#fff'}}
            onClick={()=>saveVerification(current,'VERIFIED')}>
            {busy?'Guardando…':'Certificar pago verificado'}
          </button>
          <button type="button" disabled={busy} style={btn}
            onClick={()=>saveVerification(current,'NEEDS_CORRECTION')}>
            Marcar para corrección
          </button>
          <button type="button" style={btn} disabled={busy} onClick={()=>setActiveKey('')}>Cerrar</button>
        </div>
      </div>}
      {message&&<p role="status" style={{fontSize:12,color:message.startsWith('No se')||
        message.startsWith('Corrige')?'#B91C1C':'#0F6E56',marginTop:10}}>{message}</p>}
    </>}
  </>}
 </section>;
}
