import TBSReviewTracking from './TBSReviewTracking.jsx';
import {exportReportSheets} from './tbsReportExport.js';
import React,{useEffect,useMemo,useState} from 'react';
import {supabase} from './supabaseClient';
import {buildCloseOverviewRows,closeOverviewTotals,closeColumnOptions,filterCloseOverviewRows,describeCloseColumnFilters,closePreparerLabel} from './tbsCloseOverview.js';
import {
 makeMonthlyCloseOverviewExport,
 createMonthlyCloseOverviewPdf,monthlyCloseOverviewFilename,validCloseExportMonth,
} from './tbsMonthlyCloseOverviewExport.js';

const panel={background:'#fff',border:'1px solid #DFE5ED',borderRadius:10,padding:18};
const input={padding:'9px 11px',borderRadius:6,border:'1px solid #CBD5E1',background:'#fff',color:'#1E293B'};
const headerField={...input,padding:'6px 7px',fontSize:11,minWidth:0,width:'100%',boxSizing:'border-box'};
const STATUS_OPTIONS=[['ALL','Todos'],['NOT_STARTED','No iniciados'],['IN_PROGRESS','En proceso'],['READY_FOR_REVIEW','Listos para revisión'],['CLOSED','Aprobados'],['CRITICAL','Con asuntos críticos']];
function HeaderSelect({label,value,options,onChange,disabled}){
  const active=value!=='ALL';
  return <select aria-label={'Filtrar '+label} title={'Filtrar '+label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}
    style={{...headerField,background:active?'#E7F2FF':'#fff',borderColor:active?'#2D6DA4':'#CBD5E1',fontWeight:active?650:400}}>
    {!options.some(([key])=>key===value)&&<option value={value}>Sin coincidencias</option>}
    {options.map(([key,text])=><option key={key} value={key}>{text}</option>)}
  </select>;
}
const styles={
  NOT_STARTED:{color:'#64748B',background:'#F1F5F9'},
  IN_PROGRESS:{color:'#945000',background:'#FFF2D7'},
  READY_FOR_REVIEW:{color:'#175A96',background:'#E7F2FF'},
  CLOSED:{color:'#08744E',background:'#E7F6ED'},
};
function previousMonth(){
  const date=new Date();date.setDate(1);date.setMonth(date.getMonth()-1);
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
}
function monthLabel(month){
  const [y,m]=month.split('-').map(Number);
  return new Intl.DateTimeFormat('es-PR',{month:'long',year:'numeric'}).format(new Date(y,m-1,1));
}
async function pageThrough(makeQuery){
  const pageSize=1000,all=[];
  for(let page=0;page<500;page++){
    const result=await makeQuery().range(page*pageSize,(page+1)*pageSize-1);
    if(result.error)throw result.error;
    const block=result.data||[];
    all.push(...block);
    if(block.length<pageSize)return all;
  }
  throw new Error('Demasiados registros para cargar el resumen. Revise el período seleccionado.');
}
const userMessage=error=>error?.message||String(error);
export default function TBSMonthlyCloseOverview({clients=[],onOpenClient}){
  const [month,setMonth]=useState(previousMonth);
  const [data,setData]=useState({closes:[],tasks:[],reviews:[],staff:[]});
  const [loading,setLoading]=useState(true);
  const [actorId,setActorId]=useState(null);
  const [error,setError]=useState('');
  const [exportError,setExportError]=useState('');
  const [loadedMonth,setLoadedMonth]=useState('');
  const [reload,setReload]=useState(0);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('ALL');
  const [columnFilters,setColumnFilters]=useState({});
  const [view,setView]=useState('summary');
  const clientKey=clients.map(c=>c.id).join(',');

  useEffect(()=>{
    let active=true;
    async function load(){
      setLoading(true);setError('');setExportError('');
      try{
        // RLS permits only authorized TBS staff to read cross-client closes.
        const start=month+'-01';
        const [closes,reviews,staffResponse,authResponse]=await Promise.all([
          pageThrough(()=>supabase.from('tbs_monthly_closes')
            .select('id,client_id,period_start,status,assigned_to,updated_at,financial_reports_required_at_close')
            .eq('period_start',start).order('client_id')),
          pageThrough(()=>supabase.from('tbs_review_queue')
            .select('*')
            .eq('period_start',start).order('id')),
          supabase.rpc('tbs_staff_directory'),
          supabase.auth.getUser(),
        ]);
        if(staffResponse.error)throw staffResponse.error;
        const tasks=[];
        // Avoid huge query strings and 1,000-row API limits for many clients.
        for(let i=0;i<closes.length;i+=80){
          const ids=closes.slice(i,i+80).map(c=>c.id);
          tasks.push(...await pageThrough(()=>supabase.from('tbs_close_tasks')
            .select('close_id,task_key,status').in('close_id',ids).order('close_id')));
        }
        if(active){
          setActorId(authResponse.data?.user?.id||null);
          setData({closes,tasks,reviews,staff:staffResponse.data||[]});
          setLoadedMonth(month);
        }
      }catch(e){
        if(active){
          setError(userMessage(e));
          setLoadedMonth('');
        }
      }finally{
        if(active)setLoading(false);
      }
    }
    load();
    return()=>{active=false;};
  },[month,clientKey,reload]);

  const rows=useMemo(()=>buildCloseOverviewRows(clients,data.closes,data.tasks,data.reviews),[clients,data]);
  const totals=closeOverviewTotals(rows);
  const allowedReviews=useMemo(()=>{const ids=new Set(clients.map(c=>c.id));return data.reviews.filter(r=>ids.has(r.client_id));},[clients,data.reviews]);
  const staff=new Map(data.staff.map(p=>[p.id,p.email]));
  const columnOptions=closeColumnOptions(rows,staff);
  const visible=filterCloseOverviewRows(rows,{search,filter,columns:columnFilters});
  const columnFilterLabel=describeCloseColumnFilters(columnFilters,columnOptions);
  const activeFilterCount=Number(!!search.trim())+Number(filter!=='ALL')+Object.values(columnFilters).filter(v=>v&&v!=='ALL').length;
  const changeColumn=(key,value)=>setColumnFilters(prev=>({...prev,[key]:value}));
  function clearFilters(){setSearch('');setFilter('ALL');setColumnFilters({});}
  const headerColumns=[
    {key:'client',label:'Cliente',width:175},
    {key:'reportRequired',label:'Reportes financieros',width:128},
    {key:'status',label:'Estado',width:145},
    {key:'progress',label:'Progreso',width:115},
    {key:'doneNA',label:'Hecho / N/A',width:105},
    {key:'pending',label:'Pendientes',width:100},
    {key:'critical',label:'Críticos',width:100},
    {key:'preparer',label:'Responsable',width:160},
    {key:'action',label:'Acción',width:105},
  ];

  // Prevent exports of the previous period during a new period's initial render.
  // All exports are snapshots of the selected period and current visible filters.
  const canExport=!loading&&!error&&loadedMonth===month&&validCloseExportMonth(month);
  function exportReport(type){
    if(!canExport)return;
    setExportError('');
    try{
      const report=makeMonthlyCloseOverviewExport({
        month,allRows:rows,visibleRows:visible,staff,search,filter,columnFilterLabel,
      });
      const filename=monthlyCloseOverviewFilename(month,type);
      if(type==='pdf'){
        createMonthlyCloseOverviewPdf(report).save(filename);
      }else if(type==='xlsx'){
        exportReportSheets([
          {name:'Resumen',rows:[['Monthly Close - CFO Overview',report.month],['Desde',report.from],['Hasta',report.to],['Generado',report.generatedLabel],['Filtro',report.filterLabel],['Búsqueda',report.search],['Filtros de encabezados',report.columnFilterLabel||'Ninguno'],['Clientes incluidos',report.displayed],[],['Indicador','Cantidad'],...Object.entries(report.summary)]},
          {name:'Clientes',rows:[['Cliente','Reportes financieros','Estado','Progreso %','Tareas aplicables','Completadas','N/A','Pendientes','Críticos','Responsable','Actualizado'],...report.detail.map(r=>[r.client,r.reportRequired?'Sí':'No aplica',r.status,r.progress,r.total,r.done,r.notApplicable,r.pending,r.critical,r.preparer,r.updatedAt])]}
        ],filename,'xlsx','Monthly Close — CFO Overview');
      }else throw Error('Formato no admitido.');
    }catch(e){
      setExportError('No se pudo generar el reporte: '+userMessage(e));
    }
  }
  const cards=[
    {key:'ALL',label:'Total clientes',value:totals.clients},
    {key:'NOT_STARTED',label:'No iniciados',value:totals.notStarted},
    {key:'IN_PROGRESS',label:'En proceso',value:totals.inProgress},
    {key:'READY_FOR_REVIEW',label:'Listos para revisión',value:totals.ready},
    {key:'CLOSED',label:'Aprobados',value:totals.approved},
    {key:'CRITICAL',label:'Con asuntos críticos',value:totals.withCritical},
  ];
  return <section style={{maxWidth:1250}}>
    <h2 style={{marginTop:0,color:'#17365D'}}>Monthly Close — CFO Overview</h2>
    <p style={{fontSize:13,color:'#64748B',lineHeight:1.5}}>
      Resumen administrativo de cierres por cliente. Cada mes tiene 10 verificaciones, o 9 si el cliente no recibe reportes financieros:
      DONE y N/A cuentan como completas. Un asunto HIGH o URGENT pendiente bloquea el envío a revisión.
    </p>
    <div style={{...panel,display:'flex',gap:12,alignItems:'end',justifyContent:'space-between',flexWrap:'wrap',marginBottom:15}}>
      <div>
        <label style={{fontSize:12,color:'#475569',display:'block',marginBottom:5}}>Periodo del reporte (mes de cierre)</label>
        <input aria-label="Periodo del reporte" style={input} type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/>
      </div>
      <div style={{fontWeight:700,color:'#17365D',textTransform:'capitalize',fontSize:15}}>{monthLabel(month)}</div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
        <button type="button" style={{...input,cursor:loading?'default':'pointer',fontWeight:600,color:'#17365D'}} disabled={loading} onClick={()=>setReload(v=>v+1)}>Actualizar resumen</button>
        <button type="button" aria-label="Descargar CFO Overview en PDF" style={{...input,fontWeight:600,cursor:canExport?'pointer':'default',background:canExport?'#17365D':'#94A3B8',color:'#fff'}} disabled={!canExport} onClick={()=>exportReport('pdf')}>Descargar PDF</button>
        <button type="button" aria-label="Descargar CFO Overview en Excel" style={{...input,fontWeight:600,cursor:canExport?'pointer':'default',background:canExport?'#0F6E56':'#94A3B8',color:'#fff'}} disabled={!canExport} onClick={()=>exportReport('xlsx')}>Descargar Excel</button>
      </div>
    </div>
    <p style={{fontSize:12,color:'#64748B',margin:'-5px 0 15px'}}>
      PDF y Excel utilizan el mes seleccionado. Los indicadores generales incluyen todos los clientes; el detalle respeta todos los filtros de los encabezados. Utilice «Limpiar filtros» para exportar el listado completo.
    </p>
    {error&&<div role="alert" style={{...panel,marginBottom:15,color:'#B91C1C'}}>No se pudo cargar el resumen: {error}</div>}
    {exportError&&<div role="alert" style={{...panel,marginBottom:15,color:'#B91C1C'}}>{exportError}</div>}
    <div style={{display:'flex',gap:8,marginBottom:14,flexWrap:'wrap'}} aria-label="Vista CFO">
      {[["summary","Resumen de cierres"],["reviews","Asuntos y seguimiento ("+allowedReviews.filter(r=>!['RESOLVED','APPROVED'].includes(r.status)).length+")"]].map(([id,label])=><button key={id} type="button" aria-pressed={view===id} onClick={()=>setView(id)} style={{...input,background:view===id?'#17365D':'#fff',color:view===id?'#fff':'#17365D',fontWeight:650,cursor:'pointer'}}>{label}</button>)}
    </div>
    {view==='summary'&&<>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:10,marginBottom:15}}>
      {cards.map(card=><button type="button" key={card.key} onClick={()=>setFilter(card.key)}
        style={{...panel,display:'flex',flexDirection:'column',gap:5,textAlign:'left',cursor:'pointer',
          borderColor:filter===card.key?'#17365D':'#DFE5ED',
          boxShadow:filter===card.key?'0 0 0 1px #17365D':'none'}}>
        <span style={{fontSize:12,color:'#64748B'}}>{card.label}</span>
        <span style={{fontSize:24,fontWeight:750,color:card.key==='CRITICAL'&&card.value>0?'#AE3B22':'#17365D'}}>{loading?'…':card.value}</span>
      </button>)}
    </div>
    <div style={{...panel}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap',alignItems:'center',marginBottom:12}}>
        <div style={{fontSize:15,fontWeight:700,color:'#17365D'}}>Estado por cliente {loading?'':`(${visible.length})`}</div>
        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
          {activeFilterCount>0&&<span style={{fontSize:12,color:'#175A96',fontWeight:600}}>{activeFilterCount} filtro(s) activo(s)</span>}
          <button type="button" style={{...input,fontSize:12,cursor:'pointer',fontWeight:600}} disabled={!activeFilterCount} onClick={clearFilters}>Limpiar filtros</button>
        </div>
      </div>
      <div style={{overflowX:'auto'}}>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{width:'100%',minWidth:1150,tableLayout:'fixed',borderCollapse:'collapse',fontSize:12}}>
          <thead><tr style={{background:'#F1F5F9',textAlign:'left'}}>
            {headerColumns.map(({key,label,width})=>
              <th key={key} scope="col" style={{padding:'9px 8px',width,boxSizing:'border-box',verticalAlign:'top',background:'#F1F5F9'}}>
                <div style={{marginBottom:key==='action'?0:7,whiteSpace:'nowrap'}}>{label}</div>
                {key==='client'?<input aria-label="Buscar cliente" title="Filtrar Cliente" placeholder="Buscar cliente…" maxLength={150} value={search} disabled={loading} onChange={e=>setSearch(e.target.value)}
                  style={{...headerField,background:search.trim()?'#E7F2FF':'#fff',borderColor:search.trim()?'#2D6DA4':'#CBD5E1'}}/>:
                 key==='status'?<HeaderSelect label={label} value={filter} options={STATUS_OPTIONS} onChange={setFilter} disabled={loading}/>:
                 key!=='action'&&<HeaderSelect label={label} value={columnFilters[key]||'ALL'} options={columnOptions[key]} onChange={value=>changeColumn(key,value)} disabled={loading}/>}
              </th>)}
          </tr></thead>
          <tbody>{!loading&&visible.map(row=><tr key={row.clientId} style={{borderBottom:'1px solid #E2E8F0'}}>
            <td style={{padding:10,minWidth:160,fontWeight:600}}>{row.clientName}</td>
            <td style={{padding:10,whiteSpace:'nowrap'}}>{row.reportRequired?'Sí':'No aplica'}</td>
            <td style={{padding:10}}>
              <span style={{...(styles[row.status]||styles.NOT_STARTED),
                borderRadius:20,padding:'5px 8px',display:'inline-block',whiteSpace:'nowrap',
                fontSize:11,fontWeight:700}}>{row.statusLabel}</span>
            </td>
            <td style={{padding:10,minWidth:115}}>
              <div style={{display:'flex',justifyContent:'space-between',fontSize:11,marginBottom:4}}>
                <span>{row.completed}/{row.total}</span><span>{row.progress}%</span>
              </div>
              <div style={{background:'#E2E8F0',height:7,borderRadius:6,overflow:'hidden'}}>
                <div style={{width:`${row.progress}%`,background:row.status==='CLOSED'?'#0F6E56':'#2D6DA4',height:'100%'}}/>
              </div>
            </td>
            <td style={{padding:10,whiteSpace:'nowrap'}}>{row.done} / {row.notApplicable}</td>
            <td style={{padding:10,fontWeight:row.pending>0?700:400}}>{row.pending}</td>
            <td style={{padding:10,color:row.critical>0?'#B91C1C':'#64748B',fontWeight:row.critical>0?700:400}}>
              {row.critical>0?`${row.critical} requieren acción`:'0'}
            </td>
            <td style={{padding:10,minWidth:135,overflowWrap:'anywhere'}}>{closePreparerLabel(staff,row.preparerId)}</td>
            <td style={{padding:10}}>
              <button type="button" style={{background:'#17365D',color:'#fff',border:0,borderRadius:5,
                fontSize:12,padding:'7px 9px',cursor:'pointer',whiteSpace:'nowrap'}}
                onClick={()=>onOpenClient?.(row.clientId,month)}>Abrir cierre</button>
            </td>
          </tr>)}</tbody>
        </table>
