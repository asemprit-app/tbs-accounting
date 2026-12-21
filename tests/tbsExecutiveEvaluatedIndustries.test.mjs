import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {INDUSTRY_OPTIONS,executiveNarrative,normalizeIndustry,resolveExecutiveIndustry} from '../src/tbsExecutiveReportRules.js';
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
 ['customs_logistics','Servicios aduanales, importación marítima y logística',/volumen de embarques/,/demoras portuarias/],
 ['lottery_retail','Venta de billetes de lotería',/comisiones reales/,/diferencias de caja/i],
 ['insurance','Seguros misceláneos, auto y propiedad',/renovaciones/,/cancelaciones/],
 ['hvac','Instalación y servicios de aire acondicionado',/mantenimiento preventivo/,/retrabajos/],
 ['commercial_leasing','Arrendamiento comercial',/mezcla de inquilinos/,/vacancia prolongada/],
 ['nonprofit','Entidades sin fines de lucro',/costo por programa/,/vencimientos de subvenciones/i],
 ['septic_services','Recogido y limpieza de pozos sépticos',/densidad de rutas/,/disposición autorizada/i],
 ['entertainment_events','Organización de eventos y entretenimiento',/margen por evento/,/cancelaciones/i],
 ['auto_repair','Mecánica automotriz',/horas facturables/,/retrabajos/i],
 ['wellness_aesthetics','Wellness y estética clínica',/utilización de equipos/,/seguridad del paciente/i],
 ['financial_consulting','Consultoría financiera',/rentabilidad por nivel de servicio/,/alcance no facturado/i],
 ['pharma_validation','Validaciones en la industria farmacéutica',/validación de procesos/,/integridad de datos/i],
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
 assert.equal(keys.length,30);
 assert.equal(INDUSTRY_OPTIONS.find(([key])=>key==='commercial_leasing')[1],'Arrendamiento comercial');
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


test('profile industry is the default for new periods; saved period choices are preserved',()=>{
 for(const [key] of INDUSTRY_OPTIONS){
  assert.equal(normalizeIndustry(key),key);
  assert.equal(resolveExecutiveIndustry(key,undefined),key);
  assert.equal(resolveExecutiveIndustry('general',key),key);
 }
 assert.equal(resolveExecutiveIndustry('hvac','general'),'general');
 assert.equal(resolveExecutiveIndustry('hvac','unknown'),'hvac');
 assert.equal(resolveExecutiveIndustry('unknown',undefined),'general');
 assert.equal(normalizeIndustry(null),'general');
});

test('Client Profile and Executive Report share the catalog and persist the selected industry',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const report=readFileSync(new URL('../src/TBSExecutiveFinancialReport.jsx',import.meta.url),'utf8');
 const sql=readFileSync(new URL('../supabase/migrations/20261221034339_expand_client_industries.sql',import.meta.url),'utf8');
 assert.ok(app.includes('industry: normalizeIndustry(industry)'));
 assert.ok(app.includes('onEditClient(editingClientId, editClientName,editReportsRequired,editIndustry)'));
 assert.ok(app.includes('onAddClient(newClientName,newReportsRequired,newIndustry)'));
 assert.ok(app.includes('clientIndustry={normalizeIndustry(clients.find(c=>c.id===clientId)?.industry)}'));
 assert.ok(app.includes('clientIndustry={clientIndustry} businessName={businessName}'));
 assert.ok(report.includes('sector:resolveExecutiveIndustry(clientIndustry,row.sector)'));
 assert.ok(report.includes('Usar industria del perfil'));
 for(const [key] of INDUSTRY_OPTIONS)assert.ok(sql.includes("'"+key+"'"));
});
