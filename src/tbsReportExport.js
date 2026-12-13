import {jsPDF} from 'jspdf';

// Actual OOXML workbook, not CSV renamed as .xlsx. Inline strings prevent
// formula execution from imported names, references and descriptions.
const enc=new TextEncoder();
const xml=v=>String(v??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const prefix='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;return i>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function concat(parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;}
function zip(files){
 const local=[],central=[];let offset=0;
 for(const [path,body] of Object.entries(files)){
  const name=enc.encode(path),data=enc.encode(body),crc=crc32(data);
  const h=new Uint8Array(30),v=new DataView(h.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);
  local.push(h,name,data);
  const d=new Uint8Array(46),w=new DataView(d.buffer);
  w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);
  central.push(d,name);offset+=h.length+name.length+data.length;
 }
 const directory=concat(central),end=new Uint8Array(22),v=new DataView(end.buffer);
 v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length/2,true);v.setUint16(10,central.length/2,true);v.setUint32(12,directory.length,true);v.setUint32(16,offset,true);
 return concat([...local,directory,end]);
}
function col(n){let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
function width(rows,i){let max=12;for(const row of rows){max=Math.max(max,Math.min(52,String(row[i]??'').length+3));}return max;}
function worksheet(rows){
 const count=rows.reduce((n,r)=>Math.max(n,r.length),1);
 if(count>16384||rows.length>1048576)throw Error('El reporte excede los límites de Excel.');
 return prefix+'<worksheet xmlns="'+ns+'"><cols>'+Array.from({length:count},(_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width(rows,i)+'" customWidth="1"/>').join('')+'</cols><sheetData>'+
 rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>{
  const ref=col(j)+(i+1),header=i===0||(/^total/i.test(String(r[0]))&&j===0);
  if(typeof v==='number'&&Number.isFinite(v))return '<c r="'+ref+'" s="2"><v>'+v+'</v></c>';
  return '<c r="'+ref+'" t="inlineStr"'+(header?' s="1"':'')+'><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
 }).join('')+'</row>').join('')+'</sheetData></worksheet>';
}
export function workbookBytes(sheets){
 if(!sheets.length)throw Error('No hay hojas para exportar.');
 const used=new Set();
 const names=sheets.map((s,i)=>{let name=String(s.name||'Reporte').replace(/[\[\]:*?\/\\]/g,' ').replace(/^'+|'+$/g,'').trim().slice(0,31)||'Reporte';if(used.has(name.toLowerCase()))name=name.slice(0,24)+' '+(i+1);used.add(name.toLowerCase());return name;});
 const files={
 '[Content_Types].xml':prefix+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((s,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>',
 '_rels/.rels':prefix+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':prefix+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+names.map((n,i)=>'<sheet name="'+xml(n)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>',
 'xl/_rels/workbook.xml.rels':prefix+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((s,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':prefix+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17365D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
 };
 sheets.forEach((s,i)=>{files['xl/worksheets/sheet'+(i+1)+'.xml']=worksheet(s.rows);});
 return zip(files);
}
export function parseReportCsv(input,{quotedNumbers=false}={}){
 const s=String(input).replace(/^\uFEFF/,'');
 let rows=[],row=[],value='',quoted=false,wasQuoted=false;
 function push(){const numeric=/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)&&(!wasQuoted||quotedNumbers)&&Number.isFinite(Number(value));row.push(numeric?Number(value):value);value='';wasQuoted=false;}
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(quoted){if(c==='"'){if(s[i+1]==='"'){value+='"';i++;}else quoted=false;}else value+=c;continue;}
  if(c==='"'&&!value){quoted=true;wasQuoted=true;}else if(c===',')push();else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;push();rows.push(row);row=[];}else value+=c;
 }
 if(quoted)throw Error('Datos de reporte incompletos.');
 if(value||row.length){push();rows.push(row);}
 return rows;
}
function filename(base,ext){return String(base||'Reporte').replace(/\.(csv|xlsx|pdf)$/i,'').replace(/[\\/:*?"<>|]/g,'_')+'.'+ext;}
function download(bytes,name){const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function reportPdf(sheets,title='Reporte'){
 const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'}),pageW=297,pageH=210,margin=12;let first=true;
 for(const sheet of sheets){
  const rows=sheet.rows,columns=rows.reduce((n,r)=>Math.max(n,r.length),1);
  // Split wide reports into column bands, retaining the identifier column.
  const bands=[];for(let start=1;start<columns;start+=6)bands.push([0,...Array.from({length:Math.min(6,columns-start)},(_,i)=>start+i)]);if(!bands.length)bands.push([0]);
  bands.forEach((indices,band)=>{
   const weights=indices.map(i=>width(rows,i));const total=weights.reduce((a,b)=>a+b,0);const widths=weights.map(w=>w/total*(pageW-2*margin));
   let y=0;
   function page(){if(!first)doc.addPage();first=false;doc.setFont('helvetica','bold');doc.setFontSize(14);doc.setTextColor(23,54,93);doc.text(doc.splitTextToSize(title,pageW-2*margin).slice(0,2),margin,12);doc.setFontSize(10);doc.text(sheet.name+(bands.length>1?' | Columnas '+(band+1)+' de '+bands.length:''),margin,25);y=31;}
   function draw(row,isHeader=false){
    doc.setFont('helvetica',isHeader?'bold':'normal');doc.setFontSize(8);
    const values=indices.map((i,j)=>doc.splitTextToSize(typeof row[i]==='number'?row[i].toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:2}):String(row[i]??''),Math.max(5,widths[j]-3)));
    const lineCount=Math.max(1,...values.map(v=>v.length));
    for(let start=0;start<lineCount;){
     let available=Math.floor((pageH-margin-y-2)/4);
     if(available<1){page();if(!isHeader&&rows.length)draw(rows[0],true);available=Math.max(1,Math.floor((pageH-margin-y-2)/4));}
     const n=Math.min(available,lineCount-start),h=n*4+2;
     if(isHeader){doc.setFillColor(23,54,93);doc.rect(margin,y,pageW-2*margin,h,'F');doc.setTextColor(255,255,255);}else{doc.setTextColor(31,41,55);doc.setDrawColor(226,232,240);doc.line(margin,y+h,pageW-margin,y+h);}
     let x=margin;values.forEach((v,j)=>{const lines=v.slice(start,start+n);if(lines.length)doc.text(lines,x+1.5,y+3.5);x+=widths[j];});y+=h;start+=n;
    }
   }
   page();rows.forEach((row,i)=>draw(row,i===0));
  });
 }
 const pages=doc.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(100,116,139);doc.text('Página '+i+' / '+pages,pageW-margin,pageH-5,{align:'right'});}
 return doc;
}
export function exportReportSheets(sheets,base,format='xlsx',title=base){
 if(format==='pdf'){reportPdf(sheets,title).save(filename(base,'pdf'));return;}
 if(format!=='xlsx')throw Error('Formato no admitido.');
 download(workbookBytes(sheets),filename(base,'xlsx'));
}
export function exportReportRows(rows,base,format='xlsx',title=base){exportReportSheets([{name:'Reporte',rows}],base,format,title);}
export function exportLegacyReportCsv(csv,base,format='xlsx',title=base,options){exportReportRows(parseReportCsv(csv,options),base,format,title);}
