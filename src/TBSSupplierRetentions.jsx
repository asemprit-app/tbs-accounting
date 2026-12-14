import {exportReportRows,exportReportSheets} from './tbsReportExport.js';
import React,{useMemo,useState} from 'react';
import {supplierRetentionDetails} from './tbsSupplierRetentionDetails.js';

const cash=v=>Number(v||0).toLocaleString('en-US',{
  style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2,
});
const field={border:'1px solid #CBD5E1',borderRadius:6,padding:'8px 10px',maxWidth:'100%',background:'#fff'};
const button={border:'1px solid #CBD5E1',borderRadius:6,padding:'7px 11px',background:'#fff',color:'#17365D',cursor:'pointer'};
const th={fontSize:12,whiteSpace:'nowrap',textAlign:'right',padding:'9px 8px',borderBottom:'1px solid #DDE5EE',background:'#F5F7FA'};
const td={fontSize:12.5,whiteSpace:'nowrap',textAlign:'right',padding:'9px 8px',borderBottom:'1px solid #E9EDF2',fontVariantNumeric:'tabular-nums'};
const columns=[
  {key:'gross',label:'Servicios bruto'},
  {key:'retained',label:'Retención'},
  {key:'subtotal',label:'Servicios neto'},
  {key:'ivu',label:'IVU'},
  {key:'reimbursement',label:'Reembolsos'},
  {key:'net',label:'Total neto calculado'},
];
const typeLabel=type=>type==='employee'?'Employee (Services)':'Suplidor';
const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';

