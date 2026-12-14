import {exportReportRows,exportReportSheets} from './tbsReportExport.js';
import React,{useMemo,useState} from 'react';
import {employeeRetentionDetails} from './tbsEmployeeRetentionDetails.js';

const fmt = value => Number(value||0).toLocaleString('en-US',{
  style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2,
});
const field={border:'1px solid #CBD5E1',borderRadius:6,padding:'7px 10px',background:'#fff',maxWidth:'100%'};
const button={border:'1px solid #CBD5E1',background:'#fff',color:'#17365D',borderRadius:6,padding:'7px 11px',cursor:'pointer'};
const th={padding:'8px 9px',borderBottom:'1px solid #DCE3EB',textAlign:'right',whiteSpace:'nowrap',background:'#F6F8FB',fontSize:12};
const td={padding:'8px 9px',borderBottom:'1px solid #E9EDF2',textAlign:'right',whiteSpace:'nowrap',fontSize:12.5,fontVariantNumeric:'tabular-nums'};
const desc={fontSize:12,color:'#64748B',lineHeight:1.55};
const columns=[
  {key:'gross',label:'Gross Pay'},
  {key:'ss',label:'SS retenido'},
  {key:'medicare',label:'Medicare retenido'},
  {key:'employeeFica',label:'FICA retenido total'},
  {key:'sinot',label:'SINOT retenido'},
  {key:'pr',label:'PR Tax retenido'},
  {key:'federal',label:'Federal Tax retenido'},
  {key:'employeeWithheld',label:'Total retenido empleado'},
  {key:'employerFica',label:'FICA patronal estimado'},
  {key:'employerSinot',label:'SINOT patronal estimado'},
];
const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';

