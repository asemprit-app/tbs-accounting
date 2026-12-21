import React,{useEffect,useMemo,useState} from 'react';
import {supabase} from './supabaseClient';
import TBSClientRequests from './TBSClientRequests.jsx';
import {exportReportSheets} from './tbsReportExport.js';
import {prCalendarDate,pendingClientRequestRows,filterPendingClientRequests,pendingRequestReportRows,fetchPendingClientRequests,deadlineLabel,requestStatusLabel} from './tbsPendingClientRequests.js';

const panel={background:'#fff',border:'1px solid #DFE5ED',borderRadius:10,padding:18,marginBottom:14};
const input={padding:'9px 11px',border:'1px solid #CBD5E1',borderRadius:6,color:'#17365D',background:'#fff',fontSize:13};
const button={...input,fontWeight:650,cursor:'pointer'};
const primary={...button,background:'#17365D',color:'#fff',borderColor:'#17365D'};
const label={display:'flex',flexDirection:'column',gap:5,fontSize:12,color:'#475569'};
const td={padding:'10px 9px',borderBottom:'1px solid #E2E8F0',verticalAlign:'top',overflowWrap:'anywhere'};
const tone={overdue:{background:'#FEE2E2',color:'#991B1B'},today:{background:'#FFF2D7',color:'#854D0E'},upcoming:{background:'#E7F2FF',color:'#175A96'},none:{background:'#F1F5F9',color:'#475569'}};
export default function TBSPendingClientRequests({clients=[]}){
 const clientKey=clients.map(c=>c.id).sort().join(',');
 const [data,setData]=useState({requests:[],people:[],key:''});
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[exportError,setExportError]=useState('');
 const [revision,setRevision]=useState(0),[selected,setSelected]=useState(null);
 const [clientId,setClientId]=useState(''),[deadline,setDeadline]=useState(''),[search,setSearch]=useState('');
 const today=prCalendarDate();
 const refresh=()=>setRevision(v=>v+1);
 useEffect(()=>{
  let active=true;
  setLoading(true);setError('');setExportError('');
  Promise.all([fetchPendingClientRequests(supabase,clientKey?clientKey.split(','):[]),supabase.rpc('tbs_staff_directory')])
   .then(([requests,directory])=>{
    if(directory.error)throw directory.error;
    if(active)setData({requests,people:directory.data||[],key:clientKey});
   }).catch(e=>{if(active){setData({requests:[],people:[],key:''});setError(e?.message||String(e));}})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[clientKey,revision]);
 const rows=useMemo(()=>pendingClientRequestRows(data.requests,clients,data.people,today),[data,clients,today]);
 const visible=filterPendingClientRequests(rows,{clientId,deadline,search});
 const ready=!loading&&!error&&data.key===clientKey;
 const activeDetail=selected&&clients.some(c=>c.id===selected.client_id)?selected:null;
 function download(format){
  if(!ready)return;
  setExportError('');
  try{
   const sheets=[{name:'Solicitudes pendientes',rows:pendingRequestReportRows(visible)}];
   if(format==='xlsx')sheets.unshift({name:'Resumen',rows:[['CFO Overview — Client Requests',today],['Alcance','Solicitudes activas de todos los períodos'],['Cliente',clients.find(c=>c.id===clientId)?.name||'Todos'],['Plazo',deadline?deadlineLabel(deadline):'Todos'],['Búsqueda',search||'Ninguna'],['Solicitudes incluidas',visible.length],['Vencidas incluidas',visible.filter(r=>r.deadline==='overdue').length]]});
   exportReportSheets(sheets,'CFO_Client_Requests_Pendientes_'+today,format,'CFO Overview — Client Requests pendientes | '+today);
  }catch(e){setExportError('No se pudo generar el reporte: '+(e?.message||String(e)));}
 }
 if(activeDetail)return <section aria-label="Seguimiento de solicitud">
  <div style={{...panel,display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
   <button type="button" style={button} onClick={()=>{setSelected(null);refresh();}}>← Volver al reporte</button>
   <strong style={{color:'#17365D',overflowWrap:'anywhere'}}>{clients.find(c=>c.id===activeDetail.client_id)?.name}</strong>
  </div>
  <TBSClientRequests key={activeDetail.id} clientId={activeDetail.client_id} requestId={activeDetail.id} isStaff detailOnly onRequestChanged={refresh}/>
 </section>;
 return <section aria-label="Client Requests pendientes">
  <div style={{...panel,display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
   <div><h3 style={{margin:'0 0 6px',color:'#17365D'}}>Client Requests pendientes</h3><p style={{margin:0,fontSize:13,color:'#64748B'}}>Todas las solicitudes activas, de cualquier período. No incluye las completadas ni canceladas.</p></div>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    <button type="button" style={button} disabled={loading} onClick={refresh}>Actualizar</button>
    <button type="button" style={primary} disabled={!ready} onClick={()=>download('pdf')}>Descargar PDF</button>
    <button type="button" style={{...primary,background:'#0F6E56',borderColor:'#0F6E56'}} disabled={!ready} onClick={()=>download('xlsx')}>Descargar Excel</button>
   </div>
  </div>
  {error&&<div role="alert" style={{...panel,color:'#B91C1C'}}>No se pudieron cargar las solicitudes: {error}</div>}
  {exportError&&<div role="alert" style={{...panel,color:'#B91C1C'}}>{exportError}</div>}
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:10}}>
   {[['','Pendientes',rows.length],['overdue','Vencidas',rows.filter(r=>r.deadline==='overdue').length],['today','Vencen hoy',rows.filter(r=>r.deadline==='today').length],['upcoming','Por vencer',rows.filter(r=>r.deadline==='upcoming').length],['none','Sin fecha límite',rows.filter(r=>r.deadline==='none').length]].map(([key,title,value])=>
    <button key={key} type="button" aria-pressed={deadline===key} onClick={()=>setDeadline(key)} style={{...panel,display:'flex',flexDirection:'column',gap:5,textAlign:'left',cursor:'pointer',borderColor:deadline===key?'#17365D':'#DFE5ED'}}>
     <span style={{fontSize:12,color:'#64748B'}}>{title}</span><strong style={{fontSize:25,color:key==='overdue'&&value?'#B91C1C':'#17365D'}}>{ready?value:'—'}</strong>
    </button>)}
  </div>
  <div style={panel}>
   <div style={{display:'flex',alignItems:'end',flexWrap:'wrap',gap:10,marginBottom:14}}>
    <label style={label}>Cliente<select style={{...input,maxWidth:260}} value={clientId} onChange={e=>setClientId(e.target.value)}><option value="">Todos los clientes</option>{[...clients].sort((a,b)=>String(a.name).localeCompare(String(b.name),'es')).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label style={label}>Plazo<select style={input} value={deadline} onChange={e=>setDeadline(e.target.value)}><option value="">Todos</option>{['overdue','today','upcoming','none'].map(key=><option key={key} value={key}>{deadlineLabel(key)}</option>)}</select></label>
    <label style={{...label,flex:'1 1 215px'}}>Buscar<input style={input} placeholder="Cliente, solicitud o persona" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <button type="button" style={button} onClick={()=>{setClientId('');setDeadline('');setSearch('');}} disabled={!clientId&&!deadline&&!search}>Limpiar filtros</button>
   </div>
   <div style={{fontSize:13,fontWeight:650,color:'#17365D',marginBottom:10}}>{ready?visible.length+' de '+rows.length+' solicitudes':'Solicitudes pendientes'} <span style={{fontWeight:400,color:'#64748B'}}>· Prioridad por vencimiento</span></div>
   <div className="tbs-table-scroll" tabIndex={0} style={{overflowX:'auto',maxHeight:'65vh'}}>
    <table style={{width:'100%',minWidth:1050,borderCollapse:'collapse',fontSize:12,textAlign:'left'}}>
     <thead><tr>{['Cliente','Solicitud / detalles','Solicitada por / responsable','Fecha solicitud','Fecha límite','Estado / plazo','Días de atraso','Acción'].map(title=><th key={title} scope="col" style={{...td,position:'sticky',top:0,background:'#F1F5F9',color:'#17365D',zIndex:1}}>{title}</th>)}</tr></thead>
     <tbody>{ready&&visible.map(r=><tr key={r.id}>
      <td style={{...td,fontWeight:650,minWidth:140}}>{r.clientName}</td>
      <td style={{...td,minWidth:200,maxWidth:340}}><strong>{r.title}</strong>{r.details&&<div style={{whiteSpace:'pre-wrap',color:'#64748B',marginTop:4,maxHeight:100,overflow:'auto'}}>{r.details}</div>}</td>
      <td style={{...td,maxWidth:160}}>{r.requester}<div style={{color:'#64748B',marginTop:4}}>Responsable: {r.assignee}</div></td>
      <td style={{...td,whiteSpace:'nowrap'}}>{r.requestedDate||'—'}</td>
      <td style={{...td,whiteSpace:'nowrap'}}>{r.due_date||'Sin fecha'}</td>
      <td style={{...td,minWidth:110}}><strong>{requestStatusLabel(r.status)}</strong><div style={{...tone[r.deadline],borderRadius:5,padding:'4px 6px',marginTop:5,display:'inline-block'}}>{deadlineLabel(r.deadline)}</div></td>
      <td style={{...td,color:r.deadline==='overdue'?'#B91C1C':'#475569',fontWeight:650,textAlign:'center'}}>{r.lateDays??'—'}</td>
      <td style={td}><button type="button" style={{...primary,whiteSpace:'nowrap',fontSize:12}} onClick={()=>setSelected(r)}>Abrir solicitud</button></td>
     </tr>)}</tbody>
    </table>
   </div>
   {loading&&<p role="status" style={{fontSize:13,color:'#64748B'}}>Cargando solicitudes pendientes…</p>}
   {ready&&!visible.length&&<p style={{fontSize:13,color:'#64748B'}}>{rows.length?'No hay solicitudes que coincidan con los filtros.':'No hay solicitudes pendientes.'}</p>}
   <p style={{fontSize:12,color:'#64748B',marginBottom:0}}>Los archivos PDF y Excel incluyen las solicitudes que corresponden a los filtros aplicados. Las fechas se calculan en hora de Puerto Rico.</p>
  </div>
 </section>;
}
