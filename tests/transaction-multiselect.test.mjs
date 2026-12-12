import test from 'node:test';
import assert from 'node:assert/strict';
import {transactionMatchesFilters as matches,journalEntryMatchesTransactionFilters as journalMatches} from '../src/tbsTransactionListFilter.js';

const row={id:'1',date:'2026-01-15',description:'Office supplies',gl:'5010',sourceGL:'1005',status:'REVIEW',amount:-20};
test('multiple choices are OR within each group and AND between groups by default',()=>{
 const f={gl:['5000','5010'],sourceGL:['1000','1005'],status:['AUTO','REVIEW']};
 assert.equal(matches(row,f),true);
 assert.equal(matches({...row,sourceGL:'2020'},f),false);
 assert.equal(matches({...row,sourceGL:'2020'},f,'',{matchMode:'any'}),true);
 assert.equal(matches({...row,date:'2026-02-01'},{...f,dateTo:'2026-01-31'},'',{matchMode:'any'}),false);
});
test('empty selections do not constrain results and scalar filters remain compatible',()=>{
 assert.equal(matches(row,{gl:[],sourceGL:[],status:[]}),true);
 assert.equal(matches(row,{gl:'5010',sourceGL:'1005',status:'REVIEW'}),true);
 assert.equal(matches(row,{gl:'5000'}),false);
});
test('special uncategorized and unassigned choices retain their semantics',()=>{
 const f={gl:['5010','__uncat_expense__'],sourceGL:['1005','__unassigned__']};
 assert.equal(matches({...row,gl:'',sourceGL:null},f),true);
 assert.equal(matches({...row,gl:'',amount:20},f),false);
});
test('journal lines match categories but cannot match missing source or status',()=>{
 const je={...row,isJE:true,sourceGL:null,status:undefined};
 assert.equal(journalMatches(je,{gl:['5000','5010']}),true);
 assert.equal(journalMatches(je,{sourceGL:['__unassigned__','1005']}),false);
 assert.equal(journalMatches(je,{status:['REVIEW','AUTO']}),false);
 assert.equal(journalMatches(je,{gl:['5010'],status:['AUTO']},'','any'),true);
});
