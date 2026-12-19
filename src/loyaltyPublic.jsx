// Public TBLP page: member registration, member card, receipt claim and cashier mode.
// Uses only the anon-safe RPC functions; no table is readable from here.
import React,{useEffect,useRef,useState,useCallback} from 'react';
import ReactDOM from 'react-dom/client';
import QRCode from 'qrcode';
import {supabase} from './supabaseClient.js';
import {
 loyaltyErrorMessage,memberUrl,ticketUrl,tokenFromScan,isValidPhone,money,
} from './tbsLoyalty.js';

const NAVY='#17365D',GOLD='#E0A82E',LINE='#D9E1E8',MUTED='#5B6B7A';
const css=`
*{box-sizing:border-box}body{background:#F3F6F9;color:#10222F;font:16px/1.45 "Avenir Next","Segoe UI",system-ui,sans-serif}
.page{max-width:460px;margin:0 auto;padding:18px 16px calc(28px + env(safe-area-inset-bottom,0px))}
h1{font:600 24px Georgia,serif;margin:6px 0 2px}h2{font:600 18px Georgia,serif;margin:22px 0 8px}
.mut{color:${MUTED};font-size:14px}
.box{background:#fff;border:1px solid ${LINE};border-radius:12px;padding:16px;margin:12px 0}
input,select{width:100%;padding:13px 12px;border:1px solid #BFCBD6;border-radius:9px;font:inherit;margin:6px 0 10px;background:#fff;color:inherit}
label{font-size:14px;color:${MUTED}}
button{width:100%;padding:14px;border:0;border-radius:10px;background:${NAVY};color:#fff;font-family:inherit;font-weight:600;font-size:16px;cursor:pointer;margin-top:4px}
button.alt{background:${GOLD};color:#241a05}button.ghost{background:#fff;color:${NAVY};border:1px solid ${NAVY}}
button:disabled{opacity:.45;cursor:not-allowed}
button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid ${GOLD};outline-offset:2px}
.msg{padding:12px 14px;border-radius:10px;margin:12px 0;font-size:15px}.ok{background:#E0F2EC;color:#0C5A49}.err{background:#FBE7E2;color:#8A2D18}
.card{background:linear-gradient(135deg,#0E2A3B,#1A4C6B);color:#fff;border-radius:18px;padding:20px;display:grid;grid-template-columns:1fr auto;gap:14px;align-items:center}
.bal{font:600 52px Georgia,serif;line-height:1;font-variant-numeric:tabular-nums}
.bar{height:7px;background:#ffffff30;border-radius:4px;margin-top:10px}.bar i{display:block;height:7px;background:${GOLD};border-radius:4px}
.qr{background:#fff;border-radius:10px;padding:6px;width:112px;height:112px}.qr svg{width:100%;height:100%;display:block}
.row{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid ${LINE}}.row:last-child{border:0}
.pill{font-size:12px;border-radius:99px;padding:2px 9px;background:#E8EEF3;color:${NAVY}}
.big{text-align:center}.big .qr{width:220px;height:220px;margin:8px auto;border:1px solid ${LINE}}
.check{display:flex;gap:10px;align-items:flex-start;margin:6px 0 12px}.check input{width:22px;height:22px;margin:2px 0}
#receipt{display:none}
.disp{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;background:${NAVY};color:#fff}
.disp .qr{width:min(70vw,60vh);height:min(70vw,60vh);padding:14px;border-radius:18px}.disp h1{color:#fff;font-size:34px;margin:0 0 8px}.disp .pts{font:700 64px Georgia,serif;color:${GOLD};margin:10px 0}.disp p{font-size:22px;margin:6px 0}
@media print{body *{visibility:hidden}#receipt,#receipt *{visibility:visible}#receipt{display:block;position:absolute;left:0;top:0;width:72mm;padding:4mm;text-align:center;color:#000;font:14px/1.35 system-ui,sans-serif}#receipt .qr{width:52mm;height:52mm;margin:3mm auto;padding:0;border:0}@page{size:80mm auto;margin:0}}
@media (prefers-reduced-motion:no-preference){button{transition:opacity .15s}}
`;

