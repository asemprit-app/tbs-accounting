import test from 'node:test';
import assert from 'node:assert/strict';
import {INDUSTRY_OPTIONS,executiveNarrative} from '../src/tbsExecutiveReportRules.js';
import {executiveReportPrintHtml} from '../src/tbsExecutiveReportPrint.js';

const evaluated=[
 ['bakery','Panaderías y distribución de panes',/distribución de panes/,/devoluciones/],
 ['bookstore_cafe','Librerías con coffee shop',/ventas cruzadas de libros y café/,/inventario lento/],
 ['poultry_eggs','Avicultura y venta de huevos',/producción por gallina/,/bioseguridad/],
 ['coworking','Espacios de coworking',/membresías flexibles/,/vacancia/],
 ['primary_care','Oficinas de medicina primaria',/enfermedades crónicas/,/denegaciones/],
 ['aesthetic_gynecology','Ginecología y estética íntima femenina',/margen por procedimiento/,/consentimiento/],
 ['gym','Gimnasios',/retención de socios/,/mantenimiento de equipos/],
 ['hospitality','Hospedaje y alquiler a corto plazo',/ingreso por noche disponible/,/comisiones de plataformas/],
];

test('all evaluated industries have a distinct selectable sector and specific guidance',()=>{
 const generic=executiveNarrative({}, {}, 'general');
 for(const [sector,label,opportunity,risk] of evaluated){
  assert.deepEqual(INDUSTRY_OPTIONS.filter(([key])=>key===sector),[[sector,label]]);
  const narrative=executiveNarrative({}, {}, sector);
  assert.match(narrative.sectorOpportunities,opportunity);
  assert.match(narrative.sectorThreats,risk);
  assert.notEqual(narrative.sectorOpportunities,generic.sectorOpportunities);
  assert.match(narrative.sectorDataStatus,/no son estadísticas/);
 }
});

test('existing selections remain valid, and every industry has distinct guidance',()=>{
 const oldKeys=['general','services','retail','restaurant','pharmacy','healthcare','veterinary','eldercare','gym','construction','hospitality','solar'];
 const keys=INDUSTRY_OPTIONS.map(([key])=>key);
 assert.ok(oldKeys.every(key=>keys.includes(key)));
 assert.equal(new Set(keys).size,keys.length);
 assert.equal(new Set(keys.map(key=>executiveNarrative({}, {}, key).sectorOpportunities)).size,keys.length);
});

test('print includes the selected industry and its guidance without replacing recorded market evidence',()=>{
 for(const [sector,label,opportunity,risk] of evaluated){
  const html=executiveReportPrintHtml({businessName:'TBS',from:'2026-11-01',to:'2026-11-30',
   industryLabel:label,prior:{hasActivity:false},financials:{},narrative:executiveNarrative({}, {}, sector),
   notes:{marketContext:'Observación registrada por gerencia',marketSource:'Fuente registrada por gerencia',marketSourceDate:'2026-12-19'}});
  assert.ok(html.includes(label));
  assert.match(html,opportunity);
  assert.match(html,risk);
  assert.match(html,/Observación registrada por gerencia/);
  assert.match(html,/Fuente registrada por gerencia/);
 }
});
