// Twelve Business Loyalty Program (TBLP): pure helpers shared by the staff
// screen and the public cashier / customer pages. No network, no React.
import {journalEntryBalance} from './tbsJournalBalance.js';

export const INDUSTRIES=Object.freeze([
 ['retail','Retail'],['restaurant','Restaurante'],['medical','Oficina médica'],['service','Servicios'],['gym','Gimnasio'],
]);
export const EARN_MODES=Object.freeze([
 ['per_amount','Puntos por cada $1 gastado'],['per_visit','Puntos fijos por visita'],
]);
export const DEFAULT_TIERS=Object.freeze([{name:'Bronce',min:0},{name:'Plata',min:300},{name:'Oro',min:800}]);

export function normalizePhone(value){return String(value||'').replace(/\D/g,'');}
export function isValidPhone(value){return /^[0-9]{7,15}$/.test(normalizePhone(value));}
export function maskPhone(value){
 const d=normalizePhone(value);
 return d.length<=4?d:'*'.repeat(d.length-4)+d.slice(-4);
}

// Mirrors public.tbs_loyalty_points so the UI can preview what the database will grant.
export function pointsForPurchase(program={},amount=0){
 const rate=Number(program.earn_rate)||0;
 if(program.earn_mode==='per_visit')return Math.floor(rate);
 const value=Number(amount);
 return Number.isFinite(value)&&value>0?Math.floor(value*rate+1e-9):0;
}
export function tierFor(tiers=DEFAULT_TIERS,lifetime=0){
 const sorted=[...tiers].sort((a,b)=>Number(a.min)-Number(b.min));
 let current=sorted[0]?.name||'';
 for(const tier of sorted)if(Number(tier.min)<=lifetime)current=tier.name;
 return current;
}
export function nextTier(tiers=DEFAULT_TIERS,lifetime=0){
 const sorted=[...tiers].sort((a,b)=>Number(a.min)-Number(b.min));
 return sorted.find(t=>Number(t.min)>lifetime)||null;
}

const cents=n=>Math.round((Number(n)+Number.EPSILON)*100);
export const money=n=>Number(n||0).toLocaleString('en-US',{style:'currency',currency:'USD'});
export function loyaltyLiability(points,valuePerPoint){
 return cents(Number(points||0)*Number(valuePerPoint||0))/100;
}
// Change in the points liability since the last entry actually posted to the ledger.
export function liabilityDelta(currentLiability,lastPostedLiability=0){
 return (cents(currentLiability)-cents(lastPostedLiability))/100;
}
export function lastDayOfMonth(period){
 const m=String(period||'').match(/^(\d{4})-(\d{2})/);
 if(!m)return '';
 const d=new Date(Date.UTC(Number(m[1]),Number(m[2]),0));
 return d.toISOString().slice(0,10);
}
// Journal entry in the same shape the Engine stores: {id,date,memo,lines:[{gl,debit,credit,desc}]}.
// Increase in the liability: Dr expense / Cr liability. Decrease: the reverse.
export function proposeLoyaltyJournalEntry({id,period,delta,liabilityGl,expenseGl,programName=''}){
 const amount=cents(delta);
 if(!amount||!liabilityGl||!expenseGl||!id)return null;
 const value=(Math.abs(amount)/100).toFixed(2);
 const up=amount>0;
 const lines=[
  {gl:up?expenseGl:liabilityGl,debit:value,credit:'',desc:up?'Costo del programa de lealtad':'Ajuste de puntos pendientes'},
  {gl:up?liabilityGl:expenseGl,debit:'',credit:value,desc:up?'Pasivo por puntos pendientes':'Reversión de gasto de lealtad'},
 ];
 if(!journalEntryBalance(lines).balanced)return null;
 return {id,date:lastDayOfMonth(period),memo:'Programa de lealtad'+(programName?' — '+programName:'')+' ('+String(period).slice(0,7)+')',lines};
}

