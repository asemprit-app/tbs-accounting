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
const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';

export default function TBSSupplierRetentions({clientId,services=[],businessName=''}) {
  const [supplierId,setSupplierId]=useState('all');
  const [period,setPeriod]=useState('all');
  const [showSuppliers,setShowSuppliers]=useState(true);
  const [showMonths,setShowMonths]=useState(true);
  const [showDetail,setShowDetail]=useState(false);
  const view=useMemo(()=>supplierRetentionDetails(services,{clientId,supplierId,period}),
    [services,clientId,supplierId,period]);
  const supplierName=view.suppliers.find(s=>s.id===supplierId)?.name||'Todos los suplidores';

  function exportCSV(){
    const rows=[
      ['Cliente',businessName||clientId],
      ['Suplidor',supplierName],['Período',period==='all'?'Todos':period],[],
      ['Suplidor','Fecha de servicio','Período','Factura / Referencia',...columns.map(c=>c.label)],
      ...view.lines.map(r=>[r.supplierName,r.date,r.period,r.invoiceNumber,
        ...columns.map(c=>r[c.key].toFixed(2))]),
      [],['TOTALES','','','',...columns.map(c=>view.totals[c.key].toFixed(2))],
    ];
    const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],
      {type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;
    a.download='Retenciones_Suplidores_'+(businessName||'Cliente').replace(/[^a-z0-9_-]/gi,'_')+
      '_'+(supplierId==='all'?'Todos':supplierId.replace(/[^a-z0-9_-]/gi,'_'))+
      '_'+(period==='all'?'Todos':period)+'.csv';
    document.body.appendChild(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function table(rows,{supplier=false,date=false,month=true,invoice=false,select=false}={}){
    return <div style={{overflowX:'auto',border:'1px solid #E2E8F0',borderRadius:7}}>
      <table style={{borderCollapse:'collapse',minWidth:'100%',width:'max-content'}}>
        <thead><tr>
          {supplier&&<th style={{...th,textAlign:'left'}}>Suplidor</th>}
          {date&&<th style={{...th,textAlign:'left'}}>Fecha</th>}
          {month&&<th style={{...th,textAlign:'left'}}>Período</th>}
          {invoice&&<th style={{...th,textAlign:'left'}}>Factura / Referencia</th>}
          {columns.map(c=><th style={th} key={c.key}>{c.label}</th>)}
          {select&&<th style={th}>Detalle</th>}
        </tr></thead>
        <tbody>
          {rows.map((r,i)=><tr key={(r.id||r.supplierId||r.period)+'-'+i}>
            {supplier&&<td style={{...td,textAlign:'left',fontWeight:600}}>{r.supplierName}</td>}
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
          {supplier&&<td style={{...td,textAlign:'left'}}>Total seleccionado</td>}
          {date&&<td style={td}/>}
          {month&&<td style={{...td,textAlign:'left'}}>{view.recordCount} registro(s)</td>}
          {invoice&&<td style={td}/>}
          {columns.map(c=><td style={{...td,fontWeight:700}} key={c.key}>{cash(view.totals[c.key])}</td>)}
          {select&&<td style={td}/>}
        </tr></tfoot>
      </table>
    </div>;
  }

  return <section aria-label="Retenciones por suplidor" style={{
    background:'#fff',border:'1px solid #E2E5E9',borderRadius:9,padding:16,marginBottom:16,
  }}>
    <div style={{display:'flex',alignItems:'start',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
      <div>
        <h3 style={{margin:'0 0 6px',fontSize:17}}>Retenciones por suplidor — Services</h3>
        <p style={{fontSize:12,color:'#64748B',lineHeight:1.55,maxWidth:760,margin:'0 0 14px'}}>
          Consulta los servicios FINAL con retención positiva de los suplidores de este cliente.
          Agrupa por suplidor y período; no incluye empleados de Services ni nóminas de Payroll
          para evitar duplicaciones.
        </p>
      </div>
      <button type="button" style={button} onClick={exportCSV}
        disabled={!view.lines.length}>Exportar detalle CSV</button>
    </div>
    <div style={{display:'flex',gap:12,alignItems:'end',flexWrap:'wrap',marginBottom:14}}>
      <label style={{fontSize:12,color:'#475569',display:'grid',gap:4,minWidth:250,flex:'1 1 250px'}}>
        Suplidor
        <select aria-label="Seleccionar suplidor para retenciones" style={{...field,width:'100%'}}
          value={supplierId} onChange={e=>setSupplierId(e.target.value)}>
          <option value="all">Todos los suplidores con retención</option>
          {view.suppliers.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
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
      <button type="button" style={button} onClick={()=>{setSupplierId('all');setPeriod('all');}}>
        Limpiar filtros</button>
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(175px,1fr))',
      gap:10,marginBottom:13}}>
      {[
        ['Suplidores con retención',view.supplierCount],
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
      ? <p style={{fontSize:13,color:'#64748B'}}>No se encontraron suplidores con retenciones
          en servicios FINAL para el período seleccionado.</p>
      : <>
        {supplierId==='all'&&<div style={{marginBottom:15}}>
          <button type="button" style={{...button,marginBottom:8,fontWeight:700}}
            onClick={()=>setShowSuppliers(v=>!v)}>
              {showSuppliers?'Ocultar':'Mostrar'} resumen por suplidor ({view.supplierRows.length})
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