function Qr({text,className='qr'}){
 const [svg,setSvg]=useState('');
 useEffect(()=>{let live=true;QRCode.toString(text,{type:'svg',margin:0,errorCorrectionLevel:'M'}).then(s=>live&&setSvg(s)).catch(()=>live&&setSvg(''));return()=>{live=false};},[text]);
 return <div className={className} role="img" aria-label="Código QR" dangerouslySetInnerHTML={{__html:svg}}/>;
}
const Msg=({m})=>m?<div className={'msg '+(m.ok?'ok':'err')} role="status">{m.text}</div>:null;
const store={
 get:k=>{try{return localStorage.getItem(k)||''}catch{return ''}},
 set:(k,v)=>{try{localStorage.setItem(k,v)}catch{/* private mode */}},
 del:k=>{try{localStorage.removeItem(k)}catch{/* private mode */}},
};
const params=new URLSearchParams(location.search);
const go=search=>location.assign(location.pathname+search);

function Register({slug,pendingCode,onDone}){
 const [program,setProgram]=useState(null),[name,setName]=useState(''),[phone,setPhone]=useState(''),[consent,setConsent]=useState(false);
 const [msg,setMsg]=useState(null),[busy,setBusy]=useState(false);
 useEffect(()=>{supabase.rpc('loyalty_public_program',{p_slug:slug}).then(({data,error})=>error?setMsg({text:loyaltyErrorMessage(error)}):setProgram(data));},[slug]);
 async function submit(e){
  e.preventDefault();setMsg(null);
  if(name.trim().length<2)return setMsg({text:'Escribe tu nombre.'});
  if(!isValidPhone(phone))return setMsg({text:'Escribe un teléfono válido, solo números.'});
  if(!consent)return setMsg({text:'Debes aceptar los términos para unirte.'});
  setBusy(true);
  const {data,error}=await supabase.rpc('loyalty_register',{p_slug:slug,p_name:name.trim(),p_phone:phone,p_consent:true});
  setBusy(false);
  if(error)return setMsg({text:loyaltyErrorMessage(error)});
  store.set('tblp_token',data.token);onDone(data.token);
 }
 if(!program)return <div className="page"><Msg m={msg}/><p className="mut">Cargando…</p></div>;
 return <div className="page"><h1>{program.name}</h1>
  <p className="mut">Gana puntos y canjéalos por premios. Tu tarjeta queda guardada en este teléfono.</p>
  {program.welcome_bonus>0&&<div className="msg ok">Te regalamos {program.welcome_bonus} puntos al unirte.</div>}
  <form className="box" onSubmit={submit} noValidate>
   <label htmlFor="n">Nombre</label><input id="n" value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/>
   <label htmlFor="p">Teléfono</label><input id="p" value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" autoComplete="tel"/>
   <div className="check"><input id="c" type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>
    <label htmlFor="c">Acepto que {program.name} guarde mi nombre y teléfono para administrar mis puntos y enviarme avisos del programa.</label></div>
   <button type="submit" disabled={busy}>{busy?'Registrando…':'Unirme al programa'}</button>
   <Msg m={msg}/>
  </form>
  {program.rewards.length>0&&<><h2>Premios</h2><div className="box">{program.rewards.map(r=><div className="row" key={r.name}><span>{r.name}</span><b>{r.points_cost} puntos</b></div>)}</div></>}
  {pendingCode&&<p className="mut">Después de registrarte reclamaremos los puntos de tu recibo.</p>}
 </div>;
}

