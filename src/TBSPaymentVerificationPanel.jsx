import React,{useEffect,useMemo,useState} from 'react';
import {supabase} from './supabaseClient';
import {operationalPaymentRows,operationalPaymentWarnings,puertoRicoToday} from './tbsPaymentAudit.js';

const money=x=>Number(x||0).toLocaleString('en-US',{style:'currency',currency:'USD'});
const field={border:'1px solid #CBD5E1',borderRadius:6,padding:'7px 9px',maxWidth:'100%',width:'100%',boxSizing:'border-box',background:'#fff'};
const btn={border:'1px solid #CBD5E1',borderRadius:6,padding:'7px 10px',background:'#fff',color:'#17365D',cursor:'pointer'};
const statusName={REVIEW:'Revisar',PENDING:'Sin confirmar',VERIFIED:'Pagado',HISTORICAL_PAID:'Pagado (histórico)',UPCOMING:'Programado'};
export async function loadOperationalPaymentCertifications(clientId,scope){
 const rows=[];
 const size=500;
 for(let offset=0;;offset+=size){
  const {data,error}=await supabase.from('tbs_payment_certifications').select('*').eq('client_id',clientId).eq('source_type',scope).order('id').range(offset,offset+size-1);
  if(error)throw error;
  rows.push(...(data||[]));
  if(!data||data.length<size)return rows;
 }
}
// Check immediately before printing, not when opening a potentially stale modal.
export async function confirmOperationalCheck({clientId,scope,keys,paymentDate,payrollRuns=[],payrollLines=[],employees=[],services=[]}){
 try{
  const certifications=await loadOperationalPaymentCertifications(clientId,scope);
  const rows=operationalPaymentRows({clientId,payrollRuns,payrollLines,employees,services,certifications});
  const warnings=operationalPaymentWarnings(rows,keys,paymentDate);
  return window.confirm('Control de pagos · Confirma el período o factura antes de emitir el cheque.\n\n'+warnings.join('\n')+
    '\n\nSi ya se pagó, cancela para evitar duplicidad. Imprimir no marca el registro como pagado. ¿Continuar?');
 }catch(e){window.alert('No se pudo comprobar el historial de pagos. No se imprimió el cheque. '+(e.message||String(e)));return false;}
}

