// CFO follow-up intentionally covers all periods; cancelled requests need no action.
export const isPendingClientRequest=status=>!['COMPLETED','CANCELLED'].includes(String(status||'').toUpperCase());
export function prCalendarDate(value=new Date()){
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime()))return '';
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const get=type=>parts.find(p=>p.type===type)?.value||'';
 return get('year')+'-'+get('month')+'-'+get('day');
}
export function requestDeadline(due,today){
 if(!due||!/^\d{4}-\d{2}-\d{2}$/.test(due))return {deadline:'none',lateDays:null};
 const diff=Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(due+'T00:00:00Z'))/86400000);
 if(!Number.isFinite(diff))return {deadline:'none',lateDays:null};
 return {deadline:diff>0?'overdue':diff===0?'today':'upcoming',lateDays:Math.max(0,diff)};
}
export const deadlineLabel=key=>({overdue:'Vencida',today:'Vence hoy',upcoming:'Por vencer',none:'Sin fecha'}[key]||'');
export const requestStatusLabel=status=>({OPEN:'Abierta',CLIENT_RESPONDED:'Cliente respondió',IN_REVIEW:'En revisión',NEEDS_CORRECTION:'Requiere corrección'}[status]||status||'Sin estado');
export function pendingClientRequestRows(requests,clients,people,today=prCalendarDate()){
 const names=new Map(clients.map(c=>[c.id,c.name]));
 const staff=new Map(people.map(p=>[p.id,p.email||p.name]));
 return requests.filter(r=>names.has(r.client_id)&&isPendingClientRequest(r.status)).map(r=>({
  ...r,clientName:names.get(r.client_id)||'Cliente',requester:staff.get(r.created_by)||'No identificado',
  assignee:r.assigned_to?(staff.get(r.assigned_to)||'No identificado'):'Sin asignar',
  requestedDate:r.created_at?prCalendarDate(r.created_at):'',...requestDeadline(r.due_date,today)
 })).sort((a,b)=>{
  const order={overdue:0,today:1,upcoming:2,none:3};
  return order[a.deadline]-order[b.deadline]||String(a.due_date||'').localeCompare(String(b.due_date||''))||
   String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id).localeCompare(String(b.id));
 });
}
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function filterPendingClientRequests(rows,{clientId='',deadline='',search=''}={}){
 const query=norm(search).trim();
 return rows.filter(r=>(!clientId||r.client_id===clientId)&&(!deadline||r.deadline===deadline)&&
  (!query||norm([r.clientName,r.title,r.details,r.requester,r.assignee,requestStatusLabel(r.status)].join(' ')).includes(query)));
}
export function pendingRequestReportRows(rows){
 return [['Cliente','Solicitud / instrucciones','Solicitada por / responsable','Fecha solicitud','Fecha límite','Estado / plazo','Días de atraso'],
 ...rows.map(r=>[r.clientName,[r.title,r.details].filter(Boolean).join('\n'),'Solicitó: '+r.requester+'\nResponsable: '+r.assignee,r.requestedDate||'Sin fecha',r.due_date||'Sin fecha',requestStatusLabel(r.status)+' · '+deadlineLabel(r.deadline),r.lateDays??'—'])];
}
// Fetch every page using the signed-in session and an explicit allowlist of clients.
// The database's row-level policies still govern all reads; no elevated API is used.
export async function fetchPendingClientRequests(db,clientIds){
 const ids=[...new Set(clientIds.filter(Boolean))];
 const rows=[];
 for(let batchStart=0;batchStart<ids.length;batchStart+=80){
  const batch=ids.slice(batchStart,batchStart+80);
  let after=null;
  for(let page=0;page<500;page++){
   let query=db.from('tbs_client_requests').select('id,client_id,title,details,status,due_date,created_at,created_by,assigned_to')
    .in('client_id',batch).not('status','in','(COMPLETED,CANCELLED)').order('id',{ascending:true}).limit(1000);
   if(after)query=query.gt('id',after);
   const result=await query;
   if(result.error)throw result.error;
   const block=result.data||[];rows.push(...block);
   if(block.length<1000)break;
   const next=block[block.length-1].id;
   if(!next||next===after||page===499)throw Error('No se pudo cargar la lista completa de solicitudes.');
   after=next;
  }
 }
 return rows;
}
