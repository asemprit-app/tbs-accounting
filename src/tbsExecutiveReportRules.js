// Executive report calculations re-use exactly the signed account postings and
// invoice revenue convention already used by Financial Reports. No benchmarks,
// forecasts or market facts are fabricated from financial data.
export const KPI_OPTIONS=Object.freeze([
 {key:'revenue',label:'Ventas',meaning:'Ingresos registrados por servicios y productos durante el período.'},
 {key:'gross_margin',label:'Margen bruto',meaning:'Parte de las ventas que queda después de los costos directos registrados.'},
 {key:'expenses',label:'Gastos totales',meaning:'Costos directos y gastos operacionales contabilizados durante el período.'},
 {key:'other_income',label:'Otros ingresos no operacionales',meaning:'Ingresos fuera de ventas; se incluyen en ganancia neta, no en ventas.'},
 {key:'net_income',label:'Ganancia neta',meaning:'Ventas más otros ingresos no operacionales, menos gastos totales registrados durante el período.'},
 {key:'net_margin',label:'Margen neto',meaning:'Ganancia neta como porcentaje de ventas; puede incluir otros ingresos fuera de ventas.'},
 {key:'cash',label:'Efectivo contable',meaning:'Saldo de las cuentas identificadas como bancos o efectivo a la fecha de cierre.'},
 {key:'cash_movement',label:'Movimiento de efectivo',meaning:'Cambio neto en las cuentas de efectivo durante el período; no equivale a flujo operacional auditado.'},
 {key:'receivables',label:'Cuentas por cobrar',meaning:'Saldo contable de A/R a la fecha de cierre, sujeto a conciliación del submayor.'},
 {key:'liabilities',label:'Pasivos contables',meaning:'Obligaciones registradas al cierre; no representa solamente deuda financiera.'},
 {key:'assets',label:'Activos contables',meaning:'Recursos y derechos registrados al cierre.'},
]);
export const DEFAULT_KPIS=Object.freeze(['revenue','expenses','net_income','net_margin','cash','receivables']);
export const INDUSTRY_OPTIONS=Object.freeze([
 ['general','General / sector no definido'],
 ['services','Servicios profesionales'],
 ['retail','Comercio y venta al detal'],
 ['restaurant','Restaurantes y food trucks'],
 ['bakery','Panaderías y distribución de panes'],
 ['bookstore_cafe','Librerías con coffee shop'],
 ['poultry_eggs','Avicultura y venta de huevos'],
 ['coworking','Espacios de coworking'],
 ['pharmacy','Farmacias'],
 ['healthcare','Clínicas y servicios médicos'],
 ['primary_care','Oficinas de medicina primaria'],
 ['aesthetic_gynecology','Ginecología y estética íntima femenina'],
 ['veterinary','Clínicas veterinarias'],
 ['eldercare','Cuidado de adultos mayores'],
 ['gym','Gimnasios'],
 ['construction','Construcción y contratistas'],
 ['hospitality','Hospedaje y alquiler a corto plazo'],
 ['solar','Energía solar y servicios técnicos'],
 ['customs_logistics','Servicios aduanales, importación marítima y logística'],
 ['lottery_retail','Venta de billetes de lotería'],
 ['insurance','Seguros misceláneos, auto y propiedad'],
 ['hvac','Instalación y servicios de aire acondicionado'],
 ['commercial_leasing','Arrendamiento comercial'],
 ['nonprofit','Entidades sin fines de lucro'],
 ['septic_services','Recogido y limpieza de pozos sépticos'],
 ['entertainment_events','Organización de eventos y entretenimiento'],
 ['auto_repair','Mecánica automotriz'],
 ['wellness_aesthetics','Wellness y estética clínica'],
 ['financial_consulting','Consultoría financiera'],
 ['pharma_validation','Validaciones en la industria farmacéutica'],
]);

