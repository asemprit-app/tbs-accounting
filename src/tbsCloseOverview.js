import {closeTaskCounts,closeReportRequired} from './tbsCloseRules.js';
import {isCriticalReview} from './tbsCloseReviewWorkflow.js';

export const CLOSE_STATUS_LABELS=Object.freeze({
  NOT_STARTED:'No iniciado',IN_PROGRESS:'En proceso',
  READY_FOR_REVIEW:'Listo para revisión',CLOSED:'Aprobado',
});
export function buildCloseOverviewRows(clients=[],closes=[],tasks=[],reviews=[]){
  const byClient=new Map(closes.map(c=>[c.client_id,c]));
  const byClose=new Map();
  for(const task of tasks){
    const arr=byClose.get(task.close_id)||[];
    arr.push(task);
    byClose.set(task.close_id,arr);
  }
  const criticalByClient=new Map();
  for(const issue of reviews){
    if(isCriticalReview(issue))criticalByClient.set(issue.client_id,(criticalByClient.get(issue.client_id)||0)+1);
  }
  return clients.map(client=>{
    const close=byClient.get(client.id)||null;
    const status=close?.status||'NOT_STARTED';
    const reportRequired=closeReportRequired(client.financial_reports_required,close);
    const counts=closeTaskCounts(close?byClose.get(close.id)||[]:[],reportRequired);
    const critical=criticalByClient.get(client.id)||0;
    return {
      clientId:client.id,clientName:client.name,closeId:close?.id||null,
      status,statusLabel:CLOSE_STATUS_LABELS[status]||status,
      done:counts.done,notApplicable:counts.notApplicable,
      completed:counts.completed,total:counts.total,reportRequired,
      pending:counts.pending,progress:Math.round(counts.completed/counts.total*100),
      critical,preparerId:close?.assigned_to||null,updatedAt:close?.updated_at||null,
      actionRequired:critical>0||(status==='IN_PROGRESS'&&counts.pending===0),
    };
  });
}
export function closeOverviewTotals(rows=[]){
  return {
    clients:rows.length,
    notStarted:rows.filter(r=>r.status==='NOT_STARTED').length,
    inProgress:rows.filter(r=>r.status==='IN_PROGRESS').length,
    ready:rows.filter(r=>r.status==='READY_FOR_REVIEW').length,
    approved:rows.filter(r=>r.status==='CLOSED').length,
    withCritical:rows.filter(r=>r.critical>0).length,
    needSubmit:rows.filter(r=>r.status==='IN_PROGRESS'&&r.pending===0&&r.critical===0).length,
  };
}

export const CLOSE_COLUMN_FILTER_LABELS=Object.freeze({
 reportRequired:'Reportes financieros',progress:'Progreso',doneNA:'Hecho / N/A',
 pending:'Pendientes',critical:'Críticos',preparer:'Responsable',
});
export function closePreparerLabel(staff,id){
 return id?(staff.get(id)||'Usuario no disponible'):'Sin asignar';
}
const allOption=['ALL','Todos'];
const numbers=(rows,key,suffix='')=>[...new Set(rows.map(row=>Number(row[key])||0))].sort((a,b)=>a-b).map(n=>[String(n),String(n)+suffix]);
const doneKey=row=>String(row.done||0)+' / '+String(row.notApplicable||0);
export function closeColumnOptions(rows=[],staff=new Map()){
 const preparers=[...new Set(rows.map(row=>row.preparerId).filter(Boolean))]
  .map(id=>[id,closePreparerLabel(staff,id)])
  .sort((a,b)=>a[1].localeCompare(b[1],'es'));
 const donePairs=[...new Set(rows.map(doneKey))].sort((a,b)=>{
  const [ad,an]=a.split(' / ').map(Number),[bd,bn]=b.split(' / ').map(Number);
  return ad-bd||an-bn;
 });
 return {
  reportRequired:[allOption,['YES','Sí'],['NO','No aplica']],
  progress:[allOption,['INCOMPLETE','Menos de 100%'],['COMPLETE','100%'],...numbers(rows,'progress','%').filter(([key])=>key!=='100')],
  doneNA:[allOption,['WITH_NA','Con N/A'],['WITHOUT_NA','Sin N/A'],...donePairs.map(key=>[key,key])],
  pending:[allOption,['POSITIVE','Con pendientes'],['0','0'],...numbers(rows,'pending').filter(([key])=>key!=='0')],
  critical:[allOption,['POSITIVE','Con críticos'],['0','0'],...numbers(rows,'critical').filter(([key])=>key!=='0')],
  preparer:[allOption,['NONE','Sin asignar'],...preparers],
 };
}
const searchKey=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().trim();
export function filterCloseOverviewRows(rows=[],{search='',filter='ALL',columns={},selection={},sort=null,staff=new Map()}={}){
 const q=searchKey(search);
 const value=key=>columns[key]||'ALL';
 const matchNumber=(key,row)=>value(key)==='ALL'||(value(key)==='POSITIVE'?Number(row[key])>0:Number(row[key])===Number(value(key)));
 return rows.filter(row=>{
  if(q&&!searchKey(row.clientName).includes(q))return false;
  if(Object.entries(selection).some(([key,values])=>Array.isArray(values)&&!values.includes(closeHeaderValue(row,key))))return false;
  if(filter!=='ALL'&&(filter==='CRITICAL'?row.critical<=0:row.status!==filter))return false;
  if(value('reportRequired')!=='ALL'&&(row.reportRequired!==false)!==(value('reportRequired')==='YES'))return false;
  const progress=value('progress');
  if(progress!=='ALL'&&!(progress==='COMPLETE'?row.progress===100:progress==='INCOMPLETE'?row.progress<100:row.progress===Number(progress)))return false;
  const done=value('doneNA');
  if(done!=='ALL'&&!(done==='WITH_NA'?row.notApplicable>0:done==='WITHOUT_NA'?row.notApplicable===0:doneKey(row)===done))return false;
  if(!matchNumber('pending',row)||!matchNumber('critical',row))return false;
  const preparer=value('preparer');
  if(preparer!=='ALL'&&(preparer==='NONE'?Boolean(row.preparerId):row.preparerId!==preparer))return false;
  return true;
 }).sort((a,b)=>{
  if(sort?.key&&Object.hasOwn(CLOSE_HEADER_LABELS,sort.key)&&['asc','desc'].includes(sort.direction)){
   const cmp=compareCloseHeader(a,b,sort.key,staff);
   if(cmp)return sort.direction==='desc'?-cmp:cmp;
   return collator.compare(a.clientName,b.clientName)||String(a.clientId||'').localeCompare(String(b.clientId||''));
  }
  if(a.critical!==b.critical)return b.critical-a.critical;
  const rank={NOT_STARTED:0,IN_PROGRESS:1,READY_FOR_REVIEW:2,CLOSED:3};
  return (rank[a.status]??4)-(rank[b.status]??4)||a.clientName.localeCompare(b.clientName,'es');
 });
}
export function describeCloseColumnFilters(columns={},options={}){
 return Object.entries(CLOSE_COLUMN_FILTER_LABELS).flatMap(([key,label])=>{
  const value=columns[key];if(!value||value==='ALL')return [];
  return [label+': '+(options[key]?.find(([id])=>id===value)?.[1]||'Valor seleccionado')];
 }).join(' | ');
}