function CardView({token,pendingCode,onForget}){
 const [card,setCard]=useState(null),[msg,setMsg]=useState(null);
 const load=useCallback(async()=>{
  const {data,error}=await supabase.rpc('loyalty_member_card',{p_token:token});
  if(error){setMsg({text:loyaltyErrorMessage(error)});return null;}
  setCard(data);return data;
 },[token]);
 useEffect(()=>{(async()=>{
  if(pendingCode){
   const {data,error}=await supabase.rpc('loyalty_claim_ticket',{p_token:token,p_code:pendingCode});
   if(error)setMsg({text:loyaltyErrorMessage(error)});
   else{setCard(data);setMsg({ok:true,text:'Listo. Ganaste '+data.earned+' puntos.'});history.replaceState(null,'',location.pathname);return;}
  }
  await load();
 })();},[token,pendingCode,load]);
 const [code,setCode]=useState('');
 async function claim(e){
  e.preventDefault();setMsg(null);
  const {data,error}=await supabase.rpc('loyalty_claim_ticket',{p_token:token,p_code:code});
  if(error)return setMsg({text:loyaltyErrorMessage(error)});
  setCard(data);setCode('');setMsg({ok:true,text:'Listo. Ganaste '+data.earned+' puntos.'});
 }
 if(!card)return <div className="page"><Msg m={msg}/>{msg&&<button className="ghost" onClick={onForget}>Registrarme de nuevo</button>}</div>;
 const life=card.lifetime,next=card.next_tier;
 const progress=next?Math.min(100,life/next.min*100):100;
 return <div className="page"><h1>{card.program.name}</h1><p className="mut">{card.member.name}</p>
  <div className="card"><div><div style={{opacity:.8}}>Tus puntos</div><div className="bal">{card.balance}</div>
   <div style={{marginTop:6}}>Nivel {card.tier}</div><div className="bar"><i style={{width:progress+'%'}}/></div>
   <div style={{fontSize:13,opacity:.85,marginTop:5}}>{next?'Faltan '+(next.min-life)+' puntos para '+next.name:'Nivel máximo'}</div></div>
   <Qr text={memberUrl(location.origin,token)}/></div>
  <p className="mut">Muestra este código en caja para canjear un premio.</p>
  <Msg m={msg}/>
  <h2>Premios</h2><div className="box">{card.rewards.length?card.rewards.map(r=><div className="row" key={r.id}><span>{r.name}</span><span className="pill" style={r.affordable?{background:'#E0F2EC',color:'#0C5A49'}:{}}>{r.affordable?'Disponible':r.points_cost+' puntos'}</span></div>):<span className="mut">Pronto habrá premios disponibles.</span>}</div>
  <h2>Reclamar un recibo</h2>
  <form className="box" onSubmit={claim}><label htmlFor="rc">Código del recibo</label><input id="rc" value={code} onChange={e=>setCode(e.target.value)} autoCapitalize="characters"/><button className="alt" disabled={!code.trim()}>Reclamar puntos</button></form>
  <h2>Movimientos</h2><div className="box">{card.history.length?card.history.map((h,i)=><div className="row" key={i}><span>{({earn:'Compra o visita',welcome:'Bono de bienvenida',redeem:'Canje',expire:'Vencimiento',adjust:'Ajuste'})[h.kind]}</span><b style={{color:h.points>0?'#0C5A49':'#8A2D18'}}>{h.points>0?'+':''}{h.points}</b></div>):<span className="mut">Aún no hay movimientos.</span>}</div>
 </div>;
}

function Ticket({code}){
 const token=store.get('tblp_token');
 const [info,setInfo]=useState(null),[msg,setMsg]=useState(null);
 useEffect(()=>{supabase.rpc('loyalty_public_ticket',{p_code:code}).then(({data,error})=>error?setMsg({text:loyaltyErrorMessage(error)}):setInfo(data));},[code]);
 if(msg)return <div className="page"><Msg m={msg}/></div>;
 if(!info)return <div className="page"><p className="mut">Cargando…</p></div>;
 if(info.claimed)return <div className="page"><h1>{info.program_name}</h1><Msg m={{text:'Ese recibo ya fue reclamado.'}}/></div>;
 if(token)return <CardView token={token} pendingCode={code} onForget={()=>{store.del('tblp_token');location.reload();}}/>;
 return <div className="page"><h1>{info.program_name}</h1><div className="msg ok">Este recibo vale {info.points} puntos. Regístrate para reclamarlos.</div>
  <button onClick={()=>go('?p='+encodeURIComponent(info.slug)+'&t='+encodeURIComponent(code))}>Registrarme y reclamar</button></div>;
}

