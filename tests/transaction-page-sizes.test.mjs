import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  TRANSACTION_PAGE_SIZE_OPTIONS,
  transactionPageModel,
} from '../src/tbsTransactionPagination.js';

test('Transactions offers more than 50 including all filtered rows',()=>{
  assert.deepEqual(TRANSACTION_PAGE_SIZE_OPTIONS,[50,100,250,500,1000,'all']);
  for(const size of TRANSACTION_PAGE_SIZE_OPTIONS){
    const model=transactionPageModel(1531,1,size);
    assert.equal(model.pageSize,size==='all'?1531:size);
    assert.equal(model.firstVisible,1);
    assert.equal(model.lastVisible,Math.min(1531,model.pageSize));
    assert.equal(model.totalPages,size==='all'?1:Math.ceil(1531/size));
  }
});

test('default 50 pagination, inclusive row range and final partial page',()=>{
  assert.deepEqual(transactionPageModel(121,1),{
    pageSize:50,totalPages:3,page:1,start:0,end:50,firstVisible:1,lastVisible:50,
  });
  assert.deepEqual(transactionPageModel(121,3,50),{
    pageSize:50,totalPages:3,page:3,start:100,end:121,firstVisible:101,lastVisible:121,
  });
});

test('changing page size clamps pages, and all mode is reversible',()=>{
  const initial=transactionPageModel(900,9,100);
  assert.equal(initial.page,9);
  const bigger=transactionPageModel(900,9,250);
  assert.equal(bigger.page,4);
  assert.equal(bigger.firstVisible,751);
  assert.equal(bigger.lastVisible,900);
  const all=transactionPageModel(900,9,'all');
  assert.equal(all.totalPages,1);
  assert.equal(all.lastVisible,900);
  const small=transactionPageModel(900,1,50);
  assert.equal(small.totalPages,18);
});

test('empty datasets, bogus sizes and invalid page numbers are safe',()=>{
  const empty=transactionPageModel(0,9,'all');
  assert.equal(empty.totalPages,1);
  assert.equal(empty.page,1);
  assert.equal(empty.firstVisible,0);
  assert.equal(empty.lastVisible,0);
  assert.equal(empty.pageSize,1);
  assert.equal(transactionPageModel(70,99,200).pageSize,50);
  assert.equal(transactionPageModel(70,-3,50).page,1);
  assert.equal(transactionPageModel(70,999,50).page,2);
});

test('Transactions view displays page size selector and recomputes rows before bulk selection',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const start=app.indexOf('function TransactionsView(');
  const end=app.indexOf('\nfunction ',start+20);
  const section=app.slice(start,end);
  assert.match(section,/\[rowsPerPage, setRowsPerPage\] = useState\(50\)/);
  assert.match(section,/transactionPageModel\(combinedRows\.length,page,rowsPerPage\)/);
  assert.match(section,/\[combinedRows, page, PAGE_SIZE\]/);
  assert.match(section,/setPage\(1\);\s*setSelected\(\[\]\);/);
  assert.match(section,/aria-label="Transacciones por página"/);
  assert.match(section,/TRANSACTION_PAGE_SIZE_OPTIONS\.map/);
  assert.match(section,/const pageTransactionIds=transactionPageSelectionIds\(pagedRows\)/);
  assert.match(section,/firstVisible.*lastVisible/s);
});
