import React,{useEffect,useMemo,useState} from 'react';
import {supabase} from './supabaseClient';
import {BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,Legend,ResponsiveContainer,ReferenceLine} from 'recharts';
import TBSOperationalKPICharts from './TBSOperationalKPICharts.jsx';
import {portalOperationalCharts} from './tbsOperationalMetrics.js';
import {approvedPortalRows} from './tbsClientAccess.js';
import {BENCHMARK_METRICS,BENCHMARK_SECTORS,SUMMARY_METRICS,PORTAL_MONTHS,benchmarkLight,benchmarkSentence,latestCompleteSnapshot} from './tbsClientPortal.js';

const panel={background:'#fff',border:'1px solid #DFE5ED',borderRadius:9,padding:17,marginTop:14};
const moneyFmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
const money=x=>x===null||x===undefined?'N/D':moneyFmt.format(Number(x)||0);
const pct=x=>x===null||x===undefined?'N/D':Number(x).toFixed(1)+'%';
const LIGHT={green:{bg:'#EAF3DE',fg:'#27500A',label:'Verde'},yellow:{bg:'#FDF3D8',fg:'#7A5A00',label:'Amarillo'},red:{bg:'#FCEBEB',fg:'#791F1F',label:'Rojo'}};
const MONTHS=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const monthLabel=p=>{const [y,m]=String(p).split('-');return MONTHS[Number(m)-1]+' '+String(y).slice(2);};
const monthLong=p=>{const [y,m]=String(p).split('-');return ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][Number(m)-1]+' '+y;};

function Light({tone}){
 if(!tone)return null;
 const t=LIGHT[tone];
 return <span style={{background:t.bg,color:t.fg,borderRadius:12,padding:'2px 9px',fontSize:11.5,fontWeight:600}}>{t.label}</span>;
}

function RangeBar({metric,value,bench}){
 // A 0–100% style track scaled to the quartile range with margins on both sides.
 const lo=Math.min(Number(bench.p25),Number(value)),hi=Math.max(Number(bench.p75),Number(value));
 const span=Math.max(hi-lo,1),min=lo-span*0.25,max=hi+span*0.25;
 const pos=x=>((Number(x)-min)/(max-min)*100)+'%';
 return <div style={{position:'relative',height:26,margin:'10px 0 4px'}} aria-hidden="true">
  <div style={{position:'absolute',top:11,left:0,right:0,height:4,background:'#E5EAF0',borderRadius:2}}/>
  <div style={{position:'absolute',top:7,height:12,left:pos(bench.p25),width:`calc(${pos(bench.p75)} - ${pos(bench.p25)})`,background:'#C9D7E6',borderRadius:3}}/>
  <div style={{position:'absolute',top:4,height:18,width:2,left:pos(bench.median),background:'#52647B'}}/>
  <div style={{position:'absolute',top:3,width:14,height:14,marginLeft:-7,left:pos(value),borderRadius:7,background:'#17365D',border:'2px solid #fff',boxShadow:'0 0 0 1px #17365D'}}/>
 </div>;
}