export function summaryCards(s={}){
 const pct=v=>v===null||v===undefined?'N/D':Number(v).toFixed(1)+'%';
 const num=v=>v===null||v===undefined?'N/D':Number(v).toLocaleString('en-US');
 return [
  {key:'members_total',label:'Miembros',value:num(s.members_total),hint:num(s.new_members)+' nuevos en el mes'},
  {key:'active_members',label:'Miembros activos',value:num(s.active_members),hint:'Acumularon puntos en el mes'},
  {key:'identified_pct',label:'Ventas identificadas',value:pct(s.identified_pct),
   hint:s.sales_base_source==='engine'?'Contra las ventas del Engine':'Contra los recibos registrados en caja'},
  {key:'repeat_pct',label:'Recompra',value:pct(s.repeat_pct),hint:'Miembros con 2 o más días de actividad'},
  {key:'retention_pct',label:'Retención',value:pct(s.retention_pct),hint:'Activos el mes anterior que siguen activos'},
  {key:'redemption_rate_pct',label:'Tasa de canje',value:pct(s.redemption_rate_pct),hint:'Puntos canjeados / puntos emitidos'},
  {key:'outstanding_points',label:'Puntos en circulación',value:num(s.outstanding_points),hint:'Pasivo estimado '+money(s.liability_amount)},
  {key:'redemption_cost',label:'Costo de canjes',value:money(s.redemption_cost),hint:s.program_cost_pct==null?'':Number(s.program_cost_pct).toFixed(2)+'% de las ventas'},
 ];
}

const ERRORS={
 DEVICE_INVALID:'Esta caja no está autorizada. Pide un enlace nuevo a TBS.',
 PROGRAM_NOT_FOUND:'No encontramos este programa de lealtad.',
 TICKET_NOT_FOUND:'No encontramos ese recibo. Revisa el código.',
 TICKET_ALREADY_CLAIMED:'Ese recibo ya fue reclamado.',
 TICKET_EXPIRED:'Ese recibo venció. Los recibos se pueden reclamar durante 30 días.',
 NO_POINTS:'Este recibo no genera puntos.',
 DAILY_CAP_REACHED:'Llegaste al límite de puntos de hoy. Intenta de nuevo mañana.',
 MEMBER_INVALID:'No reconocemos esta tarjeta. Regístrate de nuevo o pide ayuda en caja.',
 ALREADY_REGISTERED:'Este teléfono ya está registrado. Abre tu tarjeta desde el enlace que recibiste.',
 CONSENT_REQUIRED:'Debes aceptar los términos para unirte al programa.',
 NAME_INVALID:'Escribe tu nombre (entre 2 y 80 letras).',
 PHONE_INVALID:'Escribe un teléfono válido, solo números.',
 NOT_ALLOWED:'Solo la cuenta autorizada puede editar miembros.',
 MEMBER_INVALID:'No se encontró ese miembro.',
 AMOUNT_INVALID:'Escribe un monto mayor que cero.',
 REWARD_INVALID:'Ese premio no está disponible.',
 INSUFFICIENT_POINTS:'No hay puntos suficientes para este premio.',
};
export function loyaltyErrorMessage(error){
 const text=String(error?.message||error||'');
 const code=(text.match(/TBLP:([A-Z_]+)/)||[])[1];
 return ERRORS[code]||'No se pudo completar la acción. Intenta de nuevo.';
}

const trim=origin=>String(origin||'').replace(/\/+$/,'');
export const registerUrl=(origin,slug)=>trim(origin)+'/loyalty.html?p='+encodeURIComponent(slug);
export const ticketUrl=(origin,code)=>trim(origin)+'/loyalty.html?t='+encodeURIComponent(code);
export const memberUrl=(origin,token)=>trim(origin)+'/loyalty.html?m='+encodeURIComponent(token);
export const cashierUrl=(origin,key)=>trim(origin)+'/loyalty.html?d='+encodeURIComponent(key);
// A scanned QR may be a full card URL or just the token.
export function tokenFromScan(text){
 const raw=String(text||'').trim();
 try{const url=new URL(raw);return url.searchParams.get('m')||'';}catch{return /^[a-f0-9]{64}$/.test(raw)?raw:'';}
}
export function codeFromScan(text){
 const raw=String(text||'').trim();
 try{const url=new URL(raw);return (url.searchParams.get('t')||'').toUpperCase();}catch{return /^[A-Za-z0-9]{8,20}$/.test(raw)?raw.toUpperCase():'';}
}