export function normalizeIndustry(value){
 return INDUSTRY_OPTIONS.some(([key])=>key===value)?value:'general';
}
// Saved period-specific choices take precedence over the profile, including general.
export function resolveExecutiveIndustry(profileIndustry,savedIndustry){
 return INDUSTRY_OPTIONS.some(([key])=>key===savedIndustry)?savedIndustry:normalizeIndustry(profileIndustry);
}
const SECTOR_SIGNALS=Object.freeze({
 general:['Revisar demanda de clientes, políticas de precios y movimientos de competidores locales.','Verificar cambios en costos de suplidores, capacidad operativa y estacionalidad antes de definir metas.'],
 services:['Evaluar paquetes recurrentes, retención de clientes y rentabilidad por servicio.','Investigar tarifas competidoras y disponibilidad de profesionales calificados.'],
 retail:['Evaluar rotación de inventario, ventas por línea y promociones con margen positivo.','Vigilar inventario lento, costos de reposición y competencia de canales digitales.'],
 restaurant:['Medir costo de ingredientes, ventas por día y margen por plato o servicio.','Vigilar variaciones de precios de insumos, desperdicios y tráfico de clientes.'],
 bakery:['Evaluar panes artesanales, productos de mayor margen y ventas recurrentes. Para un proyecto de distribución de panes, validar demanda mayorista, pedidos mínimos, capacidad de producción, costo por ruta y punto de equilibrio por cliente antes de invertir.','Monitorear harina, energía, mano de obra, merma y devoluciones; evaluar vida útil, logística, cuentas por cobrar mayoristas y competencia en precios.'],
 bookstore_cafe:['Evaluar eventos, clubes de lectura, ventas cruzadas de libros y café, y alianzas con autores locales. Medir ticket promedio combinado, rotación de inventario y margen separado de librería y cafetería.','Vigilar competencia digital, inventario lento, costo de ingredientes, desperdicio, renta y personal; validar que el tráfico y la permanencia del cliente se traduzcan en ventas rentables.'],
 poultry_eggs:['Evaluar demanda local, sustitución de importaciones, acuerdos con comercios y venta directa de huevos. Medir producción por gallina, rendimiento, margen por docena o caja y rentabilidad por canal antes de ampliar capacidad.','Monitorear costo del alimento, energía, transporte, bioseguridad, mortalidad y exposición a enfermedades aviares; contrastar precio de venta con costo total por caja y competencia de huevos importados.'],
 coworking:['Evaluar membresías flexibles, oficinas privadas, pases diarios, salas de reunión y eventos. Medir ocupación, ingresos por espacio disponible, renovaciones y margen de servicios adicionales.','Vigilar vacancia, cancelaciones, competencia y presión de renta, electricidad, internet y mantenimiento; calcular ocupación de equilibrio antes de ampliar espacio.'],
 pharmacy:['Analizar margen por categoría, recetario y productos de venta directa de forma separada.','Revisar términos de droguerías, pagos de aseguradoras y cambios de cobertura aplicables.'],
 healthcare:['Analizar visitas atendidas, mezcla de servicios y facturación/cobro por pagador.','Revisar denegaciones, retrasos de cobro y requisitos de aseguradoras.'],
 primary_care:['Evaluar demanda de atención primaria, prevención y seguimiento de enfermedades crónicas, especialmente en pacientes mayores. Medir visitas por proveedor, mezcla de pagadores, ingresos por paciente, capacidad de citas y desempeño de contratos por calidad.','Monitorear denegaciones, días de cobro, cambios contractuales de aseguradoras y planes públicos, ausencias a citas, disponibilidad de personal y carga administrativa. Validar tarifas y métricas de cada contrato antes de proyectar ingresos.'],
 aesthetic_gynecology:['Evaluar demanda de servicios ginecológicos especializados y estética íntima femenina, incluyendo consultas, procedimientos electivos y seguimiento. Medir conversión de consultas, margen por procedimiento, utilización de equipos y rentabilidad de servicios diferenciados.','Vigilar competencia, sensibilidad al precio, costo de equipos e insumos y requisitos clínicos y regulatorios. Validar evidencia, indicaciones, consentimiento y seguridad de cada procedimiento antes de promocionarlo o proyectar ingresos.'],
 veterinary:['Evaluar servicios clínicos frente a productos, recurrencia y capacidad de citas.','Revisar costos de suministros médicos, inventario y competencia de servicios.'],
 eldercare:['Relacionar ocupación, ingresos por residente y costo de personal por turno.','Monitorear rotación de personal, necesidades de cuidado y requisitos de operación.'],
 gym:['Evaluar ingresos recurrentes por membresías, retención de socios, asistencia y rentabilidad de clases o entrenamiento personal. Validar membresías escalonadas, programas de fuerza, movilidad, bienestar y tecnología para seguimiento de clientes.','Vigilar cancelaciones de membresías, competencia local de bajo costo, mantenimiento de equipos y costos fijos de operación; medir costo de adquisición y punto de equilibrio de socios activos.'],
 construction:['Evaluar margen por contrato, avance facturado y cobros por etapa.','Vigilar cambios en costos de materiales, retrasos de proyectos y subcontratación.'],
 hospitality:['Analizar ocupación, tarifa promedio, ingreso por noche disponible y costos por estadía. Evaluar ventas directas, estancias diferenciadas y precios por temporada en alquileres a corto plazo.','Contrastar temporada, comisiones de plataformas, oferta comparable en la zona, costos de limpieza y mantenimiento y requisitos locales; validar rentabilidad neta antes de ampliar capacidad.'],
 solar:['Medir margen por instalación, cartera de proyectos y plazo de cobro.','Validar costos de equipos, financiamiento disponible y tiempos de permisos.'],
 customs_logistics:["Evaluar volumen de embarques, captación y retención de importadores, acuerdos con agentes aduanales y servicios recurrentes. Medir conversión de prospectos, comisiones e ingreso por embarque o cuenta; identificar oportunidades según tipo de carga y rutas servidas.","Monitorear variaciones en fletes, demoras portuarias, requisitos documentales y regulatorios, dependencia de agentes y concentración de clientes; validar las condiciones de cada contrato."],
 lottery_retail:["Medir comisiones reales por billete o producto autorizado, rotación, ventas por período y rentabilidad por punto de venta. Fortalecer la conciliación de billetes vendidos, devueltos y efectivo, diferenciando ventas brutas de comisiones propias.","Vigilar diferencias de caja, inventario de billetes, estacionalidad, cambios en comisiones y reglas del operador; mantener controles sobre devoluciones, seguridad y cumplimiento."],
 insurance:["Evaluar renovaciones, conversión de cotizaciones y retención de asegurados; medir comisiones por póliza, rentabilidad por línea de seguro y oportunidades de cobertura complementaria según las necesidades del cliente.","Monitorear variaciones de primas, cancelaciones, disponibilidad de cobertura, exposición a eventos catastróficos y dependencia de aseguradoras; verificar términos contractuales y cumplimiento."],
 hvac:["Evaluar contratos de mantenimiento preventivo, reparaciones e instalaciones; medir margen por orden de trabajo, ingresos recurrentes, capacidad de técnicos y rentabilidad por tipo de equipo.","Monitorear estacionalidad, costos y disponibilidad de repuestos, tiempos de respuesta, garantías, retrabajos y gastos de transporte; validar capacidad antes de ampliar operaciones."],
 commercial_leasing:["Evaluar ocupación, renta por unidad o metro cuadrado, mezcla de inquilinos, duración de vacancia y cobros. Validar ubicación, accesibilidad, demanda del mercado, comparables de renta y rendimiento de mejoras según el tipo de inmueble.","Vigilar morosidad, concentración de inquilinos, vacancia prolongada, costos de mantenimiento, seguros y mejoras; calcular ocupación de equilibrio y exposición a renovaciones contractuales."],
 nonprofit:["Evaluar diversificación de donativos, subvenciones y contratos de servicios compatibles con la misión. Medir retención de donantes, cobertura de gastos operacionales, costo por programa y uso de fondos restringidos frente a fondos disponibles.","Monitorear concentración de fuentes de financiamiento, vencimientos de subvenciones, liquidez y cumplimiento de condiciones de donantes y agencias. Separar fondos restringidos y verificar la sostenibilidad de los programas."],
 septic_services:["Evaluar contratos de mantenimiento recurrente, atención residencial y comercial, densidad de rutas y utilización de camiones. Medir ingresos por servicio, costo por ruta, combustible, volumen atendido y margen por cliente.","Monitorear costos de combustible, mantenimiento de camiones, tiempos de inactividad, tarifas de disposición autorizada y cumplimiento ambiental; validar capacidad y permisos antes de ampliar servicios."],
 entertainment_events:["Evaluar calendario de eventos, contratos corporativos, alianzas con recintos, suplidores y patrocinadores. Medir ingresos y margen por evento, reservas confirmadas, depósitos y punto de equilibrio de asistencia o contratación.","Monitorear cancelaciones, estacionalidad, condiciones climáticas, anticipos a suplidores, seguridad y obligaciones contractuales; controlar costos de producción y exposición a compromisos no recuperables."],
 auto_repair:["Evaluar demanda de mantenimiento preventivo, diagnósticos y reparaciones, y contratos de flotas. Medir margen de mano de obra y piezas por orden, horas facturables, utilización de bahías y recurrencia de clientes.","Monitorear disponibilidad y costo de piezas, escasez de técnicos, equipos de diagnóstico, garantías, retrabajos y vehículos pendientes; verificar el costo real por servicio y la satisfacción de clientes."],
 wellness_aesthetics:["Evaluar demanda de servicios de bienestar y procedimientos estéticos ofrecidos por profesionales debidamente autorizados, programas de seguimiento y servicios complementarios. Medir consultas, conversión a servicios apropiados, recurrencia, utilización de equipos y margen por servicio.","Monitorear competencia, sensibilidad a precios, costos de equipos e insumos, seguridad del paciente y requisitos clínicos y regulatorios. Verificar evidencia, indicaciones, consentimiento y licencias antes de promover procedimientos."],
 financial_consulting:["Evaluar contratos mensuales, asesoría de CFO externo, presupuestos, análisis financiero y proyectos estratégicos. Medir ingresos recurrentes, retención de clientes, margen por cuenta, horas facturables y rentabilidad por nivel de servicio.","Monitorear alcance no facturado, concentración de clientes, cuentas por cobrar, capacidad del equipo, confidencialidad de datos y cambios tecnológicos; validar requisitos profesionales aplicables y tarifas por servicio."],
 pharma_validation:["Evaluar oportunidades en servicios de validación de procesos, equipos, sistemas computarizados y documentación de calidad para compañías farmacéuticas. Medir cartera de proyectos, horas facturables, margen por contrato, hitos aceptados y renovaciones.","Monitorear disponibilidad de personal especializado, concentración de contratos, cambios de alcance, desviaciones, retrabajos y requisitos de calidad; verificar especificaciones, integridad de datos y cumplimiento aplicable antes de comprometer entregables."],
});
const round2=x=>Math.round((Number(x)||0)*100)/100;
const usd=x=>Number(x).toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2});
export function previousComparablePeriod(from,to){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||from>to)return null;
 const fromD=new Date(from+'T00:00:00Z'),toD=new Date(to+'T00:00:00Z');
 if(Number.isNaN(+fromD)||Number.isNaN(+toD))return null;
 const duration=Math.round((+toD - +fromD)/86400000)+1;
 const prevEnd=new Date(+fromD-86400000);
 const prevStart=new Date(+prevEnd-(duration-1)*86400000);
 return {from:prevStart.toISOString().slice(0,10),to:prevEnd.toISOString().slice(0,10),days:duration};
}
export function comparisonChange(current,previous){
 if(!Number.isFinite(Number(current))||!Number.isFinite(Number(previous))||Number(previous)<=0)return null;
 return round2((Number(current)-Number(previous))/Number(previous)*100);
}
export function executiveMetrics(financials={}){
 const f=financials;
 const revenue=round2(f.revenue);
 const costs=round2(f.cogs);
 const expenses=round2(f.expenses);
 const income=round2(f.netIncome);
 return {
  revenue,other_income:round2(f.otherIncome),expenses,net_income:income,
  gross_margin:f.hasCogs&&revenue>0?round2((revenue-costs)/revenue*100):null,
  net_margin:revenue>0?round2(income/revenue*100):null,
  cash:round2(f.cash),cash_movement:round2(f.cashMovement),
  receivables:f.receivables===null||f.receivables===undefined?null:round2(f.receivables),
  liabilities:round2(f.liabilities),assets:round2(f.assets),
  balanceDifference:round2(f.balanceDifference),
  expensesToRevenue:revenue>0?round2(expenses/revenue*100):null,
 };
}
export function executiveNarrative(financials={},prior={},sector='general'){
 const current=executiveMetrics(financials);
 const findings=[],risks=[],opportunities=[],shortTerm=[],midTerm=[],questions=[];
 const evidence=Boolean(financials.periodRecords);
 if(!evidence){
  findings.push('No se identificaron movimientos de ingresos o gastos registrados en el período seleccionado. Antes de interpretar la rentabilidad, confirmar que la contabilidad del período esté completa.');
  shortTerm.push('Confirmar que estados bancarios, facturas, gastos y asientos del período estén registrados.');
 }else{
  findings.push('Se registraron ventas de '+usd(current.revenue)+' y '+(current.net_income<0?'una pérdida neta de '+usd(Math.abs(current.net_income)):'una ganancia neta de '+usd(current.net_income))+' en el período. Ambos importes provienen del P&L calculado por TBS.');
  if(current.other_income!==0)findings.push('Otros ingresos no operacionales: '+usd(current.other_income)+'. Se excluyen de ventas y de la ganancia operacional, pero se incluyen en ganancia neta.');
  if(current.net_margin!==null) findings.push('El margen neto del período es '+current.net_margin+'% de ventas; incluye otros ingresos no operacionales cuando existen.');
  if(current.net_income<0){
   risks.push('El período registra pérdida neta. Confirmar si hay cargos extraordinarios y revisar el punto de equilibrio antes de ampliar compromisos.');
   shortTerm.push('Revisar de inmediato gastos controlables y márgenes de las principales actividades de venta para recuperar rentabilidad.');
   midTerm.push('Preparar un presupuesto por línea de negocio con metas de contribución y revisión mensual.');
  }else if(current.net_income>0){
   opportunities.push('El negocio registró ganancia neta en el período; evaluar qué productos, servicios o clientes contribuyen más a ella antes de invertir.');
  }
  if(prior.hasActivity){
    const delta=comparisonChange(current.revenue,prior.revenue);
    if(delta!==null){
     const kind=delta<0?'disminuyeron':'aumentaron';
     findings.push('Las ventas '+kind+' '+Math.abs(delta)+'% frente al período anterior de igual duración ('+prior.from+' a '+prior.to+').');
     if(delta<0){
      risks.push('La caída de ventas frente al período comparable requiere revisar volumen, precio y mezcla antes de atribuirla al mercado.');
      shortTerm.push('Identificar qué productos, servicios o clientes explican la variación de ventas frente al período anterior.');
     }else if(delta>0){
      opportunities.push('El crecimiento registrado de ventas frente al período anterior permite analizar qué canales o servicios replicar.');
     }
    }else findings.push('No hay una base positiva de ventas en el período anterior para calcular una variación porcentual comparable.');
  }else findings.push('No se dispone de actividad suficiente en el período anterior de igual duración para establecer una tendencia confiable.');
  const largest=(financials.expenseRows||[])
   .filter(item=>(Number(item.value)||0)>0)
   .sort((a,b)=>Number(b.value)-Number(a.value))[0];
  if(largest){
   findings.push('La cuenta de gasto con mayor importe registrado es '+largest.name+' ('+usd(largest.value)+'). Confirmar si corresponde al nivel de actividad del período.');
   shortTerm.push('Evaluar los componentes de '+largest.name+' y negociar o ajustar los costos que puedan controlarse sin afectar el servicio.');
  }
 }
 if(Number(current.receivables)>0){
  risks.push('Hay cuentas por cobrar registradas al cierre; confirmar antigüedad, cobrabilidad y correspondencia con facturas antes de asumir disponibilidad de efectivo.');
  shortTerm.push('Preparar una relación de cuentas por cobrar por cliente, antigüedad y responsable de cobro.');
 }
 if(current.cash<0){
  risks.push('El efectivo contable presenta un saldo negativo; validar clasificación y disponibilidad bancaria.');
  shortTerm.push('Conciliar saldos bancarios y preparar un calendario de desembolsos prioritarios.');
 }else if(current.cash>0){
  opportunities.push('Existe un saldo positivo de efectivo en las cuentas identificadas por nombre; validar disponibilidad y necesidades antes de comprometerlo.');
 }
 if(current.balanceDifference!==0 || financials.reconciliationAlerts>0 || financials.arMismatch){
  risks.push('Existen diferencias o avisos de validación contable pendientes; las decisiones deben condicionarse a resolverlos.');
  shortTerm.unshift('Resolver las alertas de conciliación, A/R o Balance Sheet antes de presentar cifras como definitivas.');
 }
 if((financials.uncategorizedCount||0)>0){
  risks.push('Hay '+financials.uncategorizedCount+' transacciones sin categorizar; el P&L puede cambiar después de su clasificación.');
  shortTerm.unshift('Clasificar las '+financials.uncategorizedCount+' transacciones pendientes y regenerar el reporte antes de aprobarlo.');
 }
 if(evidence&&current.expenses>0&&current.revenue>0)
  midTerm.push('Establecer un tablero mensual de gastos como porcentaje de ventas y comparar meses equivalentes por estacionalidad.');
 midTerm.push('Actualizar una proyección conservadora de ingresos, gastos y efectivo para los próximos 3–12 meses utilizando información histórica validada.');
 midTerm.push('Evaluar concentración de clientes, fuentes de ingresos y capacidad operativa antes de ampliar inversiones.');
 shortTerm.push('Definir un responsable y una fecha para cada acción acordada con la gerencia.');
 const sectorSignals=SECTOR_SIGNALS[sector]||SECTOR_SIGNALS.general;
 questions.push('¿Qué situación operacional explica los principales cambios en ventas y gastos de este período?');
 questions.push('¿Cuáles clientes o líneas de servicio generan mejores márgenes y cuáles demandan más recursos?');
 questions.push('¿Qué cobros, compromisos o desembolsos pueden afectar el efectivo en los próximos 90 días?');
 questions.push('¿Qué observaciones verificables de clientes, proveedores y competidores respaldan las oportunidades y riesgos de mercado?');
 questions.push('¿Qué dos decisiones priorizaremos y quién será responsable de ejecutarlas?');
 return {
  findings:findings.slice(0,6),
  risks:risks.slice(0,6),
  opportunities:opportunities.slice(0,5),
  shortTerm:[...new Set(shortTerm)].slice(0,5),
  mediumTerm:[...new Set(midTerm)].slice(0,4),
  questions,
  sectorOpportunities:sectorSignals[0],
  sectorThreats:sectorSignals[1],
  dataWarning:current.balanceDifference!==0||financials.reconciliationAlerts>0||financials.arMismatch||(financials.uncategorizedCount||0)>0,
  sectorDataStatus:'Hipótesis sectoriales para validar; no son estadísticas ni tendencias de mercado verificadas automáticamente.',
 };
}
