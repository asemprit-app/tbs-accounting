// Read-only payroll withholding drilldown by employee inside one client.
// Uses only FINAL payroll runs (same scope/date convention as the company
// retention ledger); no employer remittances are assigned to individuals.
const cents = value => Math.round((Number(value) || 0) * 100);
const money = value => Math.round(value) / 100;
const str = value => String(value ?? '').trim();
const payDateOf = r => str(r.payDate || r.pay_date);
const isValidDate = date => /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(date);
const EMPLOYEE_FIELDS = Object.freeze([
  'gross', 'ss', 'medicare', 'sinot', 'pr', 'federal', 'employeeFica',
  'employeeWithheld', 'employerSs', 'employerMedicare', 'employerSinot',
  'employerFica', 'employerEstimated',
]);

function getLineAmounts(line) {
  const gross = cents(line.gross);
  const ss = cents(line.socialSecurity ?? line.social_security);
  const medicare = cents(line.medicare);
  const sinot = cents(line.sinot);
  const pr = cents(line.prIncomeTax ?? line.pr_income_tax);
  const federal = cents(line.federalIncomeTax ?? line.federal_income_tax);
  const employerMedicare = Math.max(0, Math.min(medicare, Math.round(gross * 0.0145)));
  const employerSs = ss;
  const employerSinot = sinot;
  return {
    gross, ss, medicare, sinot, pr, federal,
    employeeFica:ss+medicare,
    employeeWithheld:ss+medicare+sinot+pr+federal,
    employerSs,employerMedicare,employerSinot,
    employerFica:employerSs+employerMedicare,
    employerEstimated:employerSs+employerMedicare+employerSinot,
  };
}

const emptyTotals = () => Object.fromEntries(EMPLOYEE_FIELDS.map(k => [k,0]));
function sumFields(rows) {
  const totals = emptyTotals();
  for(const row of rows)
    for(const name of EMPLOYEE_FIELDS) totals[name] += cents(row[name]);
  return Object.fromEntries(EMPLOYEE_FIELDS.map(name => [name,money(totals[name])]));  
}

export function employeeRetentionDetails({employees=[],payrollRuns=[],payrollLines=[]}={},filters={}) {
  const runById = new Map((payrollRuns||[])
    .filter(run => run.status==='FINAL' && isValidDate(payDateOf(run)))
    .map(run => [str(run.id),run]));
  const employeeById = new Map((employees||[]).map(employee=>[str(employee.id),employee]));
  const all = [];
  for(const line of payrollLines||[]){
    const run = runById.get(str(line.payrollRunId || line.payroll_run_id));
    if(!run) continue;
    const id = str(line.employeeId || line.employee_id);
    const payDate = payDateOf(run), period = payDate.slice(0,7);
    const employee = employeeById.get(id);
    const amounts = getLineAmounts(line);
    all.push({
      id:str(line.id),employeeId:id || '(unlinked)',
      employeeName:employee?.name || (id ? `Empleado sin ficha · ${id}` : 'Empleado no identificado'),
      date:payDate,period,runId:str(run.id),runPeriodStart:str(run.periodStart || run.period_start),
      runPeriodEnd:str(run.periodEnd || run.period_end),
      ...Object.fromEntries(EMPLOYEE_FIELDS.map(name => [name,money(amounts[name])])),
    });
  }
  const periods = [...new Set(all.map(row=>row.period))].sort().reverse();
  const employeeOptions = [
    ...(employees||[]).map(e=>({id:str(e.id),name:str(e.name)||'Empleado sin nombre',active:e.active!==false})),
    ...all.filter(r=>!employeeById.has(r.employeeId))
      .map(r=>({id:r.employeeId,name:r.employeeName,active:false})),
  ];
  const uniqueEmployees = [...new Map(employeeOptions.map(e=>[e.id,e])).values()]
    .sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const selectedEmployee = str(filters.employeeId);
  const selectedPeriod = str(filters.period);
  const filtered = all.filter(r=>(!selectedEmployee || selectedEmployee==='all' || r.employeeId===selectedEmployee)
    && (!selectedPeriod || selectedPeriod==='all' || r.period===selectedPeriod))
    .sort((a,b)=>b.date.localeCompare(a.date) || a.employeeName.localeCompare(b.employeeName,'es') || a.id.localeCompare(b.id));

  const byEmployee = new Map();
  const byPeriod = new Map();
  for(const r of filtered) {
    if(!byEmployee.has(r.employeeId)) byEmployee.set(r.employeeId,{employeeId:r.employeeId,employeeName:r.employeeName,lines:[]});
    byEmployee.get(r.employeeId).lines.push(r);
    if(!byPeriod.has(r.period))byPeriod.set(r.period,[]);
    byPeriod.get(r.period).push(r);
  }
  const employeesSummary = [...byEmployee.values()]
    .map(e=>({employeeId:e.employeeId,employeeName:e.employeeName,checks:e.lines.length,...sumFields(e.lines)}))
    .sort((a,b)=>a.employeeName.localeCompare(b.employeeName,'es'));
  const monthlySummary = [...byPeriod.entries()].map(([period,lines])=>({
    period,checks:lines.length,employees:new Set(lines.map(l=>l.employeeId)).size,...sumFields(lines),
  })).sort((a,b)=>b.period.localeCompare(a.period));

  return {
    periods,employees:uniqueEmployees,employeeRows:employeesSummary,
    monthlyRows:monthlySummary,lines:filtered,totals:sumFields(filtered),
    checkCount:filtered.length,employeeCount:byEmployee.size,finalizedLineCount:all.length,
  };
}