function useScanner(onText){
 const video=useRef(null),stream=useRef(null),timer=useRef(null);
 const [active,setActive]=useState(false),supported=typeof window!=='undefined'&&'BarcodeDetector' in window;
 const stop=useCallback(()=>{clearInterval(timer.current);stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setActive(false);},[]);
 const start=useCallback(async()=>{
  try{
   const detector=new window.BarcodeDetector({formats:['qr_code']});
   stream.current=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
   setActive(true);
   requestAnimationFrame(()=>{if(video.current){video.current.srcObject=stream.current;video.current.play();}});
   timer.current=setInterval(async()=>{
    if(!video.current)return;
    try{const found=await detector.detect(video.current);if(found[0]){stop();onText(found[0].rawValue);}}catch{/* frame not ready */}
   },350);
  }catch{stop();}
 },[onText,stop]);
 useEffect(()=>stop,[stop]);
 return {video,active,supported,start,stop};
}

function Cashier({deviceKey}){
 const [amount,setAmount]=useState(''),[ticket,setTicket]=useState(null),[msg,setMsg]=useState(null),[member,setMember]=useState(null);
 const [token,setToken]=useState(''),[manual,setManual]=useState('');
 async function createTicket(e){
  e.preventDefault();setMsg(null);setTicket(null);
  const {data,error}=await supabase.rpc('loyalty_cashier_create_ticket',{p_device_key:deviceKey,p_amount:amount===''?null:Number(amount)});
  if(error)return setMsg({text:loyaltyErrorMessage(error)});
  setTicket(data);setAmount('');
 }
 const lookup=useCallback(async text=>{
  const t=tokenFromScan(text);
  if(!t){setMsg({text:'No reconocemos ese código. Pide al cliente que abra su tarjeta.'});return;}
  const {data,error}=await supabase.rpc('loyalty_cashier_lookup',{p_device_key:deviceKey,p_member_token:t});
  if(error){setMember(null);setMsg({text:loyaltyErrorMessage(error)});return;}
  setToken(t);setMember(data);setMsg(null);
 },[deviceKey]);
 const scanner=useScanner(lookup);
 async function redeem(r){
  const {data,error}=await supabase.rpc('loyalty_cashier_redeem',{p_device_key:deviceKey,p_member_token:token,p_reward:r.id});
  if(error)return setMsg({text:loyaltyErrorMessage(error)});
  setMember(data);setMsg({ok:true,text:'Canje aprobado: '+data.redeemed+'. Nuevo saldo: '+data.balance+' puntos.'});
 }
 return <div className="page"><h1>Caja</h1><p className="mut">Dos pasos: imprime o muestra el QR del recibo, y escanea la tarjeta para canjear.</p>
  <h2>1. Registrar venta</h2>
  <p className="mut"><a href="?c=1&v=1" target="_blank" rel="noopener">Abrir pantalla para el cliente</a> (segunda pantalla o tablet)</p>
  <form className="box" onSubmit={createTicket}><label htmlFor="am">Monto de la venta (en $)</label>
   <input id="am" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Opcional en gimnasios y clínicas"/>
   <button className="alt">Generar QR del recibo</button></form>
  {ticket&&<div className="box big"><b>{money(ticket.amount)} · {ticket.points} puntos</b>
   <Qr text={ticketUrl(location.origin,ticket.code)} className="qr"/><div className="mut">Código {ticket.code}</div>
   <button className="ghost" onClick={()=>window.print()}>Imprimir QR</button></div>}
  {ticket&&<div id="receipt"><b>{ticket.program}</b><div>{money(ticket.amount)} · {ticket.points} puntos</div>
   <Qr text={ticketUrl(location.origin,ticket.code)} className="qr"/><div>Escanea y suma tus puntos</div><div style={{fontSize:11}}>Código {ticket.code}</div></div>}
  <h2>2. Canjear premio</h2>
  <div className="box">
   {scanner.supported&&!scanner.active&&<button onClick={scanner.start}>Escanear tarjeta del cliente</button>}
   {scanner.active&&<><video ref={scanner.video} playsInline muted style={{width:'100%',borderRadius:10,background:'#000'}}/><button className="ghost" onClick={scanner.stop}>Cerrar cámara</button></>}
   <label htmlFor="mc">{scanner.supported?'O pega el enlace de la tarjeta':'Pega el enlace de la tarjeta del cliente'}</label>
   <input id="mc" value={manual} onChange={e=>setManual(e.target.value)}/>
   <button className="ghost" disabled={!manual.trim()} onClick={()=>lookup(manual)}>Buscar tarjeta</button>
  </div>
  <Msg m={msg}/>
  {member&&<div className="box"><b>{member.member.name}</b><div className="mut">Nivel {member.tier} · {member.balance} puntos</div>
   {member.rewards.map(r=><div className="row" key={r.id}><span>{r.name}<br/><span className="mut">{r.points_cost} puntos</span></span>
    <button style={{width:'auto',padding:'10px 14px',margin:0}} disabled={!r.affordable} onClick={()=>redeem(r)}>Canjear</button></div>)}</div>}
 </div>;
}