</div>
        {loading&&<p style={{fontSize:13,color:'#64748B',padding:10}}>Consultando cierres de todos los clientes…</p>}
        {!loading&&!error&&visible.length===0&&<p style={{fontSize:13,color:'#64748B',padding:10}}>No hay clientes que coincidan con los filtros.</p>}
      </div>
      {!loading&&totals.needSubmit>0&&<div style={{marginTop:12,fontSize:12,color:'#805500'}}>
        {totals.needSubmit} cliente(s) completaron todas las tareas aplicables y todavía necesitan marcar Ready for review.
      </div>}
    </div>
    </>}
    {view==='reviews'&&!error&&loadedMonth===month&&<TBSReviewTracking key={month} month={month} rows={allowedReviews} clients={clients} people={data.staff} actorId={actorId}
      closedClientIds={data.closes.filter(c=>c.status==='CLOSED').map(c=>c.client_id)} loading={loading} onRefresh={()=>setReload(v=>v+1)}/>}
    {view==='reviews'&&loading&&loadedMonth!==month&&<p style={{fontSize:13,color:'#64748B'}}>Cargando asuntos del período…</p>}
    <p style={{fontSize:12,color:'#64748B'}}>
      Este panel refleja registros de Monthly Close y Review Queue; no certifica automáticamente
      las conciliaciones ni los estados financieros. Solo puede ser consultado por personal autorizado de TBS.
    </p>
  </section>;
}
