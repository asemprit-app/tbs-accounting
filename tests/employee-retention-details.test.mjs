import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {employeeRetentionDetails} from '../src/tbsEmployeeRetentionDetails.js';

const employees=[
 {id:'e1',name:'Ada',active:true},
 {id:'e2',name:'Bruno',active:true},
 {id:'e3',name:'Carla',active:false},
];
const payrollRuns=[
 {id:'r1',payDate:'2026-10-16',status:'FINAL',periodStart:'2026-10-01',periodEnd:'2026-10-15'},
 {id:'r2',payDate:'2026-10-30',status:'FINAL',periodStart:'2026-10-16',periodEnd:'2026-10-29'},
 {id:'r3',payDate:'2026-11-13',status:'FINAL'},
 {id:'r4',payDate:'2026-11-27',status:'DRAFT'},
 {id:'r5',payDate:'',status:'FINAL'},
];
const lines=[
 {id:'l1',payrollRunId:'r1',employeeId:'e1',gross:1000,socialSecurity:62,medicare:14.5,
   prIncomeTax:40,federalIncomeTax:0,sinot:3},
 {id:'l2',payrollRunId:'r1',employeeId:'e2',gross:900,socialSecurity:55.8,medicare:13.05,
   prIncomeTax:10,federalIncomeTax:4,sinot:2.7},
 {id:'l3',payrollRunId:'r2',employeeId:'e1',gross:2000,socialSecurity:124,medicare:29,
   prIncomeTax:100,federalIncomeTax:5,sinot:6},
 {id:'l4',payrollRunId:'r3',employeeId:'e3',gross:600,socialSecurity:37.2,medicare:8.7,
   prIncomeTax:0,federalIncomeTax:0,sinot:0},
 {id:'l5',payrollRunId:'r4',employeeId:'e1',gross:100000,socialSecurity:6200,medicare:1450,
   prIncomeTax:500,sinot:100},
 {id:'l6',payrollRunId:'r5',employeeId:'e1',gross:2000,socialSecurity:124,medicare:29,
   prIncomeTax:90,sinot:5},
];

test('only FINAL payroll with valid pay dates is included, including inactive historical employees',()=>{
 const v=employeeRetentionDetails({employees,payrollRuns,payrollLines:lines});
 assert.equal(v.finalizedLineCount,4);
 assert.equal(v.checkCount,4);
 assert.deepEqual(v.periods,['2026-11','2026-10']);
 assert.equal(v.employeeCount,3);
 assert.equal(v.employeeRows.find(x=>x.employeeId==='e3').employeeName,'Carla');
 assert.equal(v.employees.find(x=>x.id==='e3').active,false);
 assert.equal(v.totals.gross,4500);
});
test('employee selector aggregates all paychecks with separate SS, Medicare, SINOT, PR and Federal',()=>{
 const v=employeeRetentionDetails({employees,payrollRuns,payrollLines:lines},{employeeId:'e1'});
 assert.equal(v.checkCount,2);
 assert.equal(v.totals.gross,3000);
 assert.equal(v.totals.ss,186);
 assert.equal(v.totals.medicare,43.5);
 assert.equal(v.totals.employeeFica,229.5);
 assert.equal(v.totals.sinot,9);
 assert.equal(v.totals.pr,140);
 assert.equal(v.totals.federal,5);
 assert.equal(v.totals.employeeWithheld,383.5);
 assert.equal(v.totals.employerFica,229.5);
 assert.equal(v.totals.employerEstimated,238.5);
});
test('month and employee can be combined; periods use pay date, not payroll period start',()=>{
 const v=employeeRetentionDetails({employees,payrollRuns,payrollLines:lines},
  {employeeId:'e1',period:'2026-10'});
 assert.equal(v.checkCount,2);
 assert.equal(v.monthlyRows.length,1);
 assert.equal(v.monthlyRows[0].period,'2026-10');
 assert.equal(v.employeeRows.length,1);
 assert.deepEqual(v.lines.map(x=>x.date),['2026-10-30','2026-10-16']);
 const empty=employeeRetentionDetails({employees,payrollRuns,payrollLines:lines},
  {employeeId:'e3',period:'2026-10'});
 assert.equal(empty.checkCount,0);
 assert.equal(empty.employeeRows.length,0);
 assert.equal(empty.employees.length,3);
});
test('employer matching Medicare does not exceed regular 1.45% when higher amount withheld',()=>{
 const v=employeeRetentionDetails({
  employees,payrollRuns:[{id:'x',pay_date:'2026-12-01',status:'FINAL'}],
  payrollLines:[{id:'y',payroll_run_id:'x',employee_id:'e1',gross:1000,
   social_security:62,medicare:23.50,sinot:3,pr_income_tax:7,federal_income_tax:2}],
 });
 assert.equal(v.totals.medicare,23.50);
 assert.equal(v.totals.employerMedicare,14.50);
 assert.equal(v.totals.employeeFica,85.50);
 assert.equal(v.totals.employerFica,76.50);
});
test('orphaned payroll employee remains auditable without silently dropping its withholding',()=>{
 const v=employeeRetentionDetails({
  employees:[],payrollRuns:[{id:'x',pay_date:'2026-11-05',status:'FINAL'}],
  payrollLines:[{id:'y',payroll_run_id:'x',employee_id:'deleted-emp',gross:50,sinot:1}],
 });
 assert.equal(v.employeeCount,1);
 assert.match(v.employeeRows[0].employeeName,/deleted-emp/);
 assert.equal(v.employeeRows[0].sinot,1);
});
test('existing company matrix remains unfiltered and employee props are scoped from current client',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const view=readFileSync(new URL('../src/TBSRetentionsView.jsx',import.meta.url),'utf8');
 const detail=readFileSync(new URL('../src/TBSEmployeeRetentions.jsx',import.meta.url),'utf8');
 assert.match(app,/employees=\{employees\} payrollRuns=\{payrollRuns\} payrollLines=\{payrollLines\}/);
 assert.match(view,/<TBSEmployeeRetentions key=\{clientId\} clientId=\{clientId\}/);
 assert.match(view,/<TBSRetentionMatrix services=\{services\} payrollRuns=\{payrollRuns\}/);
 assert.match(detail,/Seleccionar empleado para retenciones/);
 assert.match(detail,/Exportar detalle Excel/);
});
