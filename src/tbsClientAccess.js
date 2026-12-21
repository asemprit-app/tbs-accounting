// Client access levels store canonical combinations of optional modules. Existing
// profiles preserve their existing permissions through migration; invalid levels fail closed to Client Requests.
export const CLIENT_ACCESS_OWNER_EMAIL='asemprit@twelvestrategies.com';
export const CLIENT_ACCESS_OWNER_ID='b6ea3040-f313-4a4d-a9d6-328e7397f7ce';
export const CLIENT_ACCESS_REQUESTS='requests';
export const CLIENT_ACCESS_PORTAL='portal';
export const CLIENT_ACCESS_OPERATIONS='admin';
export const CLIENT_ACCESS_INVOICING='invoicing';
export const CLIENT_ACCESS_LOYALTY='loyalty';
export const CLIENT_ACCESS_OPTIONS=Object.freeze([
 {value:CLIENT_ACCESS_PORTAL,label:'Mi negocio (Client Portal)',description:'Resultados financieros aprobados.'},
 {value:CLIENT_ACCESS_OPERATIONS,label:'Payroll & Services',description:'Nóminas y servicios profesionales.'},
 {value:CLIENT_ACCESS_INVOICING,label:'Invoices / Customers / Products & Services',description:'Facturas, clientes y catálogo de productos y servicios.'},
 {value:CLIENT_ACCESS_LOYALTY,label:'Loyalty (TBLP)',description:'Programa de lealtad: miembros, premios, QR, cajas e indicadores.'},
]);
export const CLIENT_ACCESS_LEVELS=Object.freeze(CLIENT_ACCESS_OPTIONS.map(o=>o.value));
export const CLIENT_ACCESS_MODULES=Object.freeze([CLIENT_ACCESS_PORTAL,CLIENT_ACCESS_OPERATIONS,CLIENT_ACCESS_INVOICING,CLIENT_ACCESS_LOYALTY]);
// All sixteen canonical combinations match the DB check constraint.
export const CLIENT_ACCESS_COMBINATIONS=Object.freeze(["requests","portal","admin","portal,admin","invoicing","portal,invoicing","admin,invoicing","portal,admin,invoicing","loyalty","portal,loyalty","admin,loyalty","portal,admin,loyalty","invoicing,loyalty","portal,invoicing,loyalty","admin,invoicing,loyalty","portal,admin,invoicing,loyalty"]);
export function normalizeClientAccessLevel(value){
 return CLIENT_ACCESS_COMBINATIONS.includes(value)?value:CLIENT_ACCESS_REQUESTS;
}
// Empty selection means Client Requests only. Reject malformed or
// unrecognized selections rather than silently changing permissions.
export function encodeClientAccessModules(modules){
 if(!Array.isArray(modules)||modules.some(module=>!CLIENT_ACCESS_MODULES.includes(module)))return null;
 return CLIENT_ACCESS_MODULES.filter(module=>modules.includes(module)).join(',')||CLIENT_ACCESS_REQUESTS;
}
export function clientAccessModules(level){
 const normalized=normalizeClientAccessLevel(level);
 return normalized===CLIENT_ACCESS_REQUESTS?[]:normalized.split(',');
}
export function hasClientAccessModule(level,module){
 return CLIENT_ACCESS_MODULES.includes(module)&&clientAccessModules(level).includes(module);
}
export function clientAccessDescription(level){
 const selected=clientAccessModules(level);
 return ['Client Requests',...CLIENT_ACCESS_OPTIONS.filter(o=>selected.includes(o.value)).map(o=>o.label)].join(' · ');
}
export function canManageClientAccess(user,profile){
 return user?.id===CLIENT_ACCESS_OWNER_ID && String(user?.email||'').trim().toLowerCase()===CLIENT_ACCESS_OWNER_EMAIL && profile?.role==='staff' && profile?.access_level==='supervisor';
}
export function isPortalOnlyProfile(profile){
 return profile?.role==='client'&&normalizeClientAccessLevel(profile?.access_level)===CLIENT_ACCESS_PORTAL;
}
export function clientAccessTabs(level){
 const modules=clientAccessModules(level);
 return [
  ...(modules.includes(CLIENT_ACCESS_PORTAL)?['client-portal']:[]),
  ...(modules.includes(CLIENT_ACCESS_OPERATIONS)?['payroll','services']:[]),
  ...(modules.includes(CLIENT_ACCESS_INVOICING)?['invoices','customers','products']:[]),
  ...(modules.includes(CLIENT_ACCESS_LOYALTY)?['loyalty']:[]),
  'client-requests'];
}
export function portalOnlyNavItems(items){
 return (Array.isArray(items)?items:[]).filter(it=>['client-portal','client-requests'].includes(it?.id));
}
export function clientAccessNavItems(items,level){
 const allowed=new Set(clientAccessTabs(level));
 return (Array.isArray(items)?items:[]).filter(it=>allowed.has(it?.id));
}
// Months before this date count as approved (Armando, 2026-12-21); later months
// need a CLOSED Monthly Close. Keep in sync with the RLS policy and RPC.
export const PORTAL_APPROVED_BEFORE='2026-09-01';
// Staff preview shows exactly what the client sees.
export function approvedPortalRows(rows,closes){
 const approved=new Set((Array.isArray(closes)?closes:[])
  .filter(c=>c?.status==='CLOSED').map(c=>String(c.period_start).slice(0,7)));
 return (Array.isArray(rows)?rows:[]).filter(r=>r?.data_complete&&(String(r.period_start)<PORTAL_APPROVED_BEFORE||approved.has(String(r.period_start).slice(0,7))));
}
