import {CLOSE_TASKS} from './tbsCloseRules.js';
export const REVIEW_STATUS_LABELS={OPEN:'Pendiente',IN_REVIEW:'En gestión',NEEDS_CORRECTION:'En espera / corrección',RESOLVED:'Resuelto',APPROVED:'Aprobado'};
export const REVIEW_PRIORITY_LABELS={LOW:'Baja',NORMAL:'Normal',HIGH:'Alta',URGENT:'Urgente'};
export const isPendingReview=r=>!['RESOLVED','APPROVED'].includes(r.status);
export function prToday(date=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
export const requestedDate=r=>r.requested_on||(r.created_at?prToday(new Date(r.created_at)):'');
export const isCritical=r=>isPendingReview(r)&&['HIGH','URGENT'].includes(r.priority);
export const taskLabel=key=>CLOSE_TASKS.find(t=>t.key===key)?.title||'General / sin tarea';
export function reviewTracking(r,today=prToday()){
 const pending=isPendingReview(r);
 return {pending,critical:isCritical(r),overdue:pending&&!!r.due_date&&r.due_date<today,
  followUpDue:pending&&!!r.follow_up_on&&r.follow_up_on<=today,
  noPlan:pending&&(!r.assigned_to||!r.follow_up_on||!r.next_action?.trim()),unassigned:pending&&!r.assigned_to};
}
export function reviewTrackingTotals(rows,today=prToday()){
 const totals={pending:0,critical:0,overdue:0,followUpDue:0,noPlan:0,unassigned:0};
 rows.forEach(r=>{const flags=reviewTracking(r,today);Object.keys(totals).forEach(k=>{if(flags[k])totals[k]++});});return totals;
}
export function filterReviewTracking(rows,{search='',status='PENDING',person='ALL',client='ALL',priority='ALL',flag='ALL',actorId=null,clientNames={},today=prToday()}={}){
 const q=search.trim().toLocaleLowerCase();
 return rows.filter(r=>{
  const f=reviewTracking(r,today);
  return (client==='ALL'||r.client_id===client)&&(priority==='ALL'||r.priority===priority)
   &&(status==='ALL'||(status==='PENDING'?f.pending:r.status===status))
   &&(person==='ALL'||(person==='NONE'?!r.assigned_to:person==='MINE'?!!actorId&&r.assigned_to===actorId:r.assigned_to===person))
   &&(flag==='ALL'||!!f[flag])
   &&(!q||[clientNames[r.client_id],r.title,r.description,r.next_action,taskLabel(r.close_task_key)].some(s=>String(s||'').toLocaleLowerCase().includes(q)));
 }).sort((a,b)=>{
  const x=reviewTracking(a,today),y=reviewTracking(b,today);
  return Number(y.pending)-Number(x.pending)||Number(y.overdue)-Number(x.overdue)||Number(y.followUpDue)-Number(x.followUpDue)
   ||Number(y.critical)-Number(x.critical)||String(a.follow_up_on||'9999').localeCompare(String(b.follow_up_on||'9999'))
   ||String(b.created_at||'').localeCompare(String(a.created_at||''));
 });
}
export function reviewDraft(row={}){
 return {title:row.title||'',description:row.description||'',priority:row.priority||'HIGH',assigned_to:row.assigned_to||'',
  requested_on:requestedDate(row)||prToday(),follow_up_on:row.follow_up_on||'',due_date:row.due_date||'',next_action:row.next_action||'',
  close_task_key:row.close_task_key||'',status:row.status||'OPEN',resolution_note:row.resolution_note||''};
}
export function reviewPatch(draft,{creating=false,original=null,actorId=null}={}){
 const title=draft.title.trim(),description=draft.description.trim(),nextAction=draft.next_action.trim(),resolution=draft.resolution_note.trim();
 if(!title)throw Error('Escribe el asunto.');
 if(creating&&(!description||!draft.assigned_to||!draft.requested_on||!draft.follow_up_on||!nextAction))throw Error('Completa el detalle, responsable, fecha de solicitud, próxima acción y seguimiento.');
 if(draft.requested_on&&draft.follow_up_on&&draft.follow_up_on<draft.requested_on)throw Error('El seguimiento no puede ser anterior a la solicitud.');
 if(draft.requested_on&&draft.due_date&&draft.due_date<draft.requested_on&&draft.due_date!==original?.due_date)throw Error('La fecha límite no puede ser anterior a la solicitud.');
 if(draft.status==='RESOLVED'&&!resolution)throw Error('Documenta la solución antes de resolver.');
 const patch={title,description:description||null,priority:draft.priority,assigned_to:draft.assigned_to||null,requested_on:draft.requested_on||null,
  follow_up_on:draft.follow_up_on||null,due_date:draft.due_date||null,next_action:nextAction||null,close_task_key:draft.close_task_key||null,status:creating?'OPEN':draft.status,resolution_note:resolution||null};
 if(original&&draft.status!==original.status){
  if(draft.status==='RESOLVED'){patch.reviewed_by=actorId;patch.reviewed_at=new Date().toISOString();}
  else if(!isPendingReview(original)){patch.reviewed_by=null;patch.reviewed_at=null;patch.resolution_note=null;}
 }
 return patch;
}
export function reviewTrackingReport(rows,{month,clientNames={},people=[],today=prToday()}={}){
 const names=new Map(people.map(p=>[p.id,p.email]));
 const person=id=>id?(names.get(id)||'Usuario no disponible'):'Sin asignar';
 const totals=reviewTrackingTotals(rows,today);
 return [{name:'Resumen',rows:[['Periodo de cierre','Fecha de reporte'],[month,today],[],['Indicador','Cantidad'],['Asuntos incluidos',rows.length],['Pendientes',totals.pending],['Críticos',totals.critical],['Vencidos',totals.overdue],['Seguimiento hoy o vencido',totals.followUpDue],['Sin plan completo',totals.noPlan],['Sin responsable',totals.unassigned]]},
 {name:'Pendientes y seguimiento',rows:[['Asunto / ID','Cliente','Periodo','Tarea Monthly Close','Estado','Prioridad','Responsable','Solicitado por','Fecha solicitud','Fecha límite','Próximo seguimiento','Detalle solicitado','Próxima acción','Solución','Actualizado'],...rows.map(r=>[r.title+' | '+r.id,clientNames[r.client_id]||'',r.period_start||'',taskLabel(r.close_task_key),REVIEW_STATUS_LABELS[r.status]||r.status,REVIEW_PRIORITY_LABELS[r.priority]||r.priority,person(r.assigned_to),person(r.created_by),requestedDate(r),r.due_date||'',r.follow_up_on||'',r.description||'',r.next_action||'',r.resolution_note||'',r.updated_at?prToday(new Date(r.updated_at)):''])]}];
}
