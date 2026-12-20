import {jsPDF} from 'jspdf';
import {assertNonblankPdfPages} from './tbsRegisterPdf.js';
import {closeOverviewTotals,closePreparerLabel} from './tbsCloseOverview.js';

const STATUS_FILTER_LABELS={
 ALL:'Todos',NOT_STARTED:'No iniciados',IN_PROGRESS:'En proceso',
 READY_FOR_REVIEW:'Listos para revision',CLOSED:'Aprobados',
 CRITICAL:'Con asuntos criticos',
};
const SUMMARY=[
 ['clients','Total clientes'],['notStarted','No iniciados'],
 ['inProgress','En proceso'],['ready','Listos para revision'],
 ['approved','Aprobados'],['withCritical','Con asuntos criticos'],
 ['needSubmit','Pendientes de enviar a revision'],
];
const DETAIL_HEADERS=[
 'Cliente','Estado','Progreso (%)','DONE','N/A','Pendientes',
 'Criticos','Responsable','Ultima actualizacion',
];
const labelDate=date=>{
 if(!date)return 'Sin actualizar';
 const d=new Date(date);
 return Number.isNaN(d.getTime())?'Sin actualizar':d.toLocaleString('es-PR',{
   year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
   timeZone:'America/Puerto_Rico',
 });
};
export function validCloseExportMonth(value){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(value||'')))return false;
 const year=Number(value.slice(0,4));
 return year>=2000&&year<=9999;
}
export function closeExportMonthDates(month){
 if(!validCloseExportMonth(month))throw new Error('Seleccione un mes de cierre valido.');
 const [year,number]=month.split('-').map(Number);
 return {from:month+'-01',to:month+'-'+String(new Date(year,number,0).getDate()).padStart(2,'0')};
}
export function monthlyCloseOverviewFilename(month,extension='pdf'){
 if(!validCloseExportMonth(month))throw new Error('Periodo de cierre invalido.');
 if(!['pdf','csv','xlsx'].includes(extension))throw new Error('Formato no admitido.');
 return 'Monthly_Close_CFO_Overview_'+month+'.'+extension;
}
export function makeMonthlyCloseOverviewExport({
 month,allRows=[],visibleRows=allRows,staff=new Map(),
 search='',filter='ALL',columnFilterLabel='',generatedAt=new Date(),
}={}){
 const {from,to}=closeExportMonthDates(month);
 const people=staff instanceof Map?staff:new Map((staff||[]).map(p=>[p.id,p.email]));
 const issuedAt=generatedAt instanceof Date?generatedAt:new Date(generatedAt);
 if(Number.isNaN(issuedAt.getTime()))throw new Error('La fecha de generacion no es valida.');
 const summary=closeOverviewTotals(allRows);
 const detail=visibleRows.map(row=>({
  client:row.clientName||'Sin nombre',
  status:row.statusLabel||row.status||'No iniciado',
  progress:Number(row.progress)||0,
  total:Number(row.total)||10,
  reportRequired:row.reportRequired!==false,
  done:Number(row.done)||0,
  notApplicable:Number(row.notApplicable)||0,
  pending:Number(row.pending)||0,
  critical:Number(row.critical)||0,
  preparer:closePreparerLabel(people,row.preparerId),
  updatedAt:labelDate(row.updatedAt),
 }));
 return {
  month,from,to,generatedAt:issuedAt.toISOString(),generatedLabel:labelDate(issuedAt),
  summary,detail,displayed:detail.length,
  search:String(search||'').trim(),
  filter:String(filter||'ALL'),
  filterLabel:STATUS_FILTER_LABELS[filter]||String(filter||'ALL'),
  columnFilterLabel:String(columnFilterLabel||'').trim(),
 };
}
function csvCell(value){
 const raw=String(value??'');
 // Protect spreadsheet users from CSV formula injection in customer names,
 // staff fields and other untrusted text, without changing numeric data.
 const text=/^\s*[=+@\-\t\r]/.test(raw)?"'"+raw:raw;
 return '"'+text.replace(/"/g,'""')+'"';
}
const line=cells=>cells.map(csvCell).join(',');
export function monthlyCloseOverviewCsv(report){
 const out=[
  line(['TWELVE BUSINESS STRATEGIES LLC']),
  line(['Monthly Close - CFO Overview']),
  line(['Periodo desde',report.from]),
  line(['Periodo hasta',report.to]),
  line(['Generado',report.generatedLabel]),
  line(['Filtro de estado',report.filterLabel]),
  line(['Busqueda de cliente',report.search||'Ninguna']),
  line(['Filtros de encabezados',report.columnFilterLabel||'Ninguno']),
  line(['Clientes incluidos en detalle',report.displayed]),
  '',
  line(['RESUMEN GLOBAL DEL PERIODO']),
  line(['Indicador','Cantidad']),
  ...SUMMARY.map(([field,label])=>line([label,report.summary[field]])),
  '',
  line(['DETALLE DE CLIENTES']),
  line(DETAIL_HEADERS),
  ...report.detail.map(row=>line([
   row.client,row.status,row.progress,row.done,row.notApplicable,
   row.pending,row.critical,row.preparer,row.updatedAt,
  ])),
  '',
  line(['Nota','El reporte refleja Monthly Close y Review Queue; no certifica conciliaciones ni estados financieros.']),
 ];
 return out.join('\r\n')+'\r\n';
}
const navy=[23,54,93],muted=[92,108,127],light=[238,243,249];
const pdfText=value=>String(value??'').normalize('NFKD')
 .replace(/[\u0300-\u036f]/g,'').replace(/[\u2013\u2014]/g,'-')
 .replace(/[\u2018\u2019]/g,"'").replace(/[\u2022]/g,'-')
 .replace(/[\r\n\t]+/g,' ').trim();
export function createMonthlyCloseOverviewPdf(report){
 const doc=new jsPDF({unit:'pt',format:'letter',orientation:'landscape',compress:false});
 const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight();
 const left=32,right=width-32,usable=right-left,bottom=height-47;
 const columns=[
  {key:'client',title:'Cliente',w:177},
  {key:'status',title:'Estado',w:95},
  {key:'progress',title:'Progreso',w:56},
  {key:'doneNA',title:'DONE / N/A',w:66},
  {key:'pending',title:'Pend.',w:47},
  {key:'critical',title:'Criticos',w:46},
  {key:'preparer',title:'Responsable',w:150},
  {key:'updatedAt',title:'Actualizado',w:91},
 ];
 const totalW=columns.reduce((sum,c)=>sum+c.w,0);
 if(Math.abs(totalW-usable)>.01)throw new Error('Los anchos del reporte PDF no caben en la pagina.');
 const setFont=(size=9,bold=false,color=navy)=>{
  doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);
 };
 let y=0;
 const title='MONTHLY CLOSE - CFO OVERVIEW';
 function header(isFirst){
  y=34;
  setFont(9,true);doc.text('TWELVE BUSINESS STRATEGIES LLC',left,y);
  setFont(14,true);doc.text(title,right,y,{align:'right'});
  y+=24;
  setFont(10,true);doc.text('Periodo: '+report.from+' al '+report.to,left,y);
  setFont(8,false,muted);
  doc.text('Generado: '+pdfText(report.generatedLabel),right,y,{align:'right'});
  y+=17;
  doc.setDrawColor(190,206,221);doc.line(left,y,right,y);y+=14;
  if(isFirst){
   setFont(8.5,false,muted);
   const context='Estado: '+pdfText(report.filterLabel)+'  |  Buscar: '+pdfText(report.search||'Sin filtro')+
     '  |  Clientes del detalle: '+report.displayed;
   const contextLines=doc.splitTextToSize(context+(report.columnFilterLabel?' | Otros filtros: '+pdfText(report.columnFilterLabel):''),usable);
   for(const txt of contextLines){doc.text(txt,left,y);y+=12;}
   y+=7;
   const gap=8,cardW=(usable-5*gap)/6;
   const metrics=SUMMARY.slice(0,6);
   metrics.forEach(([field,label],i)=>{
    const x=left+i*(cardW+gap);
    doc.setFillColor(...light);doc.roundedRect(x,y,cardW,59,5,5,'F');
    setFont(20,true);doc.text(String(report.summary[field]??0),x+10,y+29);
    setFont(8,false,muted);
    const captions=doc.splitTextToSize(pdfText(label),cardW-20);
    captions.slice(0,2).forEach((line,j)=>doc.text(line,x+10,y+43+j*9));
   });
   y+=70;
   setFont(8.5,false,muted);
   doc.text('Cierres completos, aun sin enviar a revision: '+report.summary.needSubmit,left,y);
   y+=21;
  }else{
   setFont(8.5,false,muted);doc.text('Continuacion del detalle de cierres',left,y);y+=18;
  }
 }
 function tableHeader(){
  const rowH=30;
  doc.setFillColor(...navy);doc.rect(left,y,usable,rowH,'F');
  let x=left;
  columns.forEach(col=>{
   const titleLines=doc.splitTextToSize(pdfText(col.title),col.w-9);
   setFont(8,true,[255,255,255]);
   titleLines.forEach((part,j)=>doc.text(part,x+5,y+12+j*10));
   x+=col.w;
  });
  y+=rowH;
 }
 function page(){
  doc.addPage();header(false);tableHeader();
 }
 header(true);
 tableHeader();
 const lineH=10.5;
 let alternate=false;
 if(!report.detail.length){
  setFont(9,false,muted);doc.text('No hay clientes que coincidan con los filtros actuales.',left+8,y+20);
  y+=40;
 }
 for(const row of report.detail){
  const cells={
   ...row,progress:row.progress+'%'+(row.reportRequired?'':' (9 tareas)'),doneNA:row.done+' / '+row.notApplicable,
   pending:String(row.pending),critical:String(row.critical),
  };
  const wraps=columns.map(col=>{
   setFont(8.1,false);
   return doc.splitTextToSize(pdfText(cells[col.key]),col.w-10);
  });
  const lineCount=Math.max(1,...wraps.map(v=>v.length));
  let offset=0;
  while(offset<lineCount){
   let fit=Math.floor((bottom-y-11)/lineH);
   if(fit<1){page();fit=Math.floor((bottom-y-11)/lineH);}
   if(fit<1)throw new Error('El diseno del PDF no deja espacio para las filas.');
   const drawn=Math.min(fit,lineCount-offset);
   const rowH=drawn*lineH+9;
   if(alternate){doc.setFillColor(248,250,252);doc.rect(left,y,usable,rowH,'F');}
   let x=left;
   wraps.forEach((parts,i)=>{
    setFont(8.1,false,[45,59,76]);
    parts.slice(offset,offset+drawn).forEach((text,j)=>doc.text(text,x+5,y+12+j*lineH));
    x+=columns[i].w;
   });
   y+=rowH;
   doc.setDrawColor(226,232,239);doc.line(left,y,right,y);
   offset+=drawn;
   if(offset<lineCount)page();
  }
  alternate=!alternate;
 }
 const pages=doc.getNumberOfPages();
 for(let pageNo=1;pageNo<=pages;pageNo++){
  doc.setPage(pageNo);
  doc.setDrawColor(211,222,232);doc.line(left,height-37,right,height-37);
  setFont(7.2,false,muted);
  doc.text('Fuente: Monthly Close y Review Queue - Resumen operativo; no certifica estados financieros.',left,height-23);
  doc.text('Pagina '+pageNo+' de '+pages,right,height-23,{align:'right'});
 }
 return assertNonblankPdfPages(doc);
}
