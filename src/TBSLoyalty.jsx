// Staff screen for Twelve Business Loyalty Program (TBLP).
// Journal entries are never written to the database from here: the entry is handed to the
// Engine through onPostJournalEntry so it goes through the app's normal journal persistence.
import React,{useState,useEffect,useCallback,useMemo} from 'react';
import QRCode from 'qrcode';
import {supabase} from './supabaseClient.js';
import {
 INDUSTRIES,EARN_MODES,DEFAULT_TIERS,summaryCards,liabilityDelta,proposeLoyaltyJournalEntry,
 loyaltyErrorMessage,registerUrl,cashierUrl,maskPhone,money,pointsForPurchase,
} from './tbsLoyalty.js';

const panel={background:'#fff',border:'1px solid #DDE5EC',borderRadius:9,padding:20,marginBottom:16};
const input={padding:'9px 10px',border:'1px solid #CED6E0',borderRadius:6,boxSizing:'border-box',width:'100%',fontSize:13};
const btn={padding:'10px 15px',background:'#17365D',border:'none',borderRadius:6,color:'white',cursor:'pointer'};
const MEMBER_EDITOR_EMAIL='asemprit@twelvestrategies.com';
const btn2={...btn,background:'#fff',color:'#17365D',border:'1px solid #17365D'};
const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12};
const lbl={fontSize:12,color:'#5B6B7A',display:'block',marginBottom:4};
const previousMonth=()=>{const d=new Date();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-1);return d.toISOString().slice(0,7);};
const num=v=>v===''||v===null||v===undefined?'':Number(v);

function QrImage({text,size=150}){
 const [uri,setUri]=useState('');
 useEffect(()=>{let live=true;QRCode.toDataURL(text,{margin:1,width:size*2}).then(u=>live&&setUri(u));return()=>{live=false};},[text,size]);
 return uri?<img src={uri} alt="Código QR" width={size} height={size}/>:null;
}