function Display({deviceKey}){
 const [st,setSt]=useState(null),[err,setErr]=useState(null);
 useEffect(()=>{
  let live=true;
  const poll=async()=>{const {data,error}=await supabase.rpc('loyalty_cashier_latest_ticket',{p_device_key:deviceKey});
   if(!live)return;if(error)setErr(loyaltyErrorMessage(error));else{setErr(null);setSt(data);}};
  poll();const id=setInterval(poll,2000);return()=>{live=false;clearInterval(id)};
 },[deviceKey]);
 const t=st&&st.ticket;
 if(err)return <div className="disp"><p>{err}</p></div>;
 if(!t)return <div className="disp"><h1>{st?st.program:'Programa de lealtad'}</h1><p>Pregunta por tu QR y suma puntos en cada compra</p></div>;
 if(t.claimed)return <div className="disp"><h1>¡Listo!</h1><div className="pts">+{t.points} puntos</div><p>Ya están en tu tarjeta</p></div>;
 return <div className="disp"><h1>Escanea y suma tus puntos</h1><div className="pts">+{t.points}</div>
  <Qr text={ticketUrl(location.origin,t.code)} className="qr"/><p>{money(t.amount)}</p></div>;
}

function App(){
 const [token,setToken]=useState(store.get('tblp_token'));
 const m=params.get('m'),d=params.get('d'),p=params.get('p'),t=params.get('t'),v=params.get('v');
 useEffect(()=>{
  if(m){store.set('tblp_token',m);history.replaceState(null,'',location.pathname);setToken(m);}
  if(d){store.set('tblp_device',d);history.replaceState(null,'',location.pathname+'?c=1'+(v?'&v=1':''));}
 },[m,d,v]);
 const deviceKey=d||store.get('tblp_device');
 if(d||params.get('c'))return deviceKey?(v?<Display deviceKey={deviceKey}/>:<Cashier deviceKey={deviceKey}/>):<div className="page"><Msg m={{text:'Esta caja aún no está configurada. Pide el enlace de caja a TBS.'}}/></div>;
 if(t&&!p)return <Ticket code={t}/>;
 if(p&&!token)return <Register slug={p} pendingCode={t} onDone={tk=>{setToken(tk);}}/>;
 if(token)return <CardView token={token} pendingCode={t} onForget={()=>{store.del('tblp_token');location.search='';}}/>;
 return <div className="page"><h1>Programa de lealtad</h1><p className="mut">Escanea el código QR del establecimiento para unirte.</p></div>;
}
const style=document.createElement('style');style.textContent=css;document.head.appendChild(style);
ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