export default function TBSClientPortal({clientId,businessName,isStaff=false}){
 const [rows,setRows]=useState([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [period,setPeriod]=useState('');
 const [bench,setBench]=useState({sector:null,metrics:{}});
 const [benchLoading,setBenchLoading]=useState(false);

 useEffect(()=>{
  let cancelled=false;
  (async()=>{
   setLoading(true);setError('');
   const {data,error:err}=await supabase.from('tbs_client_health_snapshots')
    .select('period_start,data_complete,metrics,calculated_at')
    .eq('client_id',clientId).order('period_start',{ascending:false}).limit(36);
   if(cancelled)return;
   // Clients only receive approved months through RLS; staff preview applies the same rule.
   let closes=[];
   if(!err&&isStaff){
    const res=await supabase.from('tbs_monthly_closes').select('period_start,status').eq('client_id',clientId);
    if(cancelled)return;
    if(res.error){setError(res.error.message);setRows([]);setLoading(false);return;}
    closes=res.data||[];
   }
   if(err){setError(err.message);setRows([]);}
   else{
    const list=isStaff?approvedPortalRows(data||[],closes):(data||[]);
    setRows(list);
    const latest=latestCompleteSnapshot(list);
    setPeriod(latest?.period_start||'');
   }
   setLoading(false);
  })();
  return ()=>{cancelled=true;};
 },[clientId,isStaff]);

 useEffect(()=>{
  if(!period){setBench({sector:null,metrics:{}});return;}
  let cancelled=false;
  (async()=>{
   setBenchLoading(true);
   const {data,error:err}=await supabase.rpc('tbs_portal_benchmarks',{p_client_id:clientId,p_period_start:period});
   if(cancelled)return;
   if(err){setBench({sector:null,metrics:{},error:err.message});}
   else{
    const metrics={};let sector=null;
    (data||[]).forEach(r=>{sector=r.sector||sector;if(r.metric)metrics[r.metric]={n:r.n,p25:r.p25,median:r.median,p75:r.p75};});
    setBench({sector,metrics});
   }
   setBenchLoading(false);
  })();
  return ()=>{cancelled=true;};
 },[clientId,period]);

 const complete=useMemo(()=>rows.filter(r=>r.data_complete).sort((a,b)=>a.period_start.localeCompare(b.period_start)),[rows]);
 const current=complete.find(r=>r.period_start===period)||null;
 const currentIndex=complete.findIndex(r=>r.period_start===period);
 const previous=currentIndex>0?complete[currentIndex-1]:null;
 const yearAgo=current?complete.find(r=>r.period_start===(Number(period.slice(0,4))-1)+period.slice(4)):null;
 const chartRows=useMemo(()=>{
  const end=currentIndex>=0?currentIndex+1:complete.length;
  return complete.slice(Math.max(0,end-PORTAL_MONTHS),end).map(r=>({label:monthLabel(r.period_start),Ventas:Number(r.metrics?.revenue)||0,'Ganancia neta':Number(r.metrics?.net_income)||0}));
 },[complete,currentIndex]);

 const operationalCharts=useMemo(()=>portalOperationalCharts(complete,period),[complete,period]);

 if(loading)return <div style={{fontSize:14,color:'#6B7280'}}>Cargando tu resumen…</div>;
 if(error)return <div role="alert" style={{background:'#FCEBEB',color:'#791F1F',padding:12,borderRadius:8,fontSize:14}}>No se pudo cargar el portal: {error}</div>;

 return <div style={{maxWidth:1080}}>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-end',gap:12,flexWrap:'wrap'}}>
   <div>
    <h2 style={{margin:0,color:'#17365D'}}>Mi negocio</h2>
    <div style={{fontSize:13,color:'#52647B',marginTop:4}}>{businessName} · Resultados preparados por Twelve Business Strategies</div>
   </div>
   {complete.length>0&&<label style={{fontSize:13,color:'#52647B'}}>Mes&nbsp;
    <select value={period} onChange={e=>setPeriod(e.target.value)} style={{padding:6,borderRadius:6,border:'1px solid #CBD5E1'}}>
     {[...complete].reverse().map(r=><option key={r.period_start} value={r.period_start}>{monthLong(r.period_start)}</option>)}
    </select>
   </label>}
  </div>

  {!current?<div style={panel}>
   <strong style={{color:'#17365D'}}>Tu resumen aún no está publicado.</strong>
   <p style={{fontSize:13,color:'#52647B',marginBottom:0}}>{isStaff
    ?'Solo se muestran meses con Monthly Close aprobado. Aprueba el cierre y publica desde Reports → Reporte Financiero Ejecutivo → "Publicar en portal del cliente".'
    :'TBS publicará aquí tus resultados mensuales al completar el cierre del mes.'}</p>
  </div>:<>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:12,marginTop:14}}>
    {SUMMARY_METRICS.map(m=>{
     const v=current.metrics?.[m.key];
     const p=previous?.metrics?.[m.key];
     const delta=m.kind==='money'&&p!==null&&p!==undefined&&v!==null&&v!==undefined?Number(v)-Number(p):null;
     return <div key={m.key} style={{background:'#fff',border:'1px solid #DFE5ED',borderRadius:9,padding:14}}>
      <div style={{fontSize:12,color:'#52647B'}}>{m.label}</div>
      <div style={{fontSize:21,fontWeight:700,color:'#17365D',marginTop:4}}>{m.kind==='pct'?pct(v):money(v)}</div>
      {delta!==null&&<div style={{fontSize:11.5,color:delta<0?'#9B3A25':'#27500A',marginTop:3}}>{delta<0?'▼ ':'▲ '}{money(Math.abs(delta))} vs. mes anterior</div>}
     </div>;
    })}
   </div>
   {yearAgo&&<div style={{fontSize:12.5,color:'#52647B',marginTop:8}}>
    Mismo mes del año pasado: ventas {money(yearAgo.metrics?.revenue)}, ganancia neta {money(yearAgo.metrics?.net_income)}.
   </div>}

   <div style={panel}>
    <strong style={{color:'#17365D'}}>Ventas y ganancia neta por mes</strong>
    <div style={{width:'100%',height:260,marginTop:10}}>
     <ResponsiveContainer width="100%" height="100%">
      <BarChart data={chartRows} margin={{top:8,right:8,left:4,bottom:4}}>
       <CartesianGrid strokeDasharray="3 3" vertical={false}/>
       <XAxis dataKey="label" tick={{fontSize:11}}/>
       <YAxis width={60} tick={{fontSize:11}} tickFormatter={v=>new Intl.NumberFormat('en-US',{notation:'compact'}).format(v)}/>
       <Tooltip formatter={v=>money(v)}/>
       <Legend wrapperStyle={{fontSize:12}}/>
       <ReferenceLine y={0} stroke="#566A7B"/>
       <Bar dataKey="Ventas" fill="#3C78AC" isAnimationActive={false}/>
       <Bar dataKey="Ganancia neta" fill="#237B70" isAnimationActive={false}/>
      </BarChart>
     </ResponsiveContainer>
    </div>
   </div>

   <div style={panel}>
    <strong style={{color:'#17365D'}}>Operational KPIs · Productividad del negocio</strong>
    <TBSOperationalKPICharts rows={operationalCharts}/>
   </div>

   <div style={panel}>
    <div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
     <strong style={{color:'#17365D'}}>Comparativa con negocios similares</strong>
     {bench.sector&&<span style={{fontSize:12.5,color:'#52647B'}}>Sector: {BENCHMARK_SECTORS[bench.sector]||bench.sector}</span>}
    </div>
    <p style={{fontSize:12.5,color:'#52647B',margin:'6px 0 4px'}}>Se compara contra clientes de TBS del mismo sector con contabilidad mensual y cierre aprobado. Solo se muestran rangos de grupos de 5 negocios o más; nunca datos de otro negocio.</p>
    {benchLoading?<div style={{fontSize:13,color:'#6B7280'}}>Calculando comparativa…</div>
     :bench.error?<div role="alert" style={{fontSize:13,color:'#791F1F'}}>No se pudo calcular la comparativa: {bench.error}</div>
     :!bench.sector?<div style={{fontSize:13,color:'#52647B'}}>Tu industria todavía no tiene un grupo de comparación. TBS te avisará cuando esté disponible.</div>
     :<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))',gap:12,marginTop:8}}>
      {BENCHMARK_METRICS.map(metric=>{
       const v=current.metrics?.[metric.key];
       const b=bench.metrics[metric.key];
       const tone=benchmarkLight(metric,v,b);
       return <div key={metric.key} style={{border:'1px solid #DEE6EF',borderRadius:8,padding:12}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
         <strong style={{fontSize:13.5,color:'#17365D'}}>{metric.label}</strong><Light tone={tone}/>
        </div>
        {b&&v!==null&&v!==undefined&&<RangeBar metric={metric} value={v} bench={b}/>}
        <div style={{fontSize:12.5,color:'#334155',lineHeight:1.5}}>{benchmarkSentence(metric,v,b)}</div>
        <div style={{fontSize:11.5,color:'#64748B',marginTop:4}}>{metric.meaning}{metric.higherIsBetter?' Más alto es mejor.':' Más bajo es mejor.'}</div>
       </div>;
      })}
     </div>}
   </div>
   <div style={{fontSize:11.5,color:'#64748B',marginTop:10}}>Cifras de meses con cierre contable aprobado por TBS. TBS ofrece gestión y consultoría empresarial; no sustituye servicios de un CPA licenciado.</div>
  </>}
 </div>;
}
