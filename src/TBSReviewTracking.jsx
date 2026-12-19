import React,{useEffect,useMemo,useRef,useState} from 'react';
import {supabase} from './supabaseClient';
import {CLOSE_TASKS} from './tbsCloseRules.js';
import {exportReportSheets} from './tbsReportExport.js';
import {REVIEW_STATUS_LABELS,REVIEW_PRIORITY_LABELS,isPendingReview,requestedDate,reviewTracking,reviewTrackingTotals,filterReviewTracking,reviewDraft,reviewPatch,reviewTrackingReport,taskLabel} from './tbsReviewTracking.js';

const panel={background:'#fff',border:'1px solid #DFE5ED',borderRadius:10,padding:16,marginBottom:14};
const field={width:'100%',boxSizing:'border-box',padding:'9px 10px',border:'1px solid #CBD5E1',borderRadius:6,background:'#fff',color:'#1E293B',fontSize:13};
const button={border:0,borderRadius:6,background:'#17365D',color:'#fff',fontWeight:600,padding:'9px 12px',cursor:'pointer',fontSize:12};
const secondary={...button,background:'#EDF2F7',color:'#17365D'};
const caption={fontSize:12,color:'#64748B'};
const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(165px,1fr))',gap:10};
const td={padding:'10px 8px',verticalAlign:'top',borderBottom:'1px solid #E2E8F0',fontSize:12};
const th={...td,textAlign:'left',background:'#F1F5F9',color:'#334155',whiteSpace:'nowrap'};
const read=r=>{if(r.error)throw r.error;return r.data;};
const message=e=>e?.message||String(e);
const dateTime=value=>value?new Date(value).toLocaleString('es-PR',{timeZone:'America/Puerto_Rico'}):'—';
function Labeled({label,wide=false,children}){return <label style={{fontSize:12,fontWeight:600,color:'#334155',display:'block',...(wide?{gridColumn:'1/-1'}:{})}}>{label}<div style={{marginTop:5}}>{children}</div></label>;}
function Options({items}){return Object.entries(items).map(([key,label])=><option key={key} value={key}>{label}</option>);}
function Pill({children,color='#17365D',background='#E7EEF6'}){return <span style={{display:'inline-block',fontSize:11,fontWeight:700,color,background,padding:'4px 7px',borderRadius:5,margin:'2px 4px 2px 0'}}>{children}</span>;}
function ReviewFields({draft,setDraft,people,creating=false,disabled=false,auto=false}){
 const set=(key,value)=>setDraft(d=>({...d,[key]:value}));
 const input=(key,type='text',props={})=><input {...props} type={type} style={field} disabled={disabled} value={draft[key]} onChange={e=>set(key,e.target.value)}/>;
 const area=(key,placeholder)=><textarea style={{...field,minHeight:72,resize:'vertical'}} placeholder={placeholder} maxLength={4000} disabled={disabled} value={draft[key]} onChange={e=>set(key,e.target.value)}/>;
 return <div style={grid}>
  <Labeled label="Asunto" wide>{<input style={field} maxLength={200} value={draft.title} disabled={disabled||auto} onChange={e=>set('title',e.target.value)} placeholder="Ej. Estado bancario de noviembre pendiente"/>}</Labeled>
  <Labeled label="Detalle de lo solicitado / faltante" wide>{auto?<div style={{...field,whiteSpace:'pre-wrap',background:'#F8FAFC'}}>{draft.description||'—'}</div>:area('description','Indica qué falta y qué se necesita para completar el cierre.')}</Labeled>
  <Labeled label="Tarea de Monthly Close"><select style={field} value={draft.close_task_key} disabled={disabled} onChange={e=>set('close_task_key',e.target.value)}><option value="">General / sin tarea</option>{CLOSE_TASKS.map(t=><option value={t.key} key={t.key}>{t.title}</option>)}</select></Labeled>
  <Labeled label="Responsable"><select style={field} value={draft.assigned_to} disabled={disabled} onChange={e=>set('assigned_to',e.target.value)}><option value="">Sin asignar</option>{people.map(p=><option value={p.id} key={p.id}>{p.email}</option>)}{draft.assigned_to&&!people.some(p=>p.id===draft.assigned_to)&&<option value={draft.assigned_to}>Usuario no disponible</option>}</select></Labeled>
  <Labeled label="Prioridad"><select style={field} value={draft.priority} disabled={disabled} onChange={e=>set('priority',e.target.value)}><Options items={REVIEW_PRIORITY_LABELS}/></select></Labeled>
  {!creating&&<Labeled label="Estado"><select style={field} value={draft.status} disabled={disabled} onChange={e=>set('status',e.target.value)}><Options items={Object.fromEntries(Object.entries(REVIEW_STATUS_LABELS).filter(([id])=>id!=='APPROVED'||draft.status==='APPROVED'))}/></select></Labeled>}
  <Labeled label="Fecha de solicitud">{input('requested_on','date')}</Labeled>
  <Labeled label="Próximo seguimiento">{input('follow_up_on','date')}</Labeled>
  <Labeled label="Fecha límite (opcional)">{input('due_date','date')}</Labeled>
  <Labeled label="Próxima acción / seguimiento requerido" wide>{area('next_action','Ej. Contactar al cliente para obtener el estado y verificar la reconciliación.')}</Labeled>
  {!creating&&<Labeled label="Resultado / solución (requerido al resolver)" wide>{area('resolution_note','Describe qué se corrigió o recibió y cómo se verificó.')}</Labeled>}
 </div>;
}
function ReviewEditor({row,people,actorId,locked,onSaved,onClose,clientName,refreshing=false}){
 const [draft,setDraft]=useState(()=>reviewDraft(row));
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[events,setEvents]=useState([]),[loading,setLoading]=useState(true);
 const [note,setNote]=useState(''),[historyError,setHistoryError]=useState(''),[limit,setLimit]=useState(100),[reload,setReload]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setHistoryError('');
  (async()=>{try{const data=read(await supabase.from('tbs_review_events').select('id,actor_id,event_type,detail,created_at').eq('review_id',row.id).eq('client_id',row.client_id).order('created_at',{ascending:false}).order('id',{ascending:false}).range(0,limit-1));if(active)setEvents(data||[]);}catch(e){if(active)setHistoryError(message(e));}finally{if(active)setLoading(false);}})();
  return()=>{active=false;};
 },[row.id,row.client_id,limit,reload]);
 async function save(){
  if(busy||locked||refreshing||!actorId)return;setBusy(true);setError('');
  try{
   const patch=reviewPatch(draft,{original:row,actorId});
   // Preserve automatically detected facts; staff manage the plan around them.
   if(row.source_type==='AUTO'){delete patch.title;delete patch.description;}
   const response=read(await supabase.from('tbs_review_queue').update(patch).eq('id',row.id).eq('client_id',row.client_id).eq('period_start',row.period_start).eq('updated_at',row.updated_at).select('id'));
   if(!response?.length)throw Error('Otro usuario actualizó este asunto. Cierra el detalle, actualiza la lista y vuelve a intentarlo.');
   await onSaved();
  }catch(e){setError(message(e));}finally{setBusy(false);}
 }
 async function post(){
  if(busy||locked||refreshing||!note.trim()||!actorId)return;setBusy(true);setError('');
  try{read(await supabase.from('tbs_review_events').insert({review_id:row.id,client_id:row.client_id,actor_id:actorId,event_type:'FOLLOW_UP',detail:note.trim()}));setNote('');setReload(n=>n+1);}
  catch(e){setError(message(e));}finally{setBusy(false);}
 }
 const person=id=>people.find(p=>p.id===id)?.email||(id?'Usuario no disponible':'Sistema');
 return <div style={{...panel,marginTop:12,borderColor:'#9CB4CD'}}>
  <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'start',marginBottom:14}}>
   <div><h3 style={{margin:'0 0 5px',color:'#17365D',fontSize:16}}>Detalle y seguimiento · {clientName||row.title}</h3><div style={caption}>Solicitado por {person(row.created_by)} · Registrado {dateTime(row.created_at)} · {row.source_type==='AUTO'?'Alerta automática':'Solicitud manual'}{row.reviewed_at?' · Resuelto '+dateTime(row.reviewed_at)+' por '+person(row.reviewed_by):''}</div></div>
   <button type="button" style={secondary} disabled={busy} onClick={onClose}>Cerrar detalle</button>
  </div>
  {locked&&<p style={{...caption,color:'#166534'}}>Cierre aprobado; el historial se conserva en modo de lectura.</p>}
  <ReviewFields draft={draft} setDraft={setDraft} people={people} disabled={busy||locked||refreshing} auto={row.source_type==='AUTO'}/>
  <button type="button" style={{...button,marginTop:12}} disabled={busy||locked||refreshing||!actorId} onClick={save}>Guardar cambios</button>
  {error&&<p role="alert" style={{color:'#B91C1C',fontSize:13}}>{error}</p>}
  <div style={{borderTop:'1px solid #DFE5ED',marginTop:18,paddingTop:14}}>
   <h4 style={{margin:'0 0 8px',color:'#17365D'}}>Colaboración e historial</h4>
   <p style={caption}>Registra cada llamada, correo, respuesta del cliente o instrucción de trabajo. Las notas se guardan con autor y fecha, sin reemplazar las anteriores.</p>
   {!locked&&<div><textarea aria-label="Nota de seguimiento" value={note} onChange={e=>setNote(e.target.value)} maxLength={4000} disabled={busy} style={{...field,minHeight:68}} placeholder="Escribe la gestión realizada o una instrucción para el equipo…"/><button type="button" style={{...button,margin:'7px 0 13px'}} onClick={post} disabled={busy||refreshing||!note.trim()||!actorId}>Añadir nota al historial</button></div>}
   {historyError&&<p role="alert" style={{color:'#B91C1C'}}>{historyError}</p>}
   {loading?<p style={caption}>Cargando historial…</p>:events.length?events.map(ev=><div key={ev.id} style={{background:ev.event_type==='FOLLOW_UP'?'#EDF5FC':'#F8FAFC',padding:10,borderRadius:6,marginBottom:7,border:'1px solid #E2E8F0'}}><div style={{fontSize:11,color:'#475569',fontWeight:600}}>{ev.event_type==='FOLLOW_UP'?'Seguimiento':REVIEW_STATUS_LABELS[ev.event_type]||ev.event_type} · {person(ev.actor_id)} · {dateTime(ev.created_at)}</div><div style={{fontSize:13,whiteSpace:'pre-wrap',overflowWrap:'anywhere',marginTop:5}}>{ev.detail||'—'}</div></div>):<p style={caption}>Sin historial de gestiones.</p>}
   {!loading&&events.length>=limit&&limit<1000&&<button type="button" style={secondary} onClick={()=>setLimit(n=>Math.min(1000,n+100))}>Ver más historial</button>}
  </div>
 </div>;
}
export default function TBSReviewTracking({month,rows=[],people=[],actorId,clientId=null,clients=[],closedClientIds=[],onRefresh,loading=false}){
 const [draft,setDraft]=useState(()=>reviewDraft()),[creating,setCreating]=useState(false),[selected,setSelected]=useState(null);
 const [status,setStatus]=useState('PENDING'),[person,setPerson]=useState('ALL'),[priority,setPriority]=useState('ALL'),[client,setClient]=useState('ALL'),[flag,setFlag]=useState('ALL'),[search,setSearch]=useState('');
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[page,setPage]=useState(1);
 const detailRef=useRef(null);
 useEffect(()=>{if(selected)detailRef.current?.scrollIntoView({behavior:'smooth',block:'start'});},[selected]);
 const names=useMemo(()=>Object.fromEntries(clients.map(c=>[c.id,c.name])),[clients]);
 const visible=useMemo(()=>filterReviewTracking(rows,{search,status,person,priority,client,flag,actorId,clientNames:names}),[rows,search,status,person,priority,client,flag,actorId,names]);
 const totals=reviewTrackingTotals(rows),selectedRow=rows.find(r=>r.id===selected),closed=new Set(closedClientIds),locked=!!clientId&&closed.has(clientId);
 const pageSize=25,pages=Math.max(1,Math.ceil(visible.length/pageSize)),currentPage=Math.min(page,pages);
 const getPerson=id=>people.find(p=>p.id===id)?.email||(id?'Usuario no disponible':'Sin asignar');
 useEffect(()=>{setPage(1);setSelected(null);},[search,status,person,priority,client,flag]);
 async function add(){
  if(busy||locked||!clientId||!actorId)return;setBusy(true);setError('');setNotice('');
  try{const patch=reviewPatch(draft,{creating:true});read(await supabase.from('tbs_review_queue').insert({...patch,client_id:clientId,period_start:month+'-01',source_type:'MANUAL',created_by:actorId}));setDraft(reviewDraft());setCreating(false);setNotice('Solicitud registrada.');await onRefresh?.();}
  catch(e){setError(message(e));}finally{setBusy(false);}
 }
 async function saved(){setSelected(null);setNotice('Cambios guardados.');await onRefresh?.();}
 function exportDetail(format){
  setError('');try{exportReportSheets(reviewTrackingReport(visible,{month,people,clientNames:names}),'TBS_Review_Queue_'+month,format,'CFO Close Overview — Seguimiento de asuntos '+month);}
  catch(e){setError(message(e));}
 }
 const cards=[['pending','Pendientes'],['critical','Críticos'],['followUpDue','Seguimiento hoy / vencido'],['overdue','Fecha límite vencida'],['noPlan','Sin plan completo'],['unassigned','Sin responsable']];
 return <div style={{marginTop:14}}>
  <div style={{display:'flex',justifyContent:'space-between',gap:10,alignItems:'center',flexWrap:'wrap',marginBottom:10}}>
   <div><h3 style={{margin:0,color:'#17365D',fontSize:17}}>{clientId?'Solicitudes y seguimiento':'Reporte de asuntos pendientes — CFO'}</h3><p style={{...caption,margin:'4px 0'}}>Periodo {month} · Los asuntos HIGH/URGENT pendientes bloquean la aprobación del cierre.</p></div>
   <div style={{display:'flex',gap:7,flexWrap:'wrap'}}>
    {clientId&&<button type="button" style={button} disabled={locked||loading||!actorId} onClick={()=>{setCreating(v=>!v);setSelected(null);}}>{creating?'Cancelar nueva solicitud':'+ Nueva solicitud'}</button>}
    {!clientId&&<><button type="button" style={secondary} disabled={loading} onClick={()=>exportDetail('pdf')}>PDF de asuntos</button><button type="button" style={button} disabled={loading} onClick={()=>exportDetail('xlsx')}>Excel de asuntos</button></>}
   </div>
  </div>
  {error&&<p role="alert" style={{color:'#B91C1C',fontSize:13}}>{error}</p>}{notice&&<p role="status" style={{color:'#166534',fontSize:13}}>{notice}</p>}
  {creating&&<div style={panel}><h4 style={{marginTop:0,color:'#17365D'}}>Registrar lo que falta para completar el cierre</h4><ReviewFields draft={draft} setDraft={setDraft} people={people} creating disabled={busy||locked}/><button type="button" style={{...button,marginTop:12}} disabled={busy||locked||!actorId} onClick={add}>Registrar solicitud</button></div>}
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:8,marginBottom:12}}>{cards.map(([id,label])=><button type="button" key={id} style={{...panel,marginBottom:0,padding:12,textAlign:'left',cursor:'pointer',borderColor:flag===id?'#17365D':'#DFE5ED'}} onClick={()=>{setFlag(f=>f===id?'ALL':id);setStatus('PENDING');}}><div style={caption}>{label}</div><div style={{fontSize:24,fontWeight:750,color:totals[id]&&['critical','overdue','followUpDue'].includes(id)?'#B45309':'#17365D'}}>{totals[id]}</div></button>)}</div>
  <div style={panel}>
   <div style={{...grid,marginBottom:12}}>
    <Labeled label="Buscar"><input style={field} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Asunto, cliente o detalle…"/></Labeled>
    {!clientId&&<Labeled label="Cliente"><select style={field} value={client} onChange={e=>setClient(e.target.value)}><option value="ALL">Todos</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Labeled>}
    <Labeled label="Estado"><select style={field} value={status} onChange={e=>{setStatus(e.target.value);setFlag('ALL');}}><option value="PENDING">Todos los pendientes</option><option value="ALL">Todos (incluye resueltos)</option><Options items={REVIEW_STATUS_LABELS}/></select></Labeled>
    <Labeled label="Responsable"><select style={field} value={person} onChange={e=>setPerson(e.target.value)}><option value="ALL">Todos</option><option value="MINE">Mis asuntos</option><option value="NONE">Sin asignar</option>{people.map(p=><option key={p.id} value={p.id}>{p.email}</option>)}</select></Labeled>
    <Labeled label="Prioridad"><select style={field} value={priority} onChange={e=>setPriority(e.target.value)}><option value="ALL">Todas</option><Options items={REVIEW_PRIORITY_LABELS}/></select></Labeled>
    <Labeled label="Seguimiento"><select style={field} value={flag} onChange={e=>setFlag(e.target.value)}><option value="ALL">Todos</option>{cards.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Labeled>
   </div>
   <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:8}}><span style={caption}>{visible.length} asuntos · {rows.length} del período</span><button type="button" style={secondary} onClick={()=>{setSearch('');setStatus('PENDING');setPerson('ALL');setClient('ALL');setPriority('ALL');setFlag('ALL');}}>Limpiar filtros</button></div>
   <div className="tbs-table-scroll" tabIndex={0}><table style={{width:'100%',borderCollapse:'collapse',minWidth:clientId?850:1000}}>
    <thead><tr>{(!clientId?['Cliente']:[]).concat(['Asunto / faltante','Responsable','Solicitud','Seguimiento / límite','Estado / prioridad','Acción']).map(h=><th key={h} scope="col" style={th}>{h}</th>)}</tr></thead>
    <tbody>{visible.slice((currentPage-1)*pageSize,currentPage*pageSize).map(r=>{const f=reviewTracking(r);return <tr key={r.id} style={{background:selected===r.id?'#EFF6FF':'#fff'}}>
     {!clientId&&<td style={{...td,minWidth:110,fontWeight:600}}>{names[r.client_id]||'—'}</td>}
     <td style={{...td,minWidth:210,maxWidth:300,overflowWrap:'anywhere'}}><div style={{fontWeight:700,color:'#17365D'}}>{r.title}</div><div style={{...caption,marginTop:4}}>{taskLabel(r.close_task_key)}{r.source_type==='AUTO'?' · AUTO':''}</div>{r.description&&<div style={{marginTop:5,whiteSpace:'normal',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{r.description}</div>}{r.next_action&&<div style={{marginTop:4,color:'#334155',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}><strong>Próximo:</strong> {r.next_action}</div>}</td>
     <td style={{...td,minWidth:120,overflowWrap:'anywhere'}}>{getPerson(r.assigned_to)}{f.noPlan&&<div><Pill color="#92400E" background="#FFF3DB">Plan incompleto</Pill></div>}</td>
     <td style={{...td,whiteSpace:'nowrap'}}>{requestedDate(r)||'—'}</td>
     <td style={{...td,minWidth:115}}><div style={{fontWeight:f.followUpDue?700:400,color:f.followUpDue?'#B45309':'#334155'}}>{r.follow_up_on||'Sin fecha'}{f.followUpDue&&<div>Requiere gestión</div>}</div><div style={{...caption,color:f.overdue?'#B91C1C':'#64748B',marginTop:5}}>Límite: {r.due_date||'—'}{f.overdue?' (vencido)':''}</div></td>
     <td style={{...td,minWidth:125}}><Pill color={f.pending?'#17365D':'#166534'} background={f.pending?'#E7EEF6':'#DCFCE7'}>{REVIEW_STATUS_LABELS[r.status]||r.status}</Pill><Pill color={f.critical?'#B91C1C':'#64748B'} background={f.critical?'#FEE2E2':'#F1F5F9'}>{REVIEW_PRIORITY_LABELS[r.priority]||r.priority}</Pill></td>
     <td style={td}><button type="button" style={secondary} disabled={loading} onClick={()=>{setSelected(s=>s===r.id?null:r.id);setCreating(false);}}>{selected===r.id?'Cerrar':'Ver / gestionar'}</button></td>
    </tr>;})}</tbody>
   </table></div>
   {!visible.length&&<p style={{...caption,padding:10}}>No hay asuntos que coincidan con los filtros.</p>}
   {pages>1&&<div style={{display:'flex',gap:8,alignItems:'center',justifyContent:'flex-end',marginTop:10}}><button type="button" style={secondary} disabled={currentPage===1} onClick={()=>{setPage(currentPage-1);setSelected(null);}}>Anterior</button><span style={caption}>{currentPage} / {pages}</span><button type="button" style={secondary} disabled={currentPage===pages} onClick={()=>{setPage(currentPage+1);setSelected(null);}}>Siguiente</button></div>}
  </div>
  {selectedRow&&<div ref={detailRef}><ReviewEditor key={selectedRow.id+'-'+selectedRow.updated_at} row={selectedRow} people={people} actorId={actorId} locked={closed.has(selectedRow.client_id)} clientName={names[selectedRow.client_id]} onSaved={saved} onClose={()=>setSelected(null)} refreshing={loading}/></div>}
 </div>;
}
