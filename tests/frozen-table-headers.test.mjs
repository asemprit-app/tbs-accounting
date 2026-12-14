import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const src=new URL('../src/',import.meta.url);
const read=name=>readFileSync(new URL(name,src),'utf8');

test('All interactive table header groups have a shared scroll wrapper',()=>{
 let total=0;
 for(const name of readdirSync(src).filter(n=>n.endsWith('.jsx'))){
  const source=read(name);
  for(const match of source.matchAll(/<table\b[\s\S]*?<\/table>/g)){
   if(!/<thead\b/.test(match[0]))continue;
   total++;
   assert.match(source.slice(Math.max(0,match.index-100),match.index),/<div className="tbs-table-scroll" tabIndex=\{0\}>\s*$/,name);
  }
 }
 assert.ok(total>=50);
});
test('Shared styles are loaded, support multi-row headings and do not clip print reports',()=>{
 assert.match(read('main.jsx'),/import '\.\/tbsFrozenTables\.css'/);
 const css=read('tbsFrozenTables.css');
 assert.match(css,/\.tbs-table-scroll\s*\{[^}]*max-height:[^}]*overflow:\s*auto/s);
 assert.match(css,/\.tbs-table-scroll > table > thead\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0/s);
 assert.match(css,/@media print[\s\S]*display:\s*contents\s*!important/);
 assert.match(css,/@media print[\s\S]*display:\s*table-header-group\s*!important/);
 assert.match(read('TBSRetentionMatrix.jsx'),/rowSpan=\{2\}/);
 assert.match(read('App.jsx'),/g\.type\}<\/div>\s*<div className="tbs-table-scroll"[^>]*>\s*<table[\s\S]*?<thead><tr[^>]*>.*Code<\/th>/);
});
