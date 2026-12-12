// Read-only supplier and Services employee withholding detail for the selected client workspace.
// Totals use the same FINAL Services and retentionAmount data as the Retentions
// company-wide ledger; remittances are not allocated to individual suppliers.
const cents = amount => Math.round((Number(amount)||0)*100);
const cash = minor => minor/100;
const txt = value => String(value??'').trim();
const dateOf = service => txt(service.date || service.service_date);
const supplierOf = s => txt(s.employeeName || s.employee_name);
const retentionOf = s => cents(s.retentionAmount ?? s.retention_amount);
const resourceOf = s => s.resourceType || s.resource_type || 'service_provider';
const validDate = date => /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(date);
const keyOf = name => name.normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('es');
const fields = ['gross','retained','subtotal','ivu','reimbursement','net'];
function sumFields(rows) {
  const sum = Object.fromEntries(fields.map(k=>[k,0]));
  for(const row of rows)for(const key of fields)sum[key]+=cents(row[key]);
  return Object.fromEntries(fields.map(k=>[k,cash(sum[k])]));
}
function amountsOf(s){
  const hasGrossOverride=(s.grossOverride ?? s.gross_override) !== null &&
    (s.grossOverride ?? s.gross_override) !== undefined &&
    (s.grossOverride ?? s.gross_override) !== '';
  const tipsRaw=Number(s.tipsRaw ?? s.tips_raw)||0;
  const tipsPct=Number(s.tipsRetentionPct ?? s.tips_retention_pct)||0;
  const tipsNet=tipsRaw*(1-tipsPct/100);
  const gross=cents(hasGrossOverride?s.grossOverride??s.gross_override:
    (Number(s.hours)||0)*(Number(s.payRate??s.pay_rate)||0)+tipsNet);
  const retained=retentionOf(s);
  const hasIvuOverride=(s.ivuAmountOverride ?? s.ivu_amount_override) !== null &&
    (s.ivuAmountOverride ?? s.ivu_amount_override) !== undefined &&
    (s.ivuAmountOverride ?? s.ivu_amount_override) !== '';
  const ivu=resourceOf(s)==='employee'?0:hasIvuOverride
    ? cents(s.ivuAmountOverride??s.ivu_amount_override)
    : Math.round(gross*(Number(s.ivuPct??s.ivu_pct)||0)/100);
  const reimbursement=cents(s.reimbursement);
  return {gross:cash(gross),retained:cash(retained),subtotal:cash(gross-retained),
    ivu:cash(ivu),reimbursement:cash(reimbursement),
    net:cash(gross-retained+ivu+reimbursement)};
}

export function supplierRetentionDetails(services=[],filters={}){
  const clientId=txt(filters.clientId);
  const rows=[];
  for(const s of services||[]){
    if(clientId && s.client_id && s.client_id!==clientId)continue;
    if(s.status!=='FINAL')continue;
    const date=dateOf(s);
    if(!validDate(date)||retentionOf(s)<=0)continue;
    const supplierName=supplierOf(s)||'Sin suplidor identificado';
    const resourceType=resourceOf(s)==='employee'?'employee':'service_provider';
    const supplierId=resourceType==='employee'?'employee:'+keyOf(supplierName):keyOf(supplierName);
    rows.push({
      id:txt(s.id),supplierId,supplierName,resourceType,
      date,period:date.slice(0,7),invoiceNumber:txt(s.invoiceNumber||s.invoice_number),
      ...amountsOf(s),
    });
  }
  const options=[...new Map(rows.map(r=>[r.supplierId,{id:r.supplierId,name:r.supplierName,resourceType:r.resourceType}])).values()]
    .sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const periods=[...new Set(rows.map(r=>r.period))].sort().reverse();
  const selectedSupplier=txt(filters.supplierId);
  const selectedPeriod=txt(filters.period);
  const selectedType=txt(filters.resourceType);
  const detail=rows.filter(r=>(!selectedSupplier||selectedSupplier==='all'||r.supplierId===selectedSupplier)
    && (!selectedPeriod||selectedPeriod==='all'||r.period===selectedPeriod)
    && (!selectedType||selectedType==='all'||r.resourceType===selectedType))
    .sort((a,b)=>b.date.localeCompare(a.date)||a.supplierName.localeCompare(b.supplierName,'es')||a.id.localeCompare(b.id));
  const bySupplier=new Map(),byMonth=new Map();
  for(const r of detail){
    if(!bySupplier.has(r.supplierId))bySupplier.set(r.supplierId,[]);
    bySupplier.get(r.supplierId).push(r);
    if(!byMonth.has(r.period))byMonth.set(r.period,[]);
    byMonth.get(r.period).push(r);
  }
  const supplierRows=[...bySupplier].map(([supplierId,items])=>({
    supplierId,supplierName:items[0].supplierName,resourceType:items[0].resourceType,records:items.length,...sumFields(items),
  })).sort((a,b)=>a.supplierName.localeCompare(b.supplierName,'es'));
  const monthlyRows=[...byMonth].map(([period,items])=>({
    period,records:items.length,suppliers:new Set(items.map(r=>r.supplierId)).size,...sumFields(items),
  })).sort((a,b)=>b.period.localeCompare(a.period));
  return {suppliers:options,periods,supplierRows,monthlyRows,lines:detail,totals:sumFields(detail),
    supplierCount:bySupplier.size,recordCount:detail.length,finalizedRetainedRecords:rows.length};
}
