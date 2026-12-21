import React from 'react';
import {BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,ResponsiveContainer,ReferenceLine,Cell} from 'recharts';
import {operationalMetricFormat,operationalCompact} from './tbsOperationalMetrics.js';

export default function TBSOperationalKPICharts({rows=[]}){
 if(!rows.length)return <p style={{fontSize:13,color:'#64748B'}}>No hay mediciones operacionales disponibles en los últimos seis meses.</p>;
 return <>
  <p style={{fontSize:12,color:'#64748B',margin:'8px 0 12px'}}>Historial de seis meses calendario hasta el mes seleccionado. N/D = sin medición disponible. Las barras azules oscuras corresponden al mes seleccionado.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,340px),1fr))',gap:12}}>
   {rows.map(row=><article key={row.metricId} style={{border:'1px solid #DEE6EF',borderRadius:8,padding:12,minWidth:0}}>
    <div style={{fontSize:14,fontWeight:700,color:'#17365D',overflowWrap:'anywhere'}}>{row.name}</div>
    <div style={{display:'flex',alignItems:'baseline',gap:8,flexWrap:'wrap',marginTop:4}}>
     <strong style={{fontSize:21,color:'#17365D'}}>{operationalMetricFormat(row.series.at(-1)?.value,row.unit)}</strong>
     <span style={{fontSize:11,color:'#52647B'}}>Mes seleccionado</span>
    </div>
    <div style={{height:195,width:'100%',marginTop:4}}>
     <ResponsiveContainer width="100%" height="100%">
      <BarChart data={row.series} margin={{top:8,right:6,left:0,bottom:2}}>
       <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#DFE5ED"/>
       <XAxis dataKey="label" interval={0} tick={{fontSize:10}}/>
       <YAxis width={53} tick={{fontSize:10}} tickFormatter={v=>operationalCompact(v,row.unit)}/>
       <Tooltip formatter={v=>[operationalMetricFormat(v,row.unit),row.name]}/>
       <ReferenceLine y={0} stroke="#64748B"/>
       <Bar dataKey="value" isAnimationActive={false} maxBarSize={36}>
        {row.series.map((point,i)=><Cell key={point.month} fill={i===row.series.length-1?'#17365D':'#779BBB'}/>)}
       </Bar>
      </BarChart>
     </ResponsiveContainer>
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(6,minmax(0,1fr))',gap:3,padding:'5px 0 8px',fontSize:10.5,color:'#52647B',textAlign:'center'}}>
     {row.series.map(point=><div key={point.month} title={point.label+': '+operationalMetricFormat(point.value,row.unit)}><div>{point.label}</div><strong style={{color:'#17365D'}}>{operationalCompact(point.value,row.unit)}</strong></div>)}
    </div>
    <p style={{margin:'5px 0 0',fontSize:13,lineHeight:1.5,color:'#334155',borderTop:'1px solid #E4EBF2',paddingTop:9}}>{row.analysis}</p>
   </article>)}
  </div>
 </>;
}
