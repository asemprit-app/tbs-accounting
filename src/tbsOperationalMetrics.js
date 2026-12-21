// Independent operational production data; no journal entries or accounting
// account mappings are created by these functions.
export function isoMonth(value) {
 const match=String(value||'').match(/^([0-9]{4})-([0-9]{2})/);
 if(!match)return '';
 const year=Number(match[1]),month=Number(match[2]);
 if(year<2000||year>2100||month<1||month>12)return '';
 return match[1]+'-'+match[2]+'-01';
}
export function monthlyRange(from,to) {
 const a=isoMonth(from),b=isoMonth(to);
 if(!a||!b||a>b)return [];
 const result=[];let date=new Date(a+'T12:00:00Z');
 for(let i=0;i<240&&date.toISOString().slice(0,10)<=b;i++){
  result.push(date.toISOString().slice(0,10));
  date.setUTCMonth(date.getUTCMonth()+1);
 }
 return result;
}
export function fullCalendarMonths(from,to) {
 const months=monthlyRange(from,to);
 if(!months.length||from!==months[0])return false;
 const final=months[months.length-1],last=new Date(final+'T12:00:00Z');
 last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
 return to===last.toISOString().slice(0,10);
}
export function operationalMetricSummary(metrics=[],values=[],from='',to='',sales=null) {
 const months=monthlyRange(from,to);
 const keys=new Set(months);
 const fullMonths=fullCalendarMonths(from,to);
 const rows=[];
 for(const metric of metrics) {
  if(metric.active===false)continue;
  const records=(values||[]).filter(r=>r.metric_id===metric.id&&keys.has(r.period_month)&&r.value!==null&&r.value!==undefined&&r.value!==''&&Number.isFinite(Number(r.value)))
   .sort((a,b)=>a.period_month.localeCompare(b.period_month));
  if(!records.length)continue;
  const amounts=records.map(r=>Number(r.value)).filter(Number.isFinite);
  if(!amounts.length)continue;
  const aggregation=metric.aggregation||'sum';
  const result=aggregation==='average'
   ? amounts.reduce((a,b)=>a+b,0)/amounts.length
   : aggregation==='last'?amounts[amounts.length-1]
   : amounts.reduce((a,b)=>a+b,0);
  const coverageComplete=records.length===months.length&&fullMonths;
  const revenuePerUnit=coverageComplete&&aggregation==='sum'&&result>0&&
   sales!==null&&Number.isFinite(Number(sales))?Number(sales)/result:null;
  const first=amounts[0],last=amounts[amounts.length-1];
  rows.push({
   metricId:metric.id,name:metric.name,unit:metric.unit||'unidades',aggregation,
   result:Math.round(result*10000)/10000,periodCount:records.length,
   expectedMonths:months.length,coverageComplete,fullMonths,
   revenuePerUnit,trendPct:amounts.length>=2&&first!==0?(last-first)/Math.abs(first)*100:null,
   series:records.map(r=>({month:r.period_month,value:Number(r.value),notes:r.notes||''})),
  });
 }
 return rows;
}
export function operationalMetricFormat(amount,unit='') {
 if(amount===null||amount===undefined||!Number.isFinite(Number(amount)))return 'N/D';
 const number=new Intl.NumberFormat('es-PR',{maximumFractionDigits:2}).format(Number(amount));
 return unit==='%'?number+'%':number+(unit?' '+unit:'');
}

// Shared six-month chart model. A missing observation is never converted to zero.
// Snapshots contain only client-facing fields; internal notes never leave staff data.
const MONTH_LABELS=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
export function operationalMonthLabel(month){
 const normalized=isoMonth(month);
 return normalized?MONTH_LABELS[Number(normalized.slice(5,7))-1]+' '+normalized.slice(2,4):'';
}
const finiteValue=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));
export function operationalMonthEntries(definitions=[],values=[],month,clientId){
 const key=isoMonth(month);
 if(!key)return [];
 return definitions.filter(m=>m.active!==false&&(!clientId||!m.client_id||m.client_id===clientId)).flatMap(m=>{
  const observation=values.find(v=>v.metric_id===m.id&&isoMonth(v.period_month)===key&&(!clientId||!v.client_id||v.client_id===clientId)&&finiteValue(v.value));
  return observation?[{metricId:m.id,name:m.name,unit:m.unit||'unidades',aggregation:m.aggregation||'sum',value:Number(observation.value)}]:[];
 });
}
export function operationalChartMonths(endDate){
 const end=isoMonth(endDate);
 if(!end)return [];
 const start=new Date(end+'T12:00:00Z');
 start.setUTCMonth(start.getUTCMonth()-5);
 return monthlyRange(start.toISOString().slice(0,10),end);
}
export function operationalInsight(series,unit){
 const measured=series.filter(p=>finiteValue(p.value));
 if(!measured.length)return 'Sin mediciones disponibles.';
 const current=series.at(-1),last=measured.at(-1),previous=measured.at(-2);
 const currentText=current.value===null
  ? 'Sin medición en '+current.label+'. Último dato: '+operationalMetricFormat(last.value,unit)+' ('+last.label+').'
  : current.label+': '+operationalMetricFormat(current.value,unit)+'.';
 if(!previous)return currentText+' No hay otro mes medido para comparar.';
 const delta=last.value-previous.value;
 const rounded=Math.round(Math.abs(delta)*100)/100;
 if(rounded===0)return currentText+' Sin cambio frente a '+previous.label+'.';
 const amount=unit==='%'?operationalMetricFormat(rounded,'puntos porcentuales'):operationalMetricFormat(rounded,unit);
 return currentText+' '+(current.value===null?'El último dato '+(delta>0?'aumentó ':'disminuyó '):(delta>0?'Aumentó ':'Disminuyó '))+amount+' frente a '+previous.label+'.';
}
// The input contains only months the caller is entitled to use (approved snapshots in Mi negocio).
export function operationalChartRows(monthlyEntries=[],endDate){
 const months=operationalChartMonths(endDate);
 const eligible=monthlyEntries.filter(m=>months.includes(m.month)).sort((a,b)=>a.month.localeCompare(b.month));
 const metrics=new Map();
 for(const month of eligible)for(const entry of Array.isArray(month.entries)?month.entries:[]){
  if(!entry?.metricId||!finiteValue(entry.value))continue;
  metrics.set(entry.metricId,entry);
 }
 return [...metrics.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name),'es')).map(metric=>{
  const series=months.map(month=>{
   const entry=eligible.find(m=>m.month===month)?.entries?.find(e=>e.metricId===metric.metricId&&e.unit===metric.unit&&finiteValue(e.value));
   return {month,label:operationalMonthLabel(month),value:entry?Number(entry.value):null};
  });
  return {metricId:metric.metricId,name:metric.name,unit:metric.unit,series,analysis:operationalInsight(series,metric.unit)};
 });
}
export function operationalCharts(definitions,values,endDate){
 return operationalChartRows(operationalChartMonths(endDate).map(month=>({month,entries:operationalMonthEntries(definitions,values,month)})),endDate);
}
export function portalOperationalCharts(rows,endDate){
 return operationalChartRows((rows||[]).filter(r=>r.data_complete).map(r=>({month:r.period_start,entries:Array.isArray(r.metrics?.operational)?r.metrics.operational:[]})),endDate);
}
export function operationalCompact(value,unit=''){
 if(!finiteValue(value))return 'N/D';
 const n=Number(value);
 return new Intl.NumberFormat('es-PR',{notation:Math.abs(n)>=10000?'compact':'standard',maximumFractionDigits:2}).format(n)+(unit==='%'?'%':'');
}
