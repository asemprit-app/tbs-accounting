import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {closeColumnOptions,filterCloseOverviewRows,describeCloseColumnFilters,closeOverviewTotals,closeHeaderValues,describeCloseHeaderSelection,searchCloseHeaderValues,toggleCloseHeaderValues} from '../src/tbsCloseOverview.js';

const rows=[
 {clientName:'Hacienda Almácigo',status:'IN_PROGRESS',reportRequired:true,progress:80,done:7,notApplicable:1,pending:2,critical:2,preparerId:'u1'},
 {clientName:'Pan Mi Sol',status:'READY_FOR_REVIEW',reportRequired:true,progress:100,done:10,notApplicable:0,pending:0,critical:0,preparerId:'u2'},
 {clientName:'Atelier',status:'NOT_STARTED',reportRequired:false,progress:0,done:0,notApplicable:0,pending:9,critical:0,preparerId:null},
 {clientName:'Paradisus',status:'IN_PROGRESS',reportRequired:true,progress:50,done:5,notApplicable:0,pending:5,critical:1,preparerId:'u1'},
];
const staff=new Map([['u1','admin@example.com'],['u2','cfo@example.com']]);
const names=(filters={})=>filterCloseOverviewRows(rows,filters).map(r=>r.clientName);
test('header filters combine without changing source rows, summary or the default priority sort',()=>{
 assert.deepEqual(names(),['Hacienda Almácigo','Paradisus','Atelier','Pan Mi Sol']);
 assert.deepEqual(names({search:'almacigo',filter:'IN_PROGRESS',columns:{reportRequired:'YES',progress:'INCOMPLETE',doneNA:'WITH_NA',pending:'2',critical:'POSITIVE',preparer:'u1'}}),['Hacienda Almácigo']);
 assert.equal(closeOverviewTotals(rows).clients,4);
 assert.equal(rows.length,4);
});
test('every data heading can be independently filtered, including zero and no assigned person',()=>{
 assert.deepEqual(names({columns:{reportRequired:'NO'}}),['Atelier']);
 assert.deepEqual(names({columns:{progress:'COMPLETE'}}),['Pan Mi Sol']);
 assert.deepEqual(names({columns:{progress:'50'}}),['Paradisus']);
 assert.deepEqual(names({columns:{doneNA:'7 / 1'}}),['Hacienda Almácigo']);
 assert.deepEqual(names({columns:{pending:'0'}}),['Pan Mi Sol']);
 assert.deepEqual(names({columns:{critical:'0'}}),['Atelier','Pan Mi Sol']);
 assert.deepEqual(names({columns:{preparer:'NONE'}}),['Atelier']);
 assert.deepEqual(names({filter:'CRITICAL',columns:{preparer:'u1'}}),['Hacienda Almácigo','Paradisus']);
 assert.deepEqual(names({filter:'CLOSED',columns:{preparer:'u1'}}),[]);
});
test('header choices include available counts and staff; labels describe the filtered export',()=>{
 const opts=closeColumnOptions(rows,staff);
 assert.ok(opts.doneNA.some(([key])=>key==='7 / 1'));
 assert.ok(opts.preparer.some(([key,label])=>key==='u1'&&label==='admin@example.com'));
 assert.equal(opts.progress.filter(([key])=>key==='100'||key==='COMPLETE').length,1);
 assert.equal(describeCloseColumnFilters({pending:'POSITIVE',reportRequired:'NO',preparer:'NONE'},opts),'Reportes financieros: No aplica | Pendientes: Con pendientes | Responsable: Sin asignar');
});
test('the sticky table headers own the filter controls and filtered details feed both exports',()=>{
 const ui=readFileSync(new URL('../src/TBSMonthlyCloseOverview.jsx',import.meta.url),'utf8');
 assert.match(ui,/<thead>[\s\S]*?<TBSCloseHeaderFilter[\s\S]*?<\/thead>/);
 assert.match(ui,/onClick=\{clearFilters\}/);
 assert.match(ui,/filterCloseOverviewRows\(rows,\{search,filter,selection,sort,staff\}\)/);
 assert.match(ui,/month,allRows:rows,visibleRows:visible,staff,search,filter,columnFilterLabel/);
});

