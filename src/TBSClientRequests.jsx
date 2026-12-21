import React,{useEffect,useState} from 'react';
import {supabase} from './supabaseClient';
import {formatRequestTimestamp,fetchRequestEmailHistory} from './tbsRequestEmailHistory.js';

const panel={background:'#fff',border:'1px solid #dde3eb',borderRadius:9,padding:18,marginBottom:15};
const btn={background:'#17365D',color:'#fff',border:0,borderRadius:6,padding:'9px 13px',cursor:'pointer'};
const input={padding:9,border:'1px solid #cbd5e1',borderRadius:6,maxWidth:'100%',boxSizing:'border-box'};
const unwrap=r=>{if(r.error)throw r.error;return r.data};
const closed=s=>['COMPLETED','CANCELLED'].includes(s);
export default function TBSClientRequests({clientId,isStaff=false,requestId=null,detailOnly=false,onRequestChanged}){
 const [recipient,setRecipient]=useState({loading:true});
 const [requests,setRequests]=useState([]),[selected,setSelected]=useState(null),[messages,setMessages]=useState([]);
 const [title,setTitle]=useState(''),[details,setDetails]=useState(''),[dueDate,setDueDate]=useState(''),[reply,setReply]=useState('');
 const [files,setFiles]=useState([]),[fileToUpload,setFileToUpload]=useState(null);
 const [emailHistory,setEmailHistory]=useState({}),[historyLoading,setHistoryLoading]=useState(true),[historyError,setHistoryError]=useState('');
 const [statusFilter,setStatusFilter]=useState('ALL'),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(){
  if(!clientId)return;
  setLoading(true);
  // The CFO follow-up opens the exact authorized request, even beyond the 200 most recent.
  const query=supabase.from('tbs_client_requests').select('*').eq('client_id',clientId);
  const q=detailOnly&&requestId
   ?await query.eq('id',requestId).limit(1)
   :await query.order('created_at',{ascending:false}).limit(200);
  if(q.error){setError(q.error.message);if(detailOnly)setSelected(null);}
  else{
   const rows=q.data||[];setRequests(rows);
   setSelected(prev=>detailOnly&&requestId?rows.find(x=>x.id===requestId)||null:prev?rows.find(x=>x.id===prev.id)||null:null);
   if(detailOnly&&!rows.length)setError('Request not found or no longer accessible.');
  }
  setLoading(false);
 }
 useEffect(()=>{setSelected(null);setMessages([]);setError('');load()},[clientId,requestId,detailOnly]);
 useEffect(()=>{
  let active=true;setHistoryLoading(true);setHistoryError('');setEmailHistory({});
  fetchRequestEmailHistory(supabase,requests.map(r=>r.id)).then(history=>{if(active)setEmailHistory(history);})
   .catch(e=>{if(active)setHistoryError(e?.message||String(e));}).finally(()=>{if(active)setHistoryLoading(false);});
  return()=>{active=false;};
 },[requests,clientId]);
 async function requestEmailApi(body){
  const {data:auth,error:authError}=await supabase.auth.getSession();
  if(authError||!auth?.session?.access_token)throw Error('Staff session expired. Please sign in again.');
  const response=await fetch('/api/send-client-request',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.session.access_token},body:JSON.stringify(body)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.success)throw Error(result.error||'Email provider unavailable');
  return result;
 }
 useEffect(()=>{
  if(!isStaff||!clientId||detailOnly)return;
  let active=true;
  setRecipient({loading:true});
  requestEmailApi({action:'preview',clientId}).then(result=>{if(active)setRecipient(result)})
   .catch(e=>{if(active)setRecipient({message:e.message||String(e)})});
  return ()=>{active=false};
 },[isStaff,clientId,detailOnly]);
 useEffect(()=>{if(!selected){setFiles([]);return}let active=true;supabase.from('tbs_request_files').select('*').eq('request_id',selected.id).order('created_at',{ascending:false}).then(({data,error})=>{if(active){if(error)setError(error.message);else setFiles(data||[])}});return()=>{active=false}},[selected?.id]);
 useEffect(()=>{if(!selected){setMessages([]);return}let active=true;supabase.from('tbs_request_messages').select('*').eq('request_id',selected.id).order('created_at',{ascending:true}).then(({data,error})=>{if(active){if(error)setError(error.message);else setMessages(data||[])}});return()=>{active=false}},[selected?.id]);
 async function run(fn){
  setBusy(true);setError('');setNotice('');
  try{const outcome=await fn();await load();onRequestChanged?.();setNotice(typeof outcome==='string'?outcome:'Saved successfully.')}catch(e){setError(e.message||String(e))}finally{setBusy(false)}
 }
 async function notifyRequest(requestId){
  const result=await requestEmailApi({requestId});
  return 'Notification email accepted for delivery to '+result.recipient+'. '+(result.auditRecorded?'Recorded at '+formatRequestTimestamp(result.acceptedAt)+'.':'Warning: email history could not be saved. Do not resend solely because evidence is missing.');
 }
 async function resendNotification(){
  if(!isStaff||!selected||closed(selected.status)||busy)return;
  if(!window.confirm('Send an email notification for this existing request? Recipients who received it before may receive another email.'))return;
  await run(()=>notifyRequest(selected.id));
 }
 async function createRequest(){
  if(!isStaff||!title.trim()||busy)return;
  await run(async()=>{
   const {data:{user},error}=await supabase.auth.getUser();if(error)throw error;
   const saved=unwrap(await supabase.from('tbs_client_requests').insert({client_id:clientId,title:title.trim(),details:details.trim()||null,due_date:dueDate||null,status:'OPEN',created_by:user?.id}).select('id').single());
   setTitle('');setDetails('');setDueDate('');
   // Notification is separate from database persistence: email failure never deletes a saved request.
   try {
    return 'Request saved. '+await notifyRequest(saved.id);
   } catch(mailError) {
    return 'Request saved in TBS, but the email notification was not accepted: '+(mailError.message||String(mailError));
   }
  })
 }
 async function changeStatus(next){
  if(!selected||!isStaff)return;
  await run(async()=>{
   const {data:{user},error}=await supabase.auth.getUser();if(error||!user)throw error||Error('Staff session expired.');
   unwrap(await supabase.from('tbs_client_requests').update({status:next,completed_by:next==='COMPLETED'?user?.id:null,completed_at:next==='COMPLETED'?new Date().toISOString():null}).eq('id',selected.id).eq('client_id',clientId).select('id').single());
   setSelected(x=>x?{...x,status:next}:x);
  })
 }
 async function sendMessage(){
  if(!selected||!reply.trim()||closed(selected.status))return;
  await run(async()=>{
   const {data:{user},error}=await supabase.auth.getUser();if(error)throw error;
   unwrap(await supabase.from('tbs_request_messages').insert({request_id:selected.id,author_id:user.id,body:reply.trim()}));
   setReply('');
   const m=unwrap(await supabase.from('tbs_request_messages').select('*').eq('request_id',selected.id).order('created_at',{ascending:true}));
   setMessages(m||[]);
  })
 }
 async function uploadFile(){
  if(!selected||!fileToUpload||closed(selected.status))return;
  if(fileToUpload.size>10485760){setError('Maximum file size is 10 MB.');return}
  const extensions={ 'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx' };
  const ext=extensions[fileToUpload.type];
  if(!ext){setError('Allowed files: PDF, JPG, PNG, DOCX, XLSX.');return}
  await run(async()=>{
   const {data:{user},error:authError}=await supabase.auth.getUser();if(authError)throw authError;
   const path=selected.id+'/'+crypto.randomUUID()+'.'+ext;
   const {error:uploadError}=await supabase.storage.from('tbs-request-documents').upload(path,fileToUpload,{contentType:fileToUpload.type,upsert:false});
   if(uploadError)throw uploadError;
   const {error:metaError}=await supabase.from('tbs_request_files').insert({request_id:selected.id,storage_path:path,original_filename:fileToUpload.name,uploaded_by:user.id});
   if(metaError){
    // Client cannot delete uploaded files; TBS staff must remove orphaned object if necessary.
    throw Error('File uploaded but registration failed. Contact TBS; do not retry yet. '+metaError.message);
   }
   setFileToUpload(null);
   const rows=unwrap(await supabase.from('tbs_request_files').select('*').eq('request_id',selected.id).order('created_at',{ascending:false}));
   setFiles(rows||[]);
  })
 }
 async function openFile(f){
  setError('');
  const {data,error}=await supabase.storage.from('tbs-request-documents').createSignedUrl(f.storage_path,60);
  if(error){setError(error.message);return}
  window.open(data.signedUrl,'_blank','noopener,noreferrer');
 }
 const visible=requests.filter(r=>statusFilter==='ALL'||(statusFilter==='OPEN'?!closed(r.status):r.status===statusFilter));
 return <section style={{maxWidth:1050}}>
  {!detailOnly&&<><h2>{isStaff?'TBS Client Requests':'Document & Information Requests'}</h2>
  <p style={{color:'#64748b',fontSize:13}}>Requests, messages and private documents are stored in TBS. When staff creates a request, the requested information and due date are emailed to the client's registered contact, even without a TBS Engine account. Actual delivery depends on the email provider.</p></>}
  {error&&<div role="alert" style={{...panel,color:'#b91c1c'}}>{error}</div>}
  {historyError&&<p role="alert" style={{color:'#92400e',fontSize:13}}>Email history could not be loaded: {historyError}</p>}
  {notice&&<p role="status" style={{color:/not accepted|partially accepted|history could not be saved/.test(notice)?'#92400e':'#166534'}}>{notice}</p>}
  {isStaff&&!detailOnly&&<div style={panel}><h3>New client request</h3>
   <div style={{fontSize:13,marginBottom:12,padding:10,borderRadius:6,background:recipient.email?'#F0F6FB':'#FFF8E8',color:recipient.email?'#17365D':'#854D0E'}}>
    {recipient.loading?'Checking registered contact…':recipient.email?<><strong>Email recipient:</strong> {recipient.email} <span style={{color:'#64748B'}}>· {recipient.source}</span></>:recipient.message||'No client contact email is registered.'}
   </div>
   <div style={{display:'grid',gap:9,maxWidth:640}}>
    <input style={input} maxLength={180} placeholder="Requested document or information" value={title} onChange={e=>setTitle(e.target.value)}/>
    <textarea style={input} rows={3} placeholder="Instructions for the client" value={details} onChange={e=>setDetails(e.target.value)}/>
    <label style={{fontSize:13}}>Due date <input type="date" style={{...input,marginLeft:10}} value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
    <div><button style={btn} disabled={busy||!title.trim()||recipient.loading} onClick={createRequest}>Send request</button></div>
   </div>
  </div>}
  {!detailOnly&&<div style={panel}><div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
   <h3 style={{margin:'0 0 8px'}}>Requests ({visible.length})</h3>
   <select style={{...input,marginLeft:'auto'}} value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
    <option value="ALL">All</option><option value="OPEN">Active</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option>
   </select>
   <button style={{...btn,background:'#64748b'}} onClick={load}>Refresh</button>
  </div>
  {loading?<p>Loading...</p>:!visible.length?<p>No requests found.</p>:visible.map(r=><button key={r.id} onClick={()=>setSelected(r)} style={{display:'block',width:'100%',textAlign:'left',padding:'12px 8px',border:'none',borderBottom:'1px solid #e2e8f0',background:selected?.id===r.id?'#eff6ff':'#fff',cursor:'pointer'}}>
   <strong>{r.title}</strong><div style={{fontSize:12,color:'#64748b'}}>{r.status} · Due: {r.due_date||'Not set'}</div>
   <div style={{fontSize:12,color:'#475569',marginTop:5}}>Created: {formatRequestTimestamp(r.created_at)} · Last email accepted: {historyLoading?'Loading…':historyError?'Unavailable':emailHistory[r.id]?.length?formatRequestTimestamp(emailHistory[r.id][0].accepted_at):'Not recorded'}</div>
  </button>)}
  </div>}
  {detailOnly&&loading&&!selected&&<p>Loading request…</p>}
  {selected&&<div style={panel}>
   <h3>{selected.title}</h3><p style={{whiteSpace:'pre-wrap'}}>{selected.details||'No additional instructions.'}</p>
   <p style={{fontSize:13,color:'#64748b'}}>Status: <strong>{selected.status}</strong> · Due: {selected.due_date||'Not set'}</p>
   <div style={{background:'#F0F6FB',border:'1px solid #DCE6EF',borderRadius:6,padding:12,marginBottom:14,fontSize:13,color:'#17365D'}}>
    <strong>Request created:</strong> {formatRequestTimestamp(selected.created_at)}
    <div style={{marginTop:8}}><strong>Email sent history (provider accepted):</strong></div>
    {historyLoading?<p>Loading email history…</p>:historyError?<p>History temporarily unavailable.</p>:!emailHistory[selected.id]?.length?<p>No recorded email acceptance. Earlier requests may have been emailed before tracking was enabled.</p>:<ul style={{margin:'6px 0',paddingLeft:21}}>{emailHistory[selected.id].map(event=><li key={event.id}>{formatRequestTimestamp(event.accepted_at)}</li>)}</ul>}
    <small>Acceptance by the email provider is not confirmation of inbox delivery.</small>
   </div>
   {isStaff&&<div style={{display:'flex',gap:8,marginBottom:15,flexWrap:'wrap'}}>
    {!closed(selected.status)&&<button disabled={busy} style={{...btn,background:'#35628C'}} onClick={resendNotification}>Resend email notification</button>}
    {!closed(selected.status)&&<button disabled={busy} style={btn} onClick={()=>changeStatus('COMPLETED')}>Mark completed</button>}
    {!closed(selected.status)&&<button disabled={busy} style={{...btn,background:'#9a3412'}} onClick={()=>changeStatus('CANCELLED')}>Cancel</button>}
    {closed(selected.status)&&<button disabled={busy} style={btn} onClick={()=>changeStatus('OPEN')}>Reopen</button>}
   </div>}
   <h4>Documents ({files.length})</h4>
   {files.length===0&&<p style={{fontSize:13,color:'#64748b'}}>No documents attached.</p>}
   {files.map(f=><div key={f.id} style={{padding:'7px 0',borderBottom:'1px solid #eee'}}><button type="button" style={{...btn,background:'#475569'}} onClick={()=>openFile(f)}>Open document</button> <span style={{fontSize:13,marginLeft:8}}>{f.original_filename}</span></div>)}
   {!closed(selected.status)&&<div style={{marginTop:12,marginBottom:18}}>
    <input aria-label="Attach document" type="file" accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx" onChange={e=>setFileToUpload(e.target.files?.[0]||null)}/>
    <button type="button" style={{...btn,marginLeft:8}} disabled={busy||!fileToUpload} onClick={uploadFile}>Upload document</button>
    <p style={{fontSize:12,color:'#64748b'}}>Private storage · PDF, JPG, PNG, DOCX, XLSX · 10 MB maximum. Enable Storage policies before uploading.</p>
   </div>}
   <h4>Conversation</h4>
   {!messages.length&&<p style={{fontSize:13,color:'#64748b'}}>No messages yet.</p>}
   {messages.map(m=><div key={m.id} style={{padding:'10px 0',borderBottom:'1px solid #eee'}}><small style={{color:'#64748b'}}>{m.author_id} · {formatRequestTimestamp(m.created_at)}</small><div style={{whiteSpace:'pre-wrap'}}>{m.body}</div></div>)}
   {!closed(selected.status)?<div style={{marginTop:14}}><textarea rows={3} style={{...input,width:'100%'}} placeholder="Write a message" value={reply} onChange={e=>setReply(e.target.value)}/><p><button style={btn} disabled={busy||!reply.trim()} onClick={sendMessage}>Send message</button></p></div>:<p style={{fontSize:13,color:'#64748b'}}>This request is closed. Reopen it to continue the conversation.</p>}
  </div>}
 </section>;
}