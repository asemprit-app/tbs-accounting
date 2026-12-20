import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  validCloseExportMonth,closeExportMonthDates,
  makeMonthlyCloseOverviewExport,monthlyCloseOverviewCsv,
  monthlyCloseOverviewFilename,createMonthlyCloseOverviewPdf,
} from '../src/tbsMonthlyCloseOverviewExport.js';

const clients=[
 {clientName:'Farmacia Del Pozo',status:'CLOSED',statusLabel:'Aprobado',done:9,notApplicable:1,
  completed:10,total:10,progress:100,pending:0,critical:0,preparerId:'user-1',updatedAt:'2026-11-30T15:00:00Z'},
 {clientName:'Pan Mi Sol',status:'IN_PROGRESS',statusLabel:'En proceso',done:7,notApplicable:1,
  completed:8,total:10,progress:80,pending:2,critical:1,preparerId:null,updatedAt:null},
 {clientName:'=HYPERLINK("http://danger","click")',status:'NOT_STARTED',statusLabel:'No iniciado',
  done:0,notApplicable:0,completed:0,total:10,progress:0,pending:10,critical:0,preparerId:null,updatedAt:null},
];
const stamp=new Date('2026-12-02T12:32:00Z');
const staff=new Map([['user-1','cfo@twelvestrategies.com']]);
function report(options={}){
 return makeMonthlyCloseOverviewExport({
  month:'2026-11',allRows:clients,visibleRows:clients,staff,generatedAt:stamp,
  ...options,
 });
}
test('validates the selected monthly period and calculates leap and non-leap month ends',()=>{
 assert.deepEqual(closeExportMonthDates('2026-11'),{from:'2026-11-01',to:'2026-11-30'});
 assert.deepEqual(closeExportMonthDates('2024-02'),{from:'2024-02-01',to:'2024-02-29'});
 assert.deepEqual(closeExportMonthDates('2026-02'),{from:'2026-02-01',to:'2026-02-28'});
 assert.equal(validCloseExportMonth('2026-13'),false);
 assert.equal(validCloseExportMonth('not-a-month'),false);
 assert.throws(()=>closeExportMonthDates('2026-00'),/valido/);
 assert.equal(monthlyCloseOverviewFilename('2026-11','pdf'),'Monthly_Close_CFO_Overview_2026-11.pdf');
 assert.equal(monthlyCloseOverviewFilename('2026-11','csv'),'Monthly_Close_CFO_Overview_2026-11.csv');
 assert.throws(()=>monthlyCloseOverviewFilename('2026-11','txt'),/admitido/);
});
test('report keeps global KPI summary but details only selected customer/status filter',()=>{
 const payload=report({visibleRows:[clients[1]],search:'Pan',filter:'CRITICAL'});
 assert.equal(payload.from,'2026-11-01');
 assert.equal(payload.to,'2026-11-30');
 assert.equal(payload.summary.clients,3);
 assert.equal(payload.summary.approved,1);
 assert.equal(payload.summary.withCritical,1);
 assert.equal(payload.displayed,1);
 assert.equal(payload.filterLabel,'Con asuntos criticos');
 assert.equal(payload.search,'Pan');
 assert.equal(payload.detail[0].client,'Pan Mi Sol');
 assert.equal(payload.detail[0].preparer,'Sin asignar');
 const csv=monthlyCloseOverviewCsv(payload);
 assert.match(csv,/"Total clientes","3"/);
 assert.match(csv,/"Clientes incluidos en detalle","1"/);
 assert.match(csv,/"Filtro de estado","Con asuntos criticos"/);
 assert.match(csv,/"Pan Mi Sol","En proceso","80","7","1","2","1","Sin asignar"/);
 assert.doesNotMatch(csv,/"Farmacia Del Pozo","Aprobado"/);
});
test('CSV escapes double quotes and spreadsheet formulas in customer data',()=>{
 const csv=monthlyCloseOverviewCsv(report());
 assert.match(csv,/'=HYPERLINK\(""http:\/\/danger"",""click""\)/);
 assert.match(csv,/"Farmacia Del Pozo","Aprobado","100","9","1","0","0","cfo@twelvestrategies.com"/);
 assert.match(csv,/"Periodo desde","2026-11-01"/);
 assert.match(csv,/"Periodo hasta","2026-11-30"/);
 assert.match(csv,/"Ultima actualizacion"/);
 assert.match(csv,/\r\n/);
});
test('native PDF has real non-empty pages, selected period, table headings, and page footer',()=>{
 const doc=createMonthlyCloseOverviewPdf(report());
 const bytes=Buffer.from(doc.output('arraybuffer'));
 assert.ok(bytes.length>2000);
 assert.match(bytes.subarray(0,15).toString('latin1'),/%PDF-1\./);
 const documentText=doc.internal.pages.slice(1).map(page=>page.join('\n')).join('\n');
 assert.match(documentText,/MONTHLY CLOSE - CFO OVERVIEW/);
 assert.match(documentText,/2026-11-01 al 2026-11-30/);
 assert.match(documentText,/Farmacia Del Pozo/);
 assert.match(documentText,/Pan Mi Sol/);
 assert.match(documentText,/Pagina 1 de/);
});
test('multipage PDF repeats table headings and never adds empty pages with 160 clients',()=>{
 const expanded=Array.from({length:160},(_,index)=>({
  ...clients[0],clientName:'Cliente '+String(index+1).padStart(3,'0')+
    ' con nombre comercial completo',status:'IN_PROGRESS',statusLabel:'En proceso',
 }));
 const doc=createMonthlyCloseOverviewPdf(report({allRows:expanded,visibleRows:expanded}));
 assert.ok(doc.getNumberOfPages()>=5);
 const headerCount=doc.internal.pages.slice(1).filter(page=>page.join('\n').includes('MONTHLY CLOSE - CFO OVERVIEW')).length;
 assert.equal(headerCount,doc.getNumberOfPages());
 const last=doc.internal.pages.at(-1).join('\n');
 assert.match(last,/Cliente 160/);
});
test('empty period and no filtered matches still export valid reports',()=>{
 const payload=report({allRows:[],visibleRows:[],search:'not found',filter:'CLOSED'});
 assert.equal(payload.summary.clients,0);
 assert.equal(payload.displayed,0);
 assert.match(monthlyCloseOverviewCsv(payload),/"Total clientes","0"/);
 const doc=createMonthlyCloseOverviewPdf(payload);
 assert.equal(doc.getNumberOfPages(),1);
 assert.match(doc.internal.pages[1].join('\n'),/No hay clientes/);
});
test('CFO Overview screen disables stale-month exports, honors current filters, and exposes both controls',()=>{
 const source=readFileSync(new URL('../src/TBSMonthlyCloseOverview.jsx',import.meta.url),'utf8');
 assert.match(source,/const canExport=!loading&&!error&&loadedMonth===month/);
 assert.match(source,/month,allRows:rows,visibleRows:visible,staff,search,filter/);
 assert.match(source,/value=\{month\}/);
 assert.match(source,/exportReport\('pdf'\)/);
 assert.match(source,/exportReport\('xlsx'\)/);
 assert.match(source,/disabled=\{!canExport\}/);
 assert.match(source,/exportReportSheets/);
 assert.equal(monthlyCloseOverviewFilename('2026-11','xlsx'),'Monthly_Close_CFO_Overview_2026-11.xlsx');
});

test('PDF and CSV include the applied header filter context and filtered detail only',()=>{
 const payload=report({visibleRows:[clients[1]],columnFilterLabel:'Pendientes: Con pendientes | Responsable: Sin asignar'});
 assert.equal(payload.displayed,1);
 assert.equal(payload.summary.clients,3);
 assert.match(monthlyCloseOverviewCsv(payload),/Filtros de encabezados/);
 assert.match(monthlyCloseOverviewCsv(payload),/Pendientes: Con pendientes/);
 const doc=createMonthlyCloseOverviewPdf(payload);
 const contents=doc.internal.pages.slice(1).map(page=>page.join('\n')).join('\n');
 assert.match(contents,/Pendientes: Con pendientes/);
 assert.match(contents,/Pan Mi Sol/);
 assert.doesNotMatch(contents,/Farmacia Del Pozo/);
});