export const CLOSE_HEADER_LABELS=Object.freeze({client:'Cliente',reportRequired:'Reportes financieros',status:'Estado',...CLOSE_COLUMN_FILTER_LABELS});
const collator=new Intl.Collator('es-PR',{sensitivity:'base',numeric:true});
export const isNumericCloseHeader=key=>['progress','doneNA','pending','critical'].includes(key);
export function closeHeaderValue(row,key){
 switch(key){
  case 'client':return String(row.clientName||'Sin nombre');
  case 'reportRequired':return row.reportRequired!==false?'YES':'NO';
  case 'status':return row.status||'NOT_STARTED';
  case 'doneNA':return doneKey(row);
  case 'preparer':return row.preparerId||'NONE';
  case 'progress':case 'pending':case 'critical':return String(Number(row[key])||0);
  default:return '';
 }
}
export function closeHeaderValueLabel(key,value,staff=new Map()){
 if(key==='status')return CLOSE_STATUS_LABELS[value]||value;
 if(key==='reportRequired')return value==='YES'?'Sí':'No aplica';
 if(key==='preparer')return closePreparerLabel(staff,value==='NONE'?null:value);
 return key==='progress'?value+'%':value;
}
function compareHeaderValues(key,a,b,staff){
 if(key==='doneNA'){
  const [ad,an]=a.split(' / ').map(Number),[bd,bn]=b.split(' / ').map(Number);
  return ad-bd||an-bn;
 }
 if(isNumericCloseHeader(key))return Number(a)-Number(b);
 return collator.compare(closeHeaderValueLabel(key,a,staff),closeHeaderValueLabel(key,b,staff));
}
export function compareCloseHeader(a,b,key,staff=new Map()){
 return compareHeaderValues(key,closeHeaderValue(a,key),closeHeaderValue(b,key),staff);
}
export function closeHeaderValues(rows=[],staff=new Map()){
 return Object.fromEntries(Object.keys(CLOSE_HEADER_LABELS).map(key=>[
  key,[...new Set(rows.map(row=>closeHeaderValue(row,key)))].sort((a,b)=>compareHeaderValues(key,a,b,staff)).map(value=>[value,closeHeaderValueLabel(key,value,staff)]),
 ]));
}
export function describeCloseHeaderSelection(selection={},sort=null,staff=new Map()){
 const filters=Object.entries(CLOSE_HEADER_LABELS).flatMap(([key,label])=>{
  const values=selection[key];if(!Array.isArray(values))return [];
  if(!values.length)return [label+': Ninguno'];
  const labels=values.slice(0,3).map(v=>String(closeHeaderValueLabel(key,v,staff)).slice(0,60));
  const suffix=values.length>3?' y '+(values.length-3)+' más':'';
  return [label+': '+labels.join(', ')+suffix];
 });
 if(sort?.key&&Object.hasOwn(CLOSE_HEADER_LABELS,sort.key)){
  const numeric=isNumericCloseHeader(sort.key);
  const order=sort.direction==='desc'?(numeric?'Mayor a menor':'Z a A'):(numeric?'Menor a mayor':'A a Z');
  filters.push('Orden: '+CLOSE_HEADER_LABELS[sort.key]+' ('+order+')');
 }
 return filters.join(' | ');
}
export function searchCloseHeaderValues(options=[],query=''){
 const q=searchKey(query);
 return options.filter(([,label])=>!q||searchKey(label).includes(q));
}
export function toggleCloseHeaderValues(selected=[],values=[],checked){
 const next=new Set(selected);for(const value of values){if(checked)next.add(value);else next.delete(value);}return [...next];
}
