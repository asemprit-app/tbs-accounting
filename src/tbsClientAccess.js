// The client access level controls navigation and data access. Existing admin
// clients keep their original payroll/services access; unknown levels fail closed.
export const CLIENT_ACCESS_OWNER_EMAIL='asemprit@twelvestrategies.com';
export const CLIENT_ACCESS_OWNER_ID='b6ea3040-f313-4a4d-a9d6-328e7397f7ce';
export const CLIENT_ACCESS_PORTAL='portal';
export const CLIENT_ACCESS_OPERATIONS='admin';
export const CLIENT_ACCESS_INVOICING='invoicing';
export const CLIENT_ACCESS_LOYALTY='loyalty';
export const CLIENT_ACCESS_OPTIONS=Object.freeze([
 {value:CLIENT_ACCESS_OPERATIONS,label:'Payroll & Services',description:'Mi negocio, Payroll, Services y Client Requests.'},
 {value:CLIENT_ACCESS_INVOICING,label:'Invoices / Customers / Products & Services',description:'Mi negocio, Client Requests, facturas, clientes y catálogo de productos y servicios.'},
 {value:CLIENT_ACCESS_LOYALTY,label:'Loyalty (TBLP)',description:'Mi negocio, Client Requests y programa de lealtad: miembros, premios, QR, cajas e indicadores.'},
 {value:CLIENT_ACCESS_PORTAL,label:'Solo Mi negocio',description:'Portal con resultados aprobados y Client Requests (incluido en todos los accesos).'},
]);
export const CLIENT_ACCESS_LEVELS=Object.freeze(CLIENT_ACCESS_OPTIONS.map(o=>o.value));
export function normalizeClientAccessLevel(value){
 return CLIENT_ACCESS_LEVELS.includes(value)?value:CLIENT_ACCESS_PORTAL;
}
export function canManageClientAccess(user,profile){
 return user?.id===CLIENT_ACCESS_OWNER_ID && String(user?.email||'').trim().toLowerCase()===CLIENT_ACCESS_OWNER_EMAIL && profile?.role==='staff' && profile?.access_level==='supervisor';
}
export function isPortalOnlyProfile(profile){
 return profile?.role==='client'&&normalizeClientAccessLevel(profile?.access_level)===CLIENT_ACCESS_PORTAL;
}
export function clientAccessTabs(level){
 switch(normalizeClientAccessLevel(level)){
  case CLIENT_ACCESS_OPERATIONS:return ['client-portal','payroll','services','client-requests'];
  case CLIENT_ACCESS_INVOICING:return ['client-portal','invoices','customers','products','client-requests'];
  case CLIENT_ACCESS_LOYALTY:return ['client-portal','loyalty','client-requests'];
  default:return ['client-portal','client-requests'];
 }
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
