import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,Filter,ArrowUp,ArrowDown,Search,X} from 'lucide-react';
import {isNumericCloseHeader,searchCloseHeaderValues,toggleCloseHeaderValues} from './tbsCloseOverview.js';

const control={border:'1px solid #CBD5E1',borderRadius:6,background:'#fff',color:'#17365D',fontSize:12,padding:'7px 11px',cursor:'pointer'};
const menuItem={display:'flex',alignItems:'center',gap:9,padding:'9px 10px',border:'0',borderRadius:6,background:'#F6F8FB',textAlign:'left',color:'#17365D',fontSize:13,cursor:'pointer',width:'100%'};
function FilterPopover({anchor,label,column,options,selected,sortDirection,onApply,onSort,onClearSort,onClose}){
 const menu=useRef(null),searchInput=useRef(null),allBox=useRef(null);
 const [query,setQuery]=useState('');
 const available=options.map(([value])=>value);
 const [draft,setDraft]=useState(()=>selected===null?available:available.filter(value=>selected.includes(value)));
 const [position,setPosition]=useState({left:8,top:8,visibility:'hidden'});
 const matches=searchCloseHeaderValues(options,query);
 const matchValues=matches.map(([value])=>value),chosen=new Set(draft);
 const allChecked=matches.length>0&&matchValues.every(v=>chosen.has(v));
 const partial=matchValues.some(v=>chosen.has(v))&&!allChecked;
 useEffect(()=>{if(allBox.current)allBox.current.indeterminate=partial;},[partial]);
 useLayoutEffect(()=>{
   if(!anchor.current||!menu.current)return;
   const r=anchor.current.getBoundingClientRect(),box=menu.current.getBoundingClientRect();
   const vw=window.innerWidth,vh=window.innerHeight;
   const left=Math.max(8,Math.min(r.right-box.width,vw-box.width-8));
   const below=r.bottom+5,above=r.top-box.height-5;
   const top=below+box.height<=vh-8?below:above>=8?above:Math.max(8,vh-box.height-8);
   setPosition({left,top,visibility:'visible'});
 },[anchor,query]);
 useEffect(()=>{
   searchInput.current?.focus({preventScroll:true});
   function outside(e){if(!menu.current?.contains(e.target)&&!anchor.current?.contains(e.target))onClose(false);}
   function escape(e){if(e.key==='Escape'){e.preventDefault();onClose(true);}}
   function closeOnScroll(e){if(!(e.target instanceof Node)||!menu.current?.contains(e.target))onClose(false);}
   function resize(){onClose(false);}
   document.addEventListener('pointerdown',outside);
   document.addEventListener('keydown',escape);
   window.addEventListener('resize',resize);
   window.addEventListener('scroll',closeOnScroll,true);
   return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);window.removeEventListener('resize',resize);window.removeEventListener('scroll',closeOnScroll,true);};
 },[anchor,onClose]);
 const numeric=isNumericCloseHeader(column);
 const asc=numeric?'De menor a mayor':'De A a Z',desc=numeric?'De mayor a menor':'De Z a A';
 function apply(){
   const values=available.filter(v=>chosen.has(v));
   onApply(values.length===available.length?null:values);
   onClose(true);
 }
 return createPortal(
   <div ref={menu} role="dialog" aria-label={'Ordenar y filtrar '+label}
    style={{position:'fixed',...position,zIndex:2000,width:'min(300px, calc(100vw - 16px))',maxHeight:'calc(100vh - 16px)',overflowY:'auto',boxSizing:'border-box',background:'#fff',border:'1px solid #B8C8DB',borderRadius:9,boxShadow:'0 10px 25px #17365D26',padding:11,color:'#1E293B',fontSize:13}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10,gap:8}}>
     <strong style={{fontSize:13,color:'#17365D'}}>{label}</strong>
     <button type="button" aria-label="Cerrar menú" style={{border:0,background:'transparent',cursor:'pointer',color:'#64748B',display:'flex'}} onClick={()=>onClose(true)}><X size={15}/></button>
    </div>
    <div style={{display:'grid',gap:5}}>
      <button type="button" style={{...menuItem,background:sortDirection==='asc'?'#E7F2FF':menuItem.background}} onClick={()=>{onSort('asc');onClose(true);}}><ArrowUp size={16}/> Ordenar {asc}</button>
      <button type="button" style={{...menuItem,background:sortDirection==='desc'?'#E7F2FF':menuItem.background}} onClick={()=>{onSort('desc');onClose(true);}}><ArrowDown size={16}/> Ordenar {desc}</button>
      {sortDirection&&<button type="button" style={{...menuItem,background:'#fff',padding:'5px 10px',fontSize:12}} onClick={()=>{onClearSort();onClose(true);}}>Restaurar orden original</button>}
    </div>
    <div style={{borderTop:'1px solid #E2E8F0',margin:'11px 0 8px'}}/>
    <div style={{display:'flex',alignItems:'center',gap:6,border:'1px solid #CBD5E1',borderRadius:6,padding:'7px 8px'}}>
      <Search size={15} color="#64748B"/><input ref={searchInput} aria-label={'Buscar valores en '+label} placeholder="Buscar valores…" value={query} onChange={e=>setQuery(e.target.value)}
       style={{width:'100%',minWidth:0,border:0,outline:0,fontSize:12,color:'#1E293B',background:'transparent'}}/>
    </div>
    <div style={{border:'1px solid #E2E8F0',borderRadius:6,marginTop:9}}>
      <label style={{display:'flex',gap:8,padding:'9px 8px',alignItems:'center',fontWeight:600,background:'#F1F5F9',cursor:'pointer'}}>
       <input ref={allBox} type="checkbox" checked={allChecked} disabled={!matches.length} onChange={e=>setDraft(prev=>toggleCloseHeaderValues(prev,matchValues,e.target.checked))}/>
       {query.trim()?'Seleccionar resultados':'Seleccionar todos'}
      </label>
      <div style={{maxHeight:'min(180px, 33vh)',overflowY:'auto',padding:'3px 0'}}>
       {matches.length?matches.map(([value,text])=><label key={value} style={{display:'flex',gap:8,alignItems:'flex-start',padding:'6px 8px',cursor:'pointer',overflowWrap:'anywhere'}}>
         <input type="checkbox" checked={chosen.has(value)} onChange={e=>setDraft(prev=>toggleCloseHeaderValues(prev,[value],e.target.checked))}/>
         <span style={{minWidth:0}}>{text}</span>
       </label>):<div style={{padding:10,color:'#64748B',fontSize:12}}>No hay valores que coincidan.</div>}
      </div>
    </div>
    {query.trim()&&matches.length>0&&<button type="button" style={{...control,marginTop:7,width:'100%'}} onClick={()=>setDraft(matchValues)}>Seleccionar solo coincidencias</button>}
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:11,gap:6,flexWrap:'wrap'}}>
      <span style={{fontSize:11,color:'#64748B'}}>{draft.length} de {available.length} seleccionados</span>
      <button type="button" style={{border:0,background:'transparent',color:'#175A96',padding:'3px 0',fontSize:11,cursor:'pointer'}} onClick={()=>{onApply(null);onClose(true);}}>Quitar filtro</button>
    </div>
    <div style={{display:'flex',justifyContent:'flex-end',gap:7,marginTop:9}}>
      <button type="button" style={control} onClick={()=>onClose(true)}>Cancelar</button>
      <button type="button" style={{...control,background:'#17365D',color:'#fff',borderColor:'#17365D',fontWeight:600}} onClick={apply}>Aplicar</button>
    </div>
   </div>,document.body);
}
export default function TBSCloseHeaderFilter({label,column,options,selected,sortDirection,open,onToggle,onClose,onApply,onSort,onClearSort,disabled=false}){
 const anchor=useRef(null);
 const filtered=selected!==null;
 const active=filtered||!!sortDirection;
 function close(restoreFocus){onClose();if(restoreFocus)anchor.current?.focus({preventScroll:true});}
 return <>
  <button ref={anchor} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={'Ordenar y filtrar '+label+(filtered?' (filtro activo)':'')}
   title={'Ordenar y filtrar '+label} disabled={disabled} onClick={onToggle}
   style={{display:'inline-flex',alignItems:'center',justifyContent:'center',gap:2,flexShrink:0,border:'1px solid '+(active?'#2D6DA4':'#C4D2E1'),borderRadius:5,background:active?'#DFEAF8':'#fff',color:'#17365D',minWidth:25,height:25,padding:'2px 4px',cursor:disabled?'default':'pointer'}}>
    {sortDirection==='asc'?<ArrowUp size={13}/>:sortDirection==='desc'?<ArrowDown size={13}/>:filtered?<Filter size={13}/>:null}<ChevronDown size={13}/>
  </button>
  {open&&!disabled&&<FilterPopover anchor={anchor} label={label} column={column} options={options} selected={selected} sortDirection={sortDirection}
   onApply={onApply} onSort={onSort} onClearSort={onClearSort} onClose={close}/>}
 </>;
}