export default function TBSPaymentVerificationPanel({clientId,businessName='',scope,payrollRuns=[],payrollLines=[],employees=[],services=[],initiallyOpen=false}){
 const [certifications,setCertifications]=useState([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [expanded,setExpanded]=useState(initiallyOpen);
 const [status,setStatus]=useState('ACTION');
 const [query,setQuery]=useState('');
 const [limit,setLimit]=useState(25);
 const [activeKey,setActiveKey]=useState('');
 const [form,setForm]=useState({paidDate:'',reference:'',note:''});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const today=puertoRicoToday();
 const input={clientId,payrollRuns,payrollLines,employees,services,today};
 const rows=useMemo(()=>operationalPaymentRows({...input,certifications}).filter(r=>r.type===scope),
 [clientId,scope,payrollRuns,payrollLines,employees,services,certifications,today]);
 useEffect(()=>{
  let live=true;setLoading(true);setError('');setCertifications([]);setActiveKey('');setMessage('');
  loadOperationalPaymentCertifications(clientId,scope).then(data=>{if(live)setCertifications(data);})
  .catch(e=>{if(live)setError(e.message||String(e));}).finally(()=>{if(live)setLoading(false);});
  return ()=>{live=false;};
 },[clientId,scope]);
 const due=rows.filter(r=>!r.recordedPaid&&r.sourceDate<=today);
 const paid=rows.filter(r=>r.paid);
 const visible=rows.filter(r=>(status==='ALL'||status==='ACTION'&&(!r.paid&&r.sourceDate<=today||r.state==='REVIEW')||status==='VERIFIED'&&r.state==='HISTORICAL_PAID'||r.state===status)&&
  (r.person+' '+r.period+' '+r.invoiceNumber).toLowerCase().includes(query.trim().toLowerCase()));
 const current=rows.find(r=>r.key===activeKey);
 function open(r){
  setActiveKey(r.key);setForm({paidDate:r.actualDate||today,reference:r.reference||'',note:r.note||''});setMessage('');
 }
 async function save(r){
  if(busy||r.recordedPaid)return;
  const date=form.paidDate,reference=form.reference.trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today){setMessage('Selecciona la fecha real del pago, no posterior a hoy.');return;}
  if(!reference){setMessage('Indica el número de cheque, transferencia o referencia del pago.');return;}
  setBusy(true);setMessage('');
  try{
   const latest=await loadOperationalPaymentCertifications(clientId,scope);
   setCertifications(latest);
   const fresh=operationalPaymentRows({...input,certifications:latest});
   const row=fresh.find(x=>x.key===r.key);
   if(!row||row.recordedPaid){setMessage('Este registro ya figura pagado o dejó de estar disponible. No se creó otro pago.');return;}
   if(row.duplicatePaid.length){setMessage('Posible duplicado: ya existe un pago confirmado para el mismo período o factura. Revisa antes de continuar.');return;}
   const warnings=operationalPaymentWarnings(fresh,[row.key],date,today);
   if(!window.confirm('¿Confirmas que el pago realmente se realizó?\n\n'+warnings.join('\n')+'\nFecha real: '+date+'\nReferencia: '+reference+'\n\nSolo se registra la confirmación; no se emite un pago.'))return;
   const payload={client_id:clientId,source_type:row.type,source_id:row.sourceId,verification_status:'VERIFIED',
    confirmed_paid_date:date,tax_period:date.slice(0,7),reference:reference.slice(0,250),verification_note:form.note.trim().slice(0,1000),source_amount:row.amount,source_date:row.sourceDate};
   // Never overwrite a confirmed payment. Existing unconfirmed records may be updated.
   const old=latest.find(x=>x.source_id===row.sourceId);
   const result=old?await supabase.from('tbs_payment_certifications').update(payload)
     .eq('client_id',clientId).eq('source_type',scope).eq('source_id',row.sourceId).neq('verification_status','VERIFIED').select('*').single():
     await supabase.from('tbs_payment_certifications').insert(payload).select('*').single();
   if(result.error)throw result.error;
   setCertifications(prev=>[...prev.filter(c=>c.source_id!==row.sourceId),result.data]);
   setActiveKey('');setMessage('Pago confirmado. El registro queda identificado como pagado.');
  }catch(e){setMessage('No se pudo confirmar: '+(e.message||String(e)));}
  finally{setBusy(false);}
 }
 return <section aria-label="Control de pagos pendientes" style={{border:'1px solid #CBD5E1',borderRadius:9,padding:14,background:'#fff',marginBottom:16}}>
  <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'start',flexWrap:'wrap'}}>
   <div><h3 style={{fontSize:16,margin:'0 0 5px'}}>Control de pagos pendientes</h3>
    <div style={{fontSize:12,color:'#475569'}}>Confirma el {scope==='PAYROLL'?'período trabajado':'servicio o factura'} antes de pagar. FINAL no significa pagado.</div></div>
   <button type="button" style={btn} onClick={()=>setExpanded(v=>!v)}>{expanded?'Ocultar':'Ver pagos'}</button>
  </div>
  {loading?<p>Cargando historial…</p>:error?<p role="alert" style={{color:'#B91C1C'}}>No se pudo verificar el historial: {error}</p>:<>
   <div style={{display:'flex',gap:14,flexWrap:'wrap',fontSize:12,marginTop:10}}>
    <strong style={{color:'#92400E'}}>{due.length} sin confirmar · {money(due.reduce((n,r)=>n+r.amount,0))}</strong>
    <span style={{color:'#0F6E56'}}>{paid.length} pagados</span>
    <span>Hoy: {today}</span>
    {due.length>0&&<span>Registro sin confirmar más antiguo: {due[0].sourceDate}</span>}
   </div>
   {expanded&&<>
    <div style={{display:'flex',gap:8,margin:'12px 0',flexWrap:'wrap'}}>
     <input aria-label="Buscar beneficiario o período" style={{...field,maxWidth:300}} placeholder="Buscar empleado, suplidor, período o factura" value={query} onChange={e=>{setQuery(e.target.value);setLimit(25);}}/>
     <select aria-label="Estado del pago" style={{...field,width:'auto'}} value={status} onChange={e=>{setStatus(e.target.value);setLimit(25);}}>
      <option value="ACTION">Pendientes / revisar</option><option value="ALL">Todos</option>
      <option value="VERIFIED">Pagados</option><option value="UPCOMING">Programados</option><option value="REVIEW">Revisar</option>
     </select>
    </div>
    <div style={{overflowX:'auto'}}><div className="tbs-table-scroll" tabIndex={0}>
<table style={{width:'100%',borderCollapse:'collapse',fontSize:12,minWidth:650}}>
     <thead><tr style={{background:'#F1F5F9',textAlign:'left'}}>{['Beneficiario','Período / factura','Fecha programada / servicio','Neto','Estado','Acción'].map(h=><th key={h} style={{padding:8}}>{h}</th>)}</tr></thead>
     <tbody>{visible.slice(0,limit).map(r=><tr key={r.key} style={{borderBottom:'1px solid #E2E8F0'}}>
      <td style={{padding:8}}>{r.person}</td><td style={{padding:8}}>{r.period}{r.invoiceNumber&&<div>Factura {r.invoiceNumber}</div>}</td>
      <td style={{padding:8}}>{r.sourceDate}</td><td style={{padding:8}}>{money(r.amount)}</td>
      <td style={{padding:8}}><strong style={{color:r.paid?'#0F6E56':'#92400E'}}>{statusName[r.state]}</strong>
       {r.historical&&<div>Inicialización histórica; sin fecha real confirmada.</div>}{r.actualDate&&<div>Pagado: {r.actualDate}</div>}{r.reference&&<div>{r.reference}</div>}
       {r.operationalAlerts.map((a,i)=><div key={i} style={{color:'#92400E',maxWidth:300}}>{a}</div>)}</td>
      <td style={{padding:8}}><button type="button" style={btn} disabled={busy} onClick={()=>open(r)}>{r.recordedPaid?'Ver pago':'Confirmar pago'}</button></td>
     </tr>)}</tbody></table>
</div></div>
    {!visible.length&&<p style={{fontSize:12}}>No hay registros en este filtro.</p>}
    {visible.length>limit&&<button type="button" style={btn} onClick={()=>setLimit(v=>v+25)}>Mostrar más</button>}
    {current&&<div style={{marginTop:12,padding:12,border:'1px solid #CBD5E1',borderRadius:6}}>
     <strong>{current.person} · {current.period} · {money(current.amount)}</strong>
     {current.invoiceNumber&&<p>Factura {current.invoiceNumber}</p>}
     {current.recordedPaid?<p>{current.historical?'Pagado histórico reconocido por instrucción del usuario. No se registró una fecha real ni comprobante de pago.':('Pago ya registrado: '+current.actualDate+' · '+current.reference+'.')} No se debe confirmar de nuevo.</p>:<>
      <p style={{fontSize:12}}>Confirma únicamente después de realizar el pago. Revisa el período anterior y las alertas.</p>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:8}}>
       <label>Fecha real<input type="date" style={field} max={today} value={form.paidDate} onChange={e=>setForm(f=>({...f,paidDate:e.target.value}))}/></label>
       <label>Cheque / transferencia<input style={field} value={form.reference} onChange={e=>setForm(f=>({...f,reference:e.target.value}))}/></label>
       <label>Nota (opcional)<input style={field} value={form.note} onChange={e=>setForm(f=>({...f,note:e.target.value}))}/></label>
      </div>
      <button type="button" disabled={busy||current.duplicatePaid.length>0} style={{...btn,background:'#17365D',color:'#fff',marginTop:8}} onClick={()=>save(current)}>Marcar pagado</button>
     </>}
     <button type="button" style={{...btn,margin:8}} onClick={()=>setActiveKey('')}>Cerrar</button>
    </div>}
   </>}
   {message&&<p role="status" style={{fontSize:12,color:'#334155'}}>{message}</p>}
  </>}
 </section>;
}
