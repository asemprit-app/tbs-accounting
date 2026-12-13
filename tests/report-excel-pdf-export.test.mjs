import test from 'node:test';
import assert from 'node:assert/strict';
import {workbookBytes,parseReportCsv,reportPdf} from '../src/tbsReportExport.js';
import {readFileSync} from 'node:fs';

function zipEntries(bytes){
 const out={},decoder=new TextDecoder(),v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let p=0;while(v.getUint32(p,true)===0x04034b50){
  const len=v.getUint32(p+18,true),nameLen=v.getUint16(p+26,true),extra=v.getUint16(p+28,true),start=p+30+nameLen+extra;
  const name=decoder.decode(bytes.subarray(p+30,p+30+nameLen));
  out[name]=decoder.decode(bytes.subarray(start,start+len));p=start+len;
 }
 assert.equal(v.getUint32(p,true),0x02014b50);
 return out;
}
test('Excel download is a real OOXML ZIP with numeric amounts, preserved identifiers, escaped text and multiple sheets',()=>{
 const bytes=workbookBytes([{name:'Detalle',rows:[['Nombre','Factura','Monto'],['=1+1 & <texto>','00123',-125.5]]},{name:'Resumen',rows:[['Total',-125.5]]}]);
 const files=zipEntries(bytes);
 assert.ok(files['[Content_Types].xml']);
 assert.match(files['xl/workbook.xml'],/name="Detalle".*name="Resumen"/);
 const s=files['xl/worksheets/sheet1.xml'];
 assert.match(s,/<c r="C2" s="2"><v>-125.5<\/v><\/c>/);
 assert.match(s,/<t xml:space="preserve">00123<\/t>/);
 assert.match(s,/=1\+1 &amp; &lt;texto&gt;/);
 assert.doesNotMatch(s,/<f>/);
});
test('Legacy register conversion preserves quoted identifiers and numeric amounts',()=>{
 assert.deepEqual(parseReportCsv('Name,Invoice,Amount\r\n"A, B","00123",-42.50\r\n'),[['Name','Invoice','Amount'],['A, B','00123',-42.5]]);
 assert.deepEqual(parseReportCsv('"a ""b""","two\nlines",100.25\n'),[['a "b"','two\nlines',100.25]]);
});
test('PDF splits wide tables and paginates long reports',()=>{
 const rows=[Array.from({length:14},(_,i)=>'Column '+i),...Array.from({length:90},(_,i)=>Array.from({length:14},(_,j)=>j===0?'Row '+i:i*j))];
 const pdf=reportPdf([{name:'Detalle',rows}],'Prueba');
 assert.ok(pdf.getNumberOfPages()>3);
 assert.match(pdf.output(),/^%PDF-/);
});
test('Retention report screens expose Excel and PDF and preserve bank CSV import',()=>{
 for(const file of ['TBSEmployeeRetentions.jsx','TBSSupplierRetentions.jsx','TBSRetentionsView.jsx','TBSRetentionMatrix.jsx']){
  const source=readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
  assert.match(source,/Excel/);assert.match(source,/PDF/);assert.doesNotMatch(source,/>Exportar[^<]*CSV/);
 }
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/Import bank CSV/);assert.doesNotMatch(app,/>Export CSV/);
});