export default function TBSLoyalty({clientId,businessName='',accounts=[],onPostJournalEntry,newId,isStaff=true}) {
 const [program,setProgram]=useState(null),[form,setForm]=useState(null),[rewards,setRewards]=useState([]);
 const [members,setMembers]=useState([]),[loading,setLoading]=useState(true),[msg,setMsg]=useState(null);
 const [reward,setReward]=useState({name:'',points_cost:'',cash_cost:''}),[deviceLabel,setDeviceLabel]=useState('Caja principal'),[deviceLink,setDeviceLink]=useState('');
 const [period,setPeriod]=useState(previousMonth()),[totalSales,setTotalSales]=useState(''),[summary,setSummary]=useState(null);
 const [editing,setEditing]=useState(null),[ownerEmail,setOwnerEmail]=useState('');
 const [closeRow,setCloseRow]=useState(null),[lastPosted,setLastPosted]=useState(0),[busy,setBusy]=useState(false);
 const periodDate=period+'-01';
 const origin=typeof location!=='undefined'?location.origin:'';

 const load=useCallback(async()=>{
  setLoading(true);
  const {data:prog,error}=await supabase.from('loyalty_programs').select('*').eq('client_id',clientId).maybeSingle();
  if(error){setMsg({text:error.message});setLoading(false);return;}
  setProgram(prog);
  setForm(prog?{...prog}:{name:(businessName||'')+' Rewards',industry:'retail',earn_mode:'per_amount',earn_rate:1,welcome_bonus:25,value_per_point:0.05,daily_cap_points:500,liability_gl:'',expense_gl:'',tiers:DEFAULT_TIERS});
  if(prog){
   const [r,m]=await Promise.all([
    supabase.from('loyalty_rewards').select('*').eq('program_id',prog.id).order('points_cost'),
    supabase.from('loyalty_member_balances').select('*').eq('program_id',prog.id).order('joined_at',{ascending:false}).limit(200),
   ]);
   setRewards(r.data||[]);setMembers(m.data||[]);
  }else{setRewards([]);setMembers([]);}
  setLoading(false);
 },[clientId,businessName]);
 useEffect(()=>{setSummary(null);setDeviceLink('');setMsg(null);if(clientId)load();},[clientId,load]);

 const loadClose=useCallback(async()=>{
  if(!program||!isStaff)return;
  const [cur,prev]=await Promise.all([
   supabase.from('loyalty_period_closes').select('*').eq('client_id',clientId).eq('period_month',periodDate).maybeSingle(),
   supabase.from('loyalty_period_closes').select('liability_amount,period_month').eq('client_id',clientId).not('je_id','is',null).lt('period_month',periodDate).order('period_month',{ascending:false}).limit(1),
  ]);
  setCloseRow(cur.data||null);setLastPosted(Number(prev.data?.[0]?.liability_amount)||0);
 },[program,clientId,periodDate,isStaff]);
 useEffect(()=>{loadClose();},[loadClose]);

 const liabilityAccts=useMemo(()=>accounts.filter(a=>a.type==='Liability'),[accounts]);
 const expenseAccts=useMemo(()=>accounts.filter(a=>a.type==='Expense'),[accounts]);
 const set=(k,v)=>setForm(f=>({...f,[k]:v}));
 const say=(text,ok=false)=>setMsg({text,ok});

 async function saveProgram(e){
  e.preventDefault();if(!isStaff)return;setBusy(true);
  const row={name:form.name,industry:form.industry,earn_mode:form.earn_mode,earn_rate:Number(form.earn_rate),welcome_bonus:Number(form.welcome_bonus),
   value_per_point:Number(form.value_per_point),daily_cap_points:Number(form.daily_cap_points),liability_gl:form.liability_gl||null,expense_gl:form.expense_gl||null,tiers:form.tiers};
  const {error}=program?await supabase.from('loyalty_programs').update(row).eq('id',program.id)
   :await supabase.from('loyalty_programs').insert({...row,client_id:clientId});
  setBusy(false);
  if(error)return say(error.message);
  say('Programa guardado.',true);load();
 }
 async function addReward(e){
  e.preventDefault();
  const {error}=await supabase.from('loyalty_rewards').insert({client_id:clientId,program_id:program.id,name:reward.name,points_cost:Number(reward.points_cost),cash_cost:Number(reward.cash_cost||0)});
  if(error)return say(error.message);
  setReward({name:'',points_cost:'',cash_cost:''});load();
 }
 useEffect(()=>{supabase.auth.getUser().then(({data})=>setOwnerEmail(String(data?.user?.email||'').toLowerCase()));},[]);
 const canEditMembers=isStaff&&ownerEmail===MEMBER_EDITOR_EMAIL;
 async function saveMember(){
  const {error}=await supabase.rpc('loyalty_staff_update_member',{p_member:editing.member_id,p_name:editing.name,p_phone:editing.phone});
  if(error)return say(error.message?.startsWith('TBLP')?loyaltyErrorMessage(error):error.message);
  setEditing(null);say('Miembro actualizado.');load();
 }
 async function toggleReward(r){await supabase.from('loyalty_rewards').update({active:!r.active}).eq('id',r.id);load();}
 async function createDevice(){
  const {data,error}=await supabase.rpc('loyalty_staff_create_device',{p_program:program.id,p_label:deviceLabel});
  if(error)return say(error.message);
  setDeviceLink(cashierUrl(origin,data));
 }
 async function calculate(){
  setBusy(true);setMsg(null);
  const {data,error}=await supabase.rpc('loyalty_monthly_summary',{p_client:clientId,p_period:periodDate,p_total_sales:totalSales===''?null:Number(totalSales)});
  setBusy(false);
  if(error)return say(error.message?.startsWith('TBLP')?loyaltyErrorMessage(error):error.message);
  setSummary(data);
 }
 async function publishKpis(){
  if(!isStaff)return;
  setBusy(true);
  const {error}=await supabase.rpc('loyalty_publish_kpis',{p_client:clientId,p_period:periodDate,p_total_sales:totalSales===''?null:Number(totalSales)});
  setBusy(false);
  if(error)return say(error.message);
  say('KPIs publicados en Operational KPIs para '+period+'.',true);loadClose();
 }
 const delta=summary?liabilityDelta(summary.liability_amount,lastPosted):0;
 const entry=summary&&program?proposeLoyaltyJournalEntry({id:newId?newId():String(Date.now()),period,delta,liabilityGl:program.liability_gl,expenseGl:program.expense_gl,programName:program.name}):null;
 async function postEntry(){
  if(!isStaff||!entry||!onPostJournalEntry)return;
  if(!window.confirm('Se agregará un asiento de '+money(Math.abs(delta))+' a Journal Entries de '+businessName+'. ¿Continuar?'))return;
  setBusy(true);
  onPostJournalEntry(entry);
  const {error}=await supabase.from('loyalty_period_closes').upsert({client_id:clientId,period_month:periodDate,summary,liability_amount:summary.liability_amount,delta_amount:delta,je_id:entry.id,kpis_published:!!closeRow?.kpis_published},{onConflict:'client_id,period_month'});
  setBusy(false);
  if(error)return say('El asiento se agregó pero no se pudo registrar el cierre: '+error.message);
  say('Asiento agregado a Journal Entries y cierre de lealtad registrado.',true);loadClose();
 }

 if(!clientId)return <div style={panel}>Seleccione un cliente.</div>;
 if(loading)return <div style={panel}>Cargando…</div>;
 const posted=!!closeRow?.je_id;
 return <div>
  <h2 style={{margin:'0 0 4px'}}>Twelve Business Loyalty Program</h2>
  <p style={{color:'#5B6B7A',marginTop:0}}>{businessName}</p>
  {msg&&<div role="status" style={{padding:'10px 12px',borderRadius:6,marginBottom:12,background:msg.ok?'#E0F2EC':'#FBE7E2',color:msg.ok?'#0C5A49':'#8A2D18'}}>{msg.text}</div>}

  {isStaff?<form style={panel} onSubmit={saveProgram}><h3 style={{marginTop:0}}>1. Programa</h3>
   <div style={grid}>
    <div><label style={lbl}>Nombre</label><input style={input} value={form.name} onChange={e=>set('name',e.target.value)} required/></div>
    <div><label style={lbl}>Industria</label><select style={input} value={form.industry} onChange={e=>set('industry',e.target.value)}>{INDUSTRIES.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    <div><label style={lbl}>Cómo se ganan puntos</label><select style={input} value={form.earn_mode} onChange={e=>set('earn_mode',e.target.value)}>{EARN_MODES.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    <div><label style={lbl}>{form.earn_mode==='per_visit'?'Puntos por visita':'Puntos por cada $1'}</label><input style={input} type="number" step="0.01" min="0.01" value={num(form.earn_rate)} onChange={e=>set('earn_rate',e.target.value)}/></div>
    <div><label style={lbl}>Bono de bienvenida (puntos)</label><input style={input} type="number" min="0" value={num(form.welcome_bonus)} onChange={e=>set('welcome_bonus',e.target.value)}/></div>
    <div><label style={lbl}>Valor de 1 punto en $ (para el pasivo)</label><input style={input} type="number" step="0.001" min="0" value={num(form.value_per_point)} onChange={e=>set('value_per_point',e.target.value)}/></div>
    <div><label style={lbl}>Límite de puntos por 24 horas</label><input style={input} type="number" min="1" value={num(form.daily_cap_points)} onChange={e=>set('daily_cap_points',e.target.value)}/></div>
    <div><label style={lbl}>Cuenta de pasivo (puntos pendientes)</label><select style={input} value={form.liability_gl||''} onChange={e=>set('liability_gl',e.target.value)}><option value="">Seleccionar…</option>{liabilityAccts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select></div>
    <div><label style={lbl}>Cuenta de gasto (costo del programa)</label><select style={input} value={form.expense_gl||''} onChange={e=>set('expense_gl',e.target.value)}><option value="">Seleccionar…</option>{expenseAccts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select></div>
   </div>
   {form.earn_mode==='per_amount'&&<p style={{fontSize:12,color:'#5B6B7A'}}>Ejemplo: una compra de $25 da {pointsForPurchase(form,25)} puntos.</p>}
   <button style={btn} disabled={busy}>{program?'Guardar cambios':'Crear programa'}</button>
  </form>:<div style={panel}><h3 style={{marginTop:0}}>Programa de lealtad</h3>{program?<p>{program.name} · {program.earn_mode==='per_visit'?'Puntos por visita':'Puntos por cada $1'}: {program.earn_rate}</p>:<p>TBS debe configurar el programa de lealtad antes de comenzar.</p>}</div>}

  {program&&<>
  <div style={panel}><h3 style={{marginTop:0}}>2. Premios</h3>
   <div className="tbs-table-scroll" tabIndex={0}>
   <table style={{width:'100%',fontSize:13,borderCollapse:'collapse'}}><thead><tr><th align="left">Premio</th><th align="right">Puntos</th><th align="right">Costo para el negocio</th><th/></tr></thead><tbody>
    {rewards.map(r=><tr key={r.id} style={{opacity:r.active?1:.5}}><td>{r.name}</td><td align="right">{r.points_cost}</td><td align="right">{money(r.cash_cost)}</td><td align="right"><button style={btn2} onClick={()=>toggleReward(r)}>{r.active?'Desactivar':'Activar'}</button></td></tr>)}
   </tbody></table></div>
   <form onSubmit={addReward} style={{...grid,marginTop:12,alignItems:'end'}}>
    <div><label style={lbl}>Nuevo premio</label><input style={input} value={reward.name} onChange={e=>setReward({...reward,name:e.target.value})} required/></div>
    <div><label style={lbl}>Puntos</label><input style={input} type="number" min="1" value={reward.points_cost} onChange={e=>setReward({...reward,points_cost:e.target.value})} required/></div>
    <div><label style={lbl}>Costo real en $</label><input style={input} type="number" step="0.01" min="0" value={reward.cash_cost} onChange={e=>setReward({...reward,cash_cost:e.target.value})}/></div>
    <button style={btn}>Agregar premio</button></form></div>

  <div style={panel}><h3 style={{marginTop:0}}>3. Enlaces y cajas</h3>
   <div style={{display:'flex',gap:24,flexWrap:'wrap',alignItems:'flex-start'}}>
    <div><b>QR de registro (para el mostrador)</b><div style={{margin:'8px 0'}}><QrImage text={registerUrl(origin,program.public_slug)}/></div>
     <input style={{...input,width:260}} readOnly value={registerUrl(origin,program.public_slug)} onFocus={e=>e.target.select()}/></div>
    <div style={{flex:1,minWidth:260}}><b>Enlace de caja</b>
     <p style={{fontSize:12,color:'#5B6B7A'}}>Cada caja tiene su propio enlace. Se muestra una sola vez; si se pierde, crea otro.</p>
     <div style={{display:'flex',gap:8}}><input style={input} value={deviceLabel} onChange={e=>setDeviceLabel(e.target.value)}/><button style={btn} onClick={createDevice}>Crear enlace de caja</button></div>
     {deviceLink&&<div style={{marginTop:10}}><input style={input} readOnly value={deviceLink} onFocus={e=>e.target.select()}/><div style={{marginTop:8}}><QrImage text={deviceLink} size={130}/></div></div>}</div>
   </div></div>

  <div style={panel}><h3 style={{marginTop:0}}>4. Miembros ({members.length}{members.length===200?'+':''})</h3>
   <div className="tbs-table-scroll" tabIndex={0}>
   <table style={{width:'100%',fontSize:13,borderCollapse:'collapse'}}><thead><tr><th align="left">Nombre</th><th align="left">Teléfono</th><th align="right">Saldo</th><th align="right">Acumulado</th>{canEditMembers&&<th></th>}</tr></thead><tbody>
    {members.map(m=>editing?.member_id===m.member_id
     ?<tr key={m.member_id}><td><input style={input} aria-label="Nombre" value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></td><td><input style={input} aria-label="Teléfono" inputMode="numeric" value={editing.phone} onChange={e=>setEditing({...editing,phone:e.target.value})}/></td><td align="right">{m.balance}</td><td align="right">{m.lifetime}</td><td align="right"><button style={btn} onClick={saveMember}>Guardar</button> <button style={btn2} onClick={()=>setEditing(null)}>Cancelar</button></td></tr>
     :<tr key={m.member_id}><td>{m.name}</td><td>{maskPhone(m.phone)}</td><td align="right">{m.balance}</td><td align="right">{m.lifetime}</td>{canEditMembers&&<td align="right"><button style={btn2} onClick={()=>setEditing({member_id:m.member_id,name:m.name,phone:m.phone})}>Editar</button></td>}</tr>)}
   </tbody></table></div></div>

  <div style={panel}><h3 style={{marginTop:0}}>5. Cierre mensual</h3>
   <div style={{...grid,alignItems:'end'}}>
    <div><label style={lbl}>Mes</label><input style={input} type="month" value={period} onChange={e=>{setPeriod(e.target.value);setSummary(null);}}/></div>
    <div><label style={lbl}>Ventas totales del mes en el Engine (opcional)</label><input style={input} type="number" step="0.01" min="0" value={totalSales} onChange={e=>setTotalSales(e.target.value)}/></div>
    <button style={btn} onClick={calculate} disabled={busy}>Calcular indicadores</button></div>
   {summary&&<>
    <div style={{...grid,marginTop:16}}>{summaryCards(summary).map(c=><div key={c.key} style={{border:'1px solid #DDE5EC',borderRadius:8,padding:12}}>
      <div style={{fontSize:12,color:'#5B6B7A'}}>{c.label}</div><div style={{fontSize:22,fontWeight:600}}>{c.value}</div><div style={{fontSize:11,color:'#5B6B7A'}}>{c.hint}</div></div>)}</div>
    {isStaff&&<><div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:16}}>
     <button style={btn} onClick={publishKpis} disabled={busy}>Publicar en Operational KPIs</button></div>
    <h4>Asiento contable propuesto</h4>
    {posted?<p>Este mes ya tiene un asiento registrado.</p>
     :!program.liability_gl||!program.expense_gl?<p>Selecciona las cuentas de pasivo y gasto en el paso 1 para proponer el asiento.</p>
     :!entry?<p>No hay cambio en el pasivo desde el último asiento ({money(lastPosted)}).</p>
     :<><table style={{fontSize:13,borderCollapse:'collapse'}}><tbody>{entry.lines.map((l,i)=><tr key={i}><td style={{padding:'3px 12px 3px 0'}}>{l.gl}</td><td style={{paddingRight:12}}>{l.desc}</td><td align="right" style={{paddingRight:12}}>{l.debit&&money(l.debit)}</td><td align="right">{l.credit&&money(l.credit)}</td></tr>)}</tbody></table>
       <p style={{fontSize:12,color:'#5B6B7A'}}>Pasivo actual {money(summary.liability_amount)} − último registrado {money(lastPosted)} = cambio {money(delta)}. Fecha {entry.date}.</p>
       <button style={btn} onClick={postEntry} disabled={busy||!onPostJournalEntry}>Agregar a Journal Entries</button></>}</>}
   </>}
  </div></>}
 </div>;
}