test('A–Z and Z–A sort by actual client or responsible label, with default priority order when cleared',()=>{
 assert.deepEqual(names({sort:{key:'client',direction:'asc'}}),['Atelier','Hacienda Almácigo','Pan Mi Sol','Paradisus']);
 assert.deepEqual(names({sort:{key:'client',direction:'desc'}}),['Paradisus','Pan Mi Sol','Hacienda Almácigo','Atelier']);
 const byPerson=filterCloseOverviewRows(rows,{staff,sort:{key:'preparer',direction:'asc'}}).map(r=>r.preparerId);
 assert.deepEqual(byPerson,['u1','u1','u2',null]);
 assert.deepEqual(names(),['Hacienda Almácigo','Paradisus','Atelier','Pan Mi Sol']);
});
test('numbers sort numerically, and the completed / N/A pair sorts by the two counts',()=>{
 assert.deepEqual(names({sort:{key:'progress',direction:'asc'}}),['Atelier','Paradisus','Hacienda Almácigo','Pan Mi Sol']);
 assert.deepEqual(names({sort:{key:'doneNA',direction:'desc'}}),['Pan Mi Sol','Hacienda Almácigo','Paradisus','Atelier']);
 const more=[{...rows[0],clientName:'Ten',critical:10},{...rows[0],clientName:'Two',critical:2}];
 assert.deepEqual(filterCloseOverviewRows(more,{sort:{key:'critical',direction:'asc'}}).map(r=>r.critical),[2,10]);
});
test('multi-value checkbox selections intersect across columns and preserve the sorted result',()=>{
 assert.deepEqual(names({selection:{client:['Pan Mi Sol','Hacienda Almácigo','Atelier'],preparer:['u1','NONE']},sort:{key:'client',direction:'asc'}}),['Atelier','Hacienda Almácigo']);
 assert.deepEqual(names({selection:{status:['IN_PROGRESS'],critical:['1','2']},sort:{key:'critical',direction:'asc'}}),['Paradisus','Hacienda Almácigo']);
 assert.deepEqual(names({selection:{client:[]}}),[]);
 assert.deepEqual(names({selection:{client:null}}),names());
 assert.deepEqual(names({filter:'CRITICAL',selection:{preparer:['u1']},sort:{key:'critical',direction:'asc'}}),['Paradisus','Hacienda Almácigo']);
});
test('checkbox lists contain actual unique values, accent-insensitive search and deterministic labels',()=>{
 const opts=closeHeaderValues(rows,staff);
 assert.deepEqual(opts.client.map(x=>x[0]),['Atelier','Hacienda Almácigo','Pan Mi Sol','Paradisus']);
 assert.deepEqual(opts.progress.map(x=>x[0]),['0','50','80','100']);
 assert.deepEqual(searchCloseHeaderValues(opts.client,' almAcigo '),[['Hacienda Almácigo','Hacienda Almácigo']]);
 assert.deepEqual(toggleCloseHeaderValues(['u1','u2'],['u1'],false),['u2']);
 assert.deepEqual(toggleCloseHeaderValues(['u1'],['u1','u2'],true),['u1','u2']);
 assert.match(describeCloseHeaderSelection({preparer:['u1','u2']},{key:'client',direction:'desc'},staff),/Responsable: admin@example.com, cfo@example.com.*Orden: Cliente \(Z a A\)/);
});
test('header menu is a compact portal with sort actions, searchable checkboxes and deliberate apply',()=>{
 const menu=readFileSync(new URL('../src/TBSCloseHeaderFilter.jsx',import.meta.url),'utf8');
 assert.match(menu,/createPortal/);
 assert.match(menu,/onSort\('asc'\)/);
 assert.match(menu,/onSort\('desc'\)/);
 assert.match(menu,/type="checkbox"/);
 assert.match(menu,/onApply\(values\.length===available\.length\?null:values\)/);
 assert.match(menu,/Seleccionar solo coincidencias/);
});