export default function TBSSupplierRetentions({clientId,services=[],businessName=''}) {
  const [supplierId,setSupplierId]=useState('all');
  const [period,setPeriod]=useState('all');
  const [resourceType,setResourceType]=useState('all');
  const [showSuppliers,setShowSuppliers]=useState(true);
  const [showMonths,setShowMonths]=useState(true);
  const [showDetail,setShowDetail]=useState(false);
  const view=useMemo(()=>supplierRetentionDetails(services,{clientId,supplierId,period,resourceType}),
    [services,clientId,supplierId,period,resourceType]);
  const supplierName=view.suppliers.find(s=>s.id===supplierId)?.name||'Todos los suplidores y empleados';

  function exportDetail(format='xlsx'){
    const rows=[
      ['Cliente',businessName||clientId],
      ['Beneficiario',supplierName],['Tipo',resourceType==='all'?'Todos':typeLabel(resourceType)],['Período',period==='all'?'Todos':period],[],
      ['Beneficiario','Tipo','Fecha de servicio','Período','Factura / Referencia',...columns.map(c=>c.label)],
      ...view.lines.map(r=>[r.supplierName,typeLabel(r.resourceType),r.date,r.period,r.invoiceNumber,
        ...columns.map(c=>r[c.key])]),
      [],['TOTALES','','','','',...columns.map(c=>view.totals[c.key])],
    ];
    exportReportRows(rows,'Retenciones_Suplidores_'+(businessName||'Cliente').replace(/[^a-z0-9_-]/gi,'_')+
      '_'+(supplierId==='all'?'Todos':supplierId.replace(/[^a-z0-9_-]/gi,'_'))+
      '_'+(period==='all'?'Todos':period),format,'Retenciones por suplidor y empleado — '+businessName);
  }

  function table(rows,{supplier=false,date=false,month=true,invoice=false,select=false}={}){
    return <div style={{overflowX:'auto',border:'1px solid #E2E8F0',borderRadius:7}}>
      <div className="tbs-table-scroll" tabIndex={0}>
<table style={{borderCollapse:'collapse',minWidth:'100%',width:'max-content'}}>
        <thead><tr>
          {supplier&&<><th style={{...th,textAlign:'left'}}>Beneficiario</th><th style={{...th,textAlign:'left'}}>Tipo</th></>}
          {date&&<th style={{...th,textAlign:'left'}}>Fecha</th>}
          {month&&<th style={{...th,textAlign:'left'}}>Período</th>}
          {invoice&&<th style={{...th,textAlign:'left'}}>Factura / Referencia</th>}
          {columns.map(c=><th style={th} key={c.key}>{c.label}</th>)}
          {select&&<th style={th}>Detalle</th>}
        </tr></thead>
        <tbody>
          {rows.map((r,i)=><tr key={(r.id||r.supplierId||r.period)+'-'+i}>
            {supplier&&<><td style={{...td,textAlign:'left',fontWeight:600}}>{r.supplierName}</td><td style={{...td,textAlign:'left'}}>{typeLabel(r.resourceType)}</td></>}
            {date&&<td style={{...td,textAlign:'left'}}>{r.date}</td>}
            {month&&<td style={{...td,textAlign:'left'}}>{r.period}</td>}
            {invoice&&<td style={{...td,textAlign:'left'}}>{r.invoiceNumber||'—'}</td>}
            {columns.map(c=><td style={{...td,fontWeight:c.key==='retained'?700:400}} key={c.key}>
              {cash(r[c.key])}</td>)}
            {select&&<td style={td}><button style={button} type="button"
              onClick={()=>{setSupplierId(r.supplierId);setShowDetail(true);}}>
                Seleccionar</button></td>}
          </tr>)}
        </tbody>
        <tfoot><tr style={{background:'#F5F7FA',fontWeight:700}}>
          {supplier&&<td colSpan={2} style={{...td,textAlign:'left'}}>Total seleccionado</td>}
          {date&&<td style={td}/>}
          {month&&<td style={{...td,textAlign:'left'}}>{view.recordCount} registro(s)</td>}
          {invoice&&<td style={td}/>}
          {columns.map(c=><td style={{...td,fontWeight:700}} key={c.key}>{cash(view.totals[c.key])}</td>)}
          {select&&<td style={td}/>}
        </tr></tfoot>
      </table>
</div>
    </div>;
  }

  return <section aria-label="Retenciones por suplidor" style={{
    background:'#fff',border:'1px solid #E2E5E9',borderRadius:9,padding:16,marginBottom:16,
  }}>
    <div style={{display:'flex',alignItems:'start',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
      <div>
        <h3 style={{margin:'0 0 6px',fontSize:17}}>Retenciones por suplidor y empleado — Services</h3>
        <p style={{fontSize:12,color:'#64748B',lineHeight:1.55,maxWidth:760,margin:'0 0 14px'}}>
          Consulta los registros FINAL con retención positiva de suplidores y empleados pagados mediante Services.
          Agrupa por beneficiario, tipo y período; las nóminas de Payroll se mantienen separadas.
        </p>
      </div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" style={button} onClick={()=>exportDetail('xlsx')} disabled={!view.lines.length}>Exportar detalle Excel</button><button type="button" style={button} onClick={()=>exportDetail('pdf')} disabled={!view.lines.length}>Exportar detalle PDF</button></div>
    </div>
    <div style={{display:'flex',gap:12,alignItems:'end',flexWrap:'wrap',marginBottom:14}}>
      <label style={{fontSize:12,color:'#475569',display:'grid',gap:4,minWidth:250,flex:'1 1 250px'}}>
        Beneficiario
        <select aria-label="Seleccionar suplidor para retenciones" style={{...field,width:'100%'}}
          value={supplierId} onChange={e=>setSupplierId(e.target.value)}>
          <option value="all">Todos con retención</option>
          {view.suppliers.filter(s=>resourceType==='all'||s.resourceType===resourceType).map(s=><option value={s.id} key={s.id}>{s.name} — {typeLabel(s.resourceType)}</option>)}
        </select>
      </label>
      <label style={{fontSize:12,color:'#475569',display:'grid',gap:4,minWidth:155}}>
        Tipo de beneficiario
        <select aria-label="Tipo de beneficiario" style={{...field,width:'100%'}} value={resourceType} onChange={e=>{setResourceType(e.target.value);setSupplierId('all');}}>
          <option value="all">Todos</option><option value="service_provider">Suplidores</option><option value="employee">Employees (Services)</option>
        </select>
      </label>
      <label style={{fontSize:12,color:'#475569',display:'grid',gap:4,minWidth:155}}>
        Período (mes del servicio)
        <select aria-label="Período de retenciones por suplidor" style={{...field,width:'100%'}}
          value={period} onChange={e=>setPeriod(e.target.value)}>
          <option value="all">Todos los períodos</option>
          {view.periods.map(m=><option value={m} key={m}>{m}</option>)}
        </select>
      </label>
      <button type="button" style={button} onClick={()=>{setSupplierId('all');setPeriod('all');setResourceType('all');}}>
        Limpiar filtros</button>
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(175px,1fr))',
      gap:10,marginBottom:13}}>
      {[
        ['Beneficiarios con retención',view.supplierCount],
        ['Servicios brutos',cash(view.totals.gross)],
        ['Total retenido',cash(view.totals.retained)],
        ['Servicios netos',cash(view.totals.subtotal)],
      ].map(([key,value])=><div key={key} style={{
        padding:'12px 13px',background:'#F8FAFC',border:'1px solid #E2E8F0',borderRadius:8,
      }}>
        <div style={{fontSize:12,color:'#64748B'}}>{key}</div>
        <div style={{fontSize:20,fontWeight:700,color:'#17365D',marginTop:6}}>{value}</div>
      </div>)}
    </div>
    <p style={{fontSize:12,color:'#64748B',lineHeight:1.5,margin:'0 0 13px'}}>
      {view.recordCount} servicio(s) FINAL con retención en el filtro.
      El total neto es calculado, no una confirmación de desembolso.
      Los pagos de retenciones a Hacienda y sus balances se mantienen en la matriz consolidada,
      sin distribuirlos automáticamente a suplidores.
    </p>
    {view.lines.length===0
      ? <p style={{fontSize:13,color:'#64748B'}}>No se encontraron suplidores o empleados con retenciones
          en servicios FINAL para el período seleccionado.</p>
      : <>
        {supplierId==='all'&&<div style={{marginBottom:15}}>
          <button type="button" style={{...button,marginBottom:8,fontWeight:700}}
            onClick={()=>setShowSuppliers(v=>!v)}>
              {showSuppliers?'Ocultar':'Mostrar'} resumen por beneficiario ({view.supplierRows.length})
          </button>
          {showSuppliers&&table(view.supplierRows,{supplier:true,month:false,select:true})}
        </div>}
        <div style={{marginBottom:15}}>
          <button type="button" style={{...button,marginBottom:8,fontWeight:700}}
            onClick={()=>setShowMonths(v=>!v)}>
              {showMonths?'Ocultar':'Mostrar'} resumen mensual ({view.monthlyRows.length})
          </button>
          {showMonths&&table(view.monthlyRows,{month:true})}
        </div>
        <div>
          <button type="button" style={{...button,marginBottom:8,fontWeight:700}}
            onClick={()=>setShowDetail(v=>!v)}>
              {showDetail?'Ocultar':'Mostrar'} detalle de servicios ({view.lines.length})
          </button>
          {showDetail&&table(view.lines,{supplier:true,date:true,month:true,invoice:true})}
        </div>
      </>}
  </section>;
}
