// Client portal ("Mi negocio"): monthly KPI snapshots and anonymous sector benchmarks.
// Snapshots reuse executiveMetrics(), so the portal shows the same numbers as the
// Executive Financial Report. Benchmarks come only from the tbs_portal_benchmarks
// RPC, which returns aggregates (never another client's values) for groups of 5+.
import {operationalMonthEntries} from './tbsOperationalMetrics.js';
import {executiveMetrics} from './tbsExecutiveReportRules.js';

export const PORTAL_MONTHS=12;
export const MIN_BENCHMARK_PEERS=5;

export const BENCHMARK_SECTORS=Object.freeze({
 salud:'Salud',
 alimentos:'Alimentos',
 inmuebles_hospedaje:'Inmuebles y hospedaje',
 oficios_tecnicos:'Oficios y servicios técnicos',
});

// Ratios only: benchmarks never expose amounts that reveal a peer's size.
export const BENCHMARK_METRICS=Object.freeze([
 {key:'net_margin',label:'Margen neto',higherIsBetter:true,meaning:'Ganancia neta como % de ventas.'},
 {key:'gross_margin',label:'Margen bruto',higherIsBetter:true,meaning:'Ventas menos costo de ventas, como % de ventas.'},
 {key:'expenses_to_revenue',label:'Gastos como % de ventas',higherIsBetter:false,meaning:'Costos y gastos totales del mes divididos entre ventas.'},
]);

export const SUMMARY_METRICS=Object.freeze([
 {key:'revenue',label:'Ventas',kind:'money'},
 {key:'net_income',label:'Ganancia neta',kind:'money'},
 {key:'net_margin',label:'Margen neto',kind:'pct'},
 {key:'cash',label:'Efectivo',kind:'money'},
 {key:'receivables',label:'Cuentas por cobrar',kind:'money'},
]);

const pad=n=>String(n).padStart(2,'0');
export function monthStart(dateText){
 const m=/^(\d{4})-(\d{2})/.exec(String(dateText||''));
 return m?m[1]+'-'+m[2]+'-01':null;
}
export function monthEnd(periodStart){
 const [y,m]=periodStart.split('-').map(Number);
 const last=new Date(Date.UTC(y,m,0)).getUTCDate();
 return y+'-'+pad(m)+'-'+pad(last);
}
// The last `count` calendar months ending with the month of endDate, oldest first.
export function portalMonthWindows(endDate,count=PORTAL_MONTHS){
 const start=monthStart(endDate);
 if(!start)return [];
 let [y,m]=start.split('-').map(Number);
 const out=[];
 for(let i=0;i<count;i++){
  const periodStart=y+'-'+pad(m)+'-01';
  out.unshift({periodStart,from:periodStart,to:monthEnd(periodStart)});
  m-=1;if(m===0){m=12;y-=1;}
 }
 return out;
}

export function portalMetrics(financials={}){
 const base=executiveMetrics(financials);
 return {
  revenue:base.revenue,
  expenses:base.expenses,
  other_income:base.other_income,
  net_income:base.net_income,
  net_margin:base.net_margin,
  gross_margin:base.gross_margin,
  expenses_to_revenue:base.expensesToRevenue,
  cash:base.cash,
  cash_movement:base.cash_movement,
  receivables:base.receivables,
  liabilities:base.liabilities,
  assets:base.assets,
 };
}

// Rows for tbs_client_health_snapshots. Months with no recorded P&L activity are
// stored as incomplete, so benchmarks and the portal skip them.
export function buildPortalSnapshotRows(clientId,endDate,financialsForRange,count=PORTAL_MONTHS,definitions=[],values=[]){
 if(!clientId||typeof financialsForRange!=='function')return [];
 return portalMonthWindows(endDate,count).map(w=>{
  const f=financialsForRange(w.from,w.to)||{};
  return {
   client_id:clientId,
   period_start:w.periodStart,
   data_complete:Boolean(f.periodRecords),
   metrics:{...portalMetrics(f),operational:operationalMonthEntries(definitions,values,w.periodStart,clientId)},
   calculated_at:new Date().toISOString(),
  };
 });
}

// Traffic light against the sector quartiles: green on the favorable side of the
// median, yellow between the median and the unfavorable quartile, red beyond it.
export function benchmarkLight(metric,value,bench){
 if(value===null||value===undefined||!bench||bench.median===null||bench.median===undefined)return null;
 const v=Number(value),med=Number(bench.median),p25=Number(bench.p25),p75=Number(bench.p75);
 if(metric.higherIsBetter){
  if(v>=med)return 'green';
  return v>=p25?'yellow':'red';
 }
 if(v<=med)return 'green';
 return v<=p75?'yellow':'red';
}

export function benchmarkSentence(metric,value,bench){
 if(value===null||value===undefined)return 'Sin dato este mes.';
 if(!bench)return 'Aún no hay suficientes negocios similares para comparar.';
 const f=x=>Number(x).toFixed(1)+'%';
 return 'Tu '+metric.label.toLowerCase()+' es '+f(value)+'. La mitad de los negocios similares está entre '
  +f(bench.p25)+' y '+f(bench.p75)+' (mediana '+f(bench.median)+').';
}

export function latestCompleteSnapshot(rows){
 return (Array.isArray(rows)?rows:[])
  .filter(r=>r&&r.data_complete)
  .sort((a,b)=>String(b.period_start).localeCompare(String(a.period_start)))[0]||null;
}