export default function TBSEmployeeRetentions({clientId,employees=[],payrollRuns=[],payrollLines=[],businessName=''}) {
  const [employeeId,setEmployeeId]=useState('all');
  const [period,setPeriod]=useState('all');
  const [visibleDetail,setVisibleDetail]=useState(false);
  const [visibleMonth,setVisibleMonth]=useState(true);
  const [visibleEmployeeBreakdown,setVisibleEmployeeBreakdown]=useState(true);

  // All values are derived from this clientId's workspace props, never from
  // cross-client queries, and only FINAL payroll runs are eligible.
  const view=useMemo(()=>employeeRetentionDetails({
    employees,payrollRuns,payrollLines,
  },{employeeId,period}),[employees,payrollRuns,payrollLines,employeeId,period]);
  const selectedName=view.employees.find(e=>e.id===employeeId)?.name || 'Todos los empleados';

  function exportDetail(format='xlsx'){
    const rows=[
      ['Cliente',businessName||clientId],
      ['Empleado',selectedName],
      ['Período',period==='all'?'Todos los períodos':period],
      [],
      ['Empleado','Fecha de pago','Período','Fecha inicial nómina','Fecha final nómina',
        ...columns.map(c=>c.label)],
      ...view.lines.map(line=>[line.employeeName,line.date,line.period,line.runPeriodStart,line.runPeriodEnd,
        ...columns.map(c=>Number(line[c.key]||0))]),
      [],
      ['TOTALES','','','','',...columns.map(c=>Number(view.totals[c.key]||0))],
    ];
    exportReportRows(rows,'Retenciones_por_empleado_'+(businessName||'Cliente').replace(/[^a-z0-9_-]/gi,'_')+
      '_'+(employeeId==='all'?'Todos':employeeId.replace(/[^a-z0-9_-]/gi,'_'))+
      '_'+(period==='all'?'Todos':period),format,'Retenciones por empleado — '+businessName);
  }

  const valuesTable=(rows,{includeEmployee=false,includeDate=false,includePeriod=true,showButton=false}={})=>
    <div style={{overflowX:'auto',border:'1px solid #E6EAF0',borderRadius:7}}>
      <div className="tbs-table-scroll" tabIndex={0}>
<table style={{borderCollapse:'collapse',width:'max-content',minWidth:'100%'}}>
        <thead><tr>
          {includeEmployee&&<th style={{...th,textAlign:'left',position:'sticky',left:0,zIndex:1}}>Empleado</th>}
          {includeDate&&<th style={{...th,textAlign:'left'}}>Fecha de pago</th>}
          {includePeriod&&<th style={{...th,textAlign:'left'}}>Período</th>}
          {columns.map(col=><th key={col.key} style={th}>{col.label}</th>)}
          {showButton&&<th style={th}>Acción</th>}
        </tr></thead>
        <tbody>
          {rows.map((r,i)=><tr key={(r.employeeId||r.id||r.period||'row')+'-'+(r.period||r.date||'')+'-'+i}>
            {includeEmployee&&<td style={{...td,textAlign:'left',position:'sticky',left:0,background:'#fff'}}>
              <strong>{r.employeeName}</strong>
            </td>}
            {includeDate&&<td style={{...td,textAlign:'left'}}>{r.date}</td>}
            {includePeriod&&<td style={{...td,textAlign:'left'}}>{r.period}</td>}
            {columns.map(col=><td key={col.key} style={{...td,
              fontWeight:col.key==='employeeWithheld'?700:400}}>{fmt(r[col.key])}</td>)}
            {showButton&&<td style={td}><button type="button" style={button}
              onClick={()=>{setEmployeeId(r.employeeId);setVisibleDetail(true);}}>
              Seleccionar</button></td>}
          </tr>)}
        </tbody>
        <tfoot><tr style={{fontWeight:700,background:'#F6F8FB'}}>
          {includeEmployee&&<td style={{...td,textAlign:'left'}}>Totales seleccionados</td>}
          {includeDate&&<td style={td}></td>}
          {includePeriod&&<td style={{...td,textAlign:'left'}}>{view.checkCount} registros</td>}
          {columns.map(col=><td key={col.key} style={{...td,fontWeight:700}}>{fmt(view.totals[col.key])}</td>)}
          {showButton&&<td style={td}></td>}
        </tr></tfoot>
      </table>
</div>
    </div>;

  return <section style={{border:'1px solid #E2E5E9',borderRadius:9,padding:16,background:'#fff',marginBottom:16}}
    aria-label="Retenciones individuales de nómina">
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:12,flexWrap:'wrap',marginBottom:14}}>
      <div>
        <h3 style={{fontSize:17,margin:'0 0 5px'}}>Retenciones por empleado — Payroll</h3>
        <p style={{...desc,margin:0,maxWidth:780}}>
          Selecciona un empleado del cliente actual para consultar las retenciones en sus nóminas FINAL.
          El filtro no modifica las obligaciones generales ni distribuye los pagos del patrono entre empleados.
        </p>
      </div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" style={button} onClick={()=>exportDetail('xlsx')} disabled={!view.lines.length}>Exportar detalle Excel</button><button type="button" style={button} onClick={()=>exportDetail('pdf')} disabled={!view.lines.length}>Exportar detalle PDF</button></div>
    </div>

    <div style={{display:'flex',gap:12,alignItems:'end',flexWrap:'wrap',marginBottom:14}}>
      <label style={{fontSize:12,color:'#475569',display:'grid',gap:4,minWidth:250,flex:'1 1 250px'}}>
        Empleado
        <select aria-label="Seleccionar empleado para retenciones" value={employeeId} style={{...field,width:'100%'}}
          onChange={e=>setEmployeeId(e.target.value)}>
          <option value="all">Todos los empleados</option>
          {view.employees.map(e=><option key={e.id} value={e.id}>
            {e.name}{e.active?'':' (inactivo / histórico)'}
          </option>)}
        </select>
      </label>
      <label style={{fontSize:12,color:'#475569',display:'grid',gap:4,minWidth:155}}>
        Período (mes de pago)
        <select aria-label="Período de retenciones por empleado" value={period} style={{...field,width:'100%'}}
          onChange={e=>setPeriod(e.target.value)}>
          <option value="all">Todos los períodos</option>
          {view.periods.map(m=><option value={m} key={m}>{m}</option>)}
        </select>
      </label>
      <button type="button" style={button}
        onClick={()=>{setEmployeeId('all');setPeriod('all');}}>Limpiar filtros</button>
    </div>

    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:9,marginBottom:12}}>
      {[
        ['Gross Pay',fmt(view.totals.gross)],
        ['FICA empleado',fmt(view.totals.employeeFica)],
        ['SINOT empleado',fmt(view.totals.sinot)],
        ['PR Tax',fmt(view.totals.pr)],
        ['Federal Tax',fmt(view.totals.federal)],
        ['Total retenido empleado',fmt(view.totals.employeeWithheld)],
      ].map(([name,value])=><div key={name} style={{border:'1px solid #E4E9F1',borderRadius:8,
        padding:'11px 12px',background:'#F8FAFC'}}>
        <div style={{fontSize:11.5,color:'#64748B'}}>{name}</div>
        <div style={{fontSize:17,fontWeight:700,color:'#17365D',marginTop:6}}>{value}</div>
      </div>)}
    </div>
    <p style={{...desc,margin:'0 0 14px'}}>
      {view.employeeCount} empleado(s) con nómina FINAL · {view.checkCount} registro(s) en el filtro.
      La aportación patronal FICA/SINOT es estimada; pagos registrados, obligaciones manuales,
      contribuciones de Services y pagos a agencias permanecen en la matriz general.
    </p>

    {!view.lines.length
      ? <p style={{...desc,padding:'14px 0'}}>
          No hay nóminas FINAL para el empleado y período seleccionados. Las nóminas DRAFT no se incluyen.
        </p>
      : <>
          {employeeId==='all' && <div style={{marginBottom:15}}>
            <button type="button" style={{...button,fontWeight:700,marginBottom:8}}
              onClick={()=>setVisibleEmployeeBreakdown(v=>!v)}>
              {visibleEmployeeBreakdown?'Ocultar':'Mostrar'} resumen por empleado ({view.employeeRows.length})
            </button>
            {visibleEmployeeBreakdown&&valuesTable(view.employeeRows,
              {includeEmployee:true,includePeriod:false,showButton:true})}
          </div>}
          <div style={{marginBottom:15}}>
            <button type="button" style={{...button,fontWeight:700,marginBottom:8}}
              onClick={()=>setVisibleMonth(v=>!v)}>
              {visibleMonth?'Ocultar':'Mostrar'} resumen mensual ({view.monthlyRows.length})
            </button>
            {visibleMonth&&valuesTable(view.monthlyRows,{includePeriod:true})}
          </div>
          <div>
            <button type="button" style={{...button,fontWeight:700,marginBottom:8}}
              onClick={()=>setVisibleDetail(v=>!v)}>
              {visibleDetail?'Ocultar':'Mostrar'} retenciones por pago de nómina ({view.lines.length})
            </button>
            {visibleDetail&&valuesTable(view.lines,{includeEmployee:true,includeDate:true,includePeriod:true})}
          </div>
        </>}
  </section>;
}
