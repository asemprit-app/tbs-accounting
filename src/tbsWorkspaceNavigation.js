// The same workflow order and internal-screen authorization are applied to
// both navigation and Workspace's route guard. Client modules are filtered by
// their separately assigned access level before any grouping.
export const CFO_ONLY_WORKSPACE_TABS=Object.freeze(['client-portal','check-templates','loyalty']);
export const SUPERVISOR_WORKSPACE_TABS=Object.freeze(['monthly-close-overview','staff-access']);
export const STAFF_NAV_GROUPS=Object.freeze([
 {label:'Overview',ids:['dashboard']},
 {label:'Client operations',ids:['client-requests','customers','products','invoices','payroll','services','retentions']},
 {label:'Accounting',ids:['transactions','rules','accounts','journal','reconciliation']},
 {label:'Monthly close & reporting',ids:['monthly-close','tbs-review','monthly-close-overview','operational-kpis','reports']},
 {label:'CFO administration',ids:['client-portal','check-templates','loyalty','staff-access']},
]);
export const CLIENT_NAV_GROUPS=Object.freeze([
 {label:'My business',ids:['client-portal','client-requests']},
 {label:'Operations',ids:['customers','products','invoices','payroll','services','loyalty']},
]);
const knownStaffTabs=new Set(STAFF_NAV_GROUPS.flatMap(g=>g.ids));
export function canOpenStaffWorkspaceTab(id,{isCfo=false,isSupervisor=false}={}){
 if(!knownStaffTabs.has(id))return false;
 if(CFO_ONLY_WORKSPACE_TABS.includes(id))return isCfo===true;
 if(SUPERVISOR_WORKSPACE_TABS.includes(id))return isSupervisor===true;
 return true;
}
export function staffAccessNavItems(items,permissions){
 return (Array.isArray(items)?items:[]).filter(item=>canOpenStaffWorkspaceTab(item?.id,permissions));
}
export function groupWorkspaceNav(items,{isStaff=false}={}){
 const byId=new Map((items||[]).map(item=>[item.id,item]));
 return (isStaff?STAFF_NAV_GROUPS:CLIENT_NAV_GROUPS).map(group=>({
  label:group.label,items:group.ids.map(id=>byId.get(id)).filter(Boolean)
 })).filter(group=>group.items.length);
}
