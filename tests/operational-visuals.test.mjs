import test from 'node:test';
import assert from 'node:assert/strict';
import {operationalCharts,portalOperationalCharts,operationalMonthEntries,operationalInsight} from '../src/tbsOperationalMetrics.js';
import {buildPortalSnapshotRows} from '../src/tbsClientPortal.js';
const definitions=[{id:'patients',client_id:'c1',name:'Pacientes',unit:'pacientes',active:true},{id:'rate',client_id:'c1',name:'Ocupación',unit:'%',active:true},{id:'hidden',client_id:'c1',name:'Inactivo',unit:'u',active:false}];
const values=[
 {metric_id:'patients',client_id:'c1',period_month:'2026-07-01',value:40,notes:'internal'},
 {metric_id:'patients',client_id:'c1',period_month:'2026-09-01',value:0},
 {metric_id:'patients',client_id:'c1',period_month:'2026-10-01',value:50},
 {metric_id:'patients',client_id:'c1',period_month:'2026-11-01',value:99},
 {metric_id:'rate',client_id:'c1',period_month:'2026-09-01',value:60},
 {metric_id:'rate',client_id:'c1',period_month:'2026-10-01',value:65},
 {metric_id:'hidden',client_id:'c1',period_month:'2026-10-01',value:100},
];
test('six-month visuals include actual zero, missing months and no future data',()=>{
 const rows=operationalCharts(definitions,values,'2026-10-31');
 assert.equal(rows.length,2);
 const patients=rows.find(r=>r.metricId==='patients');
 assert.deepEqual(patients.series.map(r=>r.value),[null,null,40,null,0,50]);
 assert.match(patients.analysis,/Aumentó 50 pacientes frente a sep 26/);
 assert.match(rows.find(r=>r.metricId==='rate').analysis,/5 puntos porcentuales/);
});
test('missing current month does not present prior data as current',()=>{
 const [row]=operationalCharts([definitions[0]],values.filter(v=>v.period_month<'2026-10-01'),'2026-10-31');
 assert.equal(row.series.at(-1).value,null);
 assert.match(row.analysis,/Sin medición en oct 26/);
 assert.match(row.analysis,/Último dato: 0 pacientes \(sep 26\)/);
});
test('portal publishes only matching client data and no internal notes or inactive KPIs',()=>{
 const rows=buildPortalSnapshotRows('c1','2026-10-31',()=>({periodRecords:true}),6,[...definitions,{id:'other',client_id:'c2',name:'Other',unit:'u'}],[...values,{metric_id:'other',client_id:'c2',period_month:'2026-10-01',value:999}]);
 assert.equal(rows.at(-1).metrics.operational.length,2);
 const jul=rows.find(r=>r.period_start==='2026-07-01');
 assert.deepEqual(jul.metrics.operational,[{metricId:'patients',name:'Pacientes',unit:'pacientes',aggregation:'sum',value:40}]);
 const approved=rows.filter(r=>r.period_start!=='2026-09-01');
 assert.deepEqual(portalOperationalCharts(approved,'2026-10-01').find(r=>r.metricId==='patients').series.map(r=>r.value),[null,null,40,null,null,50]);
});
test('one recorded measurement avoids fabricated trend',()=>{
 assert.match(operationalInsight([{label:'sep 26',value:null},{label:'oct 26',value:0}],'%'),/No hay otro mes medido/);
});
