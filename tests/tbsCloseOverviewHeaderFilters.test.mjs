import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {closeColumnOptions,filterCloseOverviewRows,describeCloseColumnFilters,closeOverviewTotals} from '../src/tbsCloseOverview.js';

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
 assert.match(ui,/<thead>[\s\S]*?<HeaderSelect[\s\S]*?<\/thead>/);
 assert.match(ui,/onClick=\{clearFilters\}/);
 assert.match(ui,/filterCloseOverviewRows\(rows,\{search,filter,columns:columnFilters\}\)/);
 assert.match(ui,/month,allRows:rows,visibleRows:visible,staff,search,filter,columnFilterLabel/);
});
