// Client access types. "portal" clients only see Mi negocio (approved Monthly
// Close results). "admin" is the historical client access: Mi negocio, Payroll,
// Services and Client Requests. Restrictive RLS enforces the same boundary.
export const CLIENT_ACCESS_PORTAL='portal';
export const CLIENT_ACCESS_OPERATIONS='admin';
export const CLIENT_ACCESS_LEVELS=Object.freeze([CLIENT_ACCESS_PORTAL,CLIENT_ACCESS_OPERATIONS]);

export function normalizeClientAccessLevel(value){
 return CLIENT_ACCESS_LEVELS.includes(value)?value:CLIENT_ACCESS_PORTAL;
}
export function isPortalOnlyProfile(profile){
 return profile?.role==='client'&&profile?.access_level===CLIENT_ACCESS_PORTAL;
}
export function portalOnlyNavItems(items){
 return (Array.isArray(items)?items:[]).filter(it=>it?.id==='client-portal');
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
