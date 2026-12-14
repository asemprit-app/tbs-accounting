import test from 'node:test';
import assert from 'node:assert/strict';
import {REQUIRED_CLOSE_TASK_KEYS,closeTaskCounts,closeReportRequired} from '../src/tbsCloseRules.js';
import {canRequestCloseReview,canApproveClose} from '../src/tbsCloseReviewWorkflow.js';
import {buildCloseOverviewRows} from '../src/tbsCloseOverview.js';
const tasks=REQUIRED_CLOSE_TASK_KEYS.filter(k=>k!=='report').map(task_key=>({close_id:'c',task_key,status:'DONE'}));
test('Report delivery is excluded from progress and review only when profile says no reports',()=>{
 assert.equal(closeTaskCounts(tasks,false).total,9);
 assert.equal(closeTaskCounts(tasks,false).pending,0);
 assert.equal(closeTaskCounts(tasks,true).pending,1);
 assert.equal(canRequestCloseReview(tasks,[],false),true);
 assert.equal(canRequestCloseReview(tasks,[],true),false);
 assert.equal(canRequestCloseReview(tasks,[{priority:'HIGH',status:'OPEN'}],false),false);
 assert.equal(canApproveClose({status:'READY_FOR_REVIEW',assigned_to:'a'},tasks,[],'b',false),true);
 const [r]=buildCloseOverviewRows([{id:'a',name:'A',financial_reports_required:false}],[{id:'c',client_id:'a',status:'IN_PROGRESS'}],tasks,[]);
 assert.equal(r.progress,100);assert.equal(r.total,9);assert.equal(r.reportRequired,false);
});
test('Approved historical closes retain their report requirement snapshot',()=>{
 assert.equal(closeReportRequired(false,{status:'CLOSED'}),true);
 assert.equal(closeReportRequired(true,{status:'CLOSED',financial_reports_required_at_close:false}),false);
 assert.equal(closeReportRequired(false,{status:'IN_PROGRESS'}),false);
});
