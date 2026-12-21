// Secure, staff-only notification for an existing Client Request.
// Both ordinary TBS staff and the CFO (staff supervisor) can send notifications.
// The caller must be able to read the request under their own RLS permissions.
// Email includes the client-facing request instructions, never private uploaded documents.
import {createClient} from '@supabase/supabase-js';
import {PRIVATE_TBS_CLIENT_ID} from '../src/tbsPrivateClientAccess.js';
import {resolveExecutiveClientRecipient} from '../src/tbsExecutiveClientRecipient.js';
import {validRecipientEmail} from '../src/tbsExecutiveEmail.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recipientFailure={
 missing:'No client contact email is registered. Update the linked customer email in the TBS directory; no portal account is required.',
 invalid:'The registered client contact email is invalid. Correct it in the TBS directory.',
 ambiguous:'More than one client contact email is registered. Confirm one contact email in the TBS directory before sending.'
};
async function resolveRequestContact(admin,clientId){
 // The staff member's access to the target client has already been verified.
 // Read only the linked customer's contact from the private TBS directory.
 // Neither a client workspace's sending_email nor browser input is a recipient.
 const {data:directory,error}=await admin.from('customers').select('linked_client_id,email')
  .eq('client_id',PRIVATE_TBS_CLIENT_ID).eq('linked_client_id',clientId).limit(100);
 if(error)throw Error('Could not retrieve the client contact.');
 const contact=resolveExecutiveClientRecipient(directory,clientId);
 if(contact.status==='found')return {...contact,source:'TBS customer directory'};
 if(contact.status!=='missing')return contact;
 // Fallback to a unique confirmed account regardless of Client Access level.
 const {data:profiles,error:profileError}=await admin.from('profiles').select('id')
  .eq('client_id',clientId).eq('role','client').limit(100);
 if(profileError)throw Error('Could not retrieve assigned client accounts.');
 const addresses=[];
 for(const p of profiles||[]){
  const {data,error}=await admin.auth.admin.getUserById(p.id);
  if(error)throw Error('Could not verify a linked client email.');
  if(data?.user?.email_confirmed_at&&validRecipientEmail(data.user.email))addresses.push(data.user.email.trim().toLowerCase());
 }
 const distinct=[...new Set(addresses)];
 if(distinct.length===1)return {email:distinct[0],status:'found',source:'Verified client account'};
 return {email:'',status:distinct.length?'ambiguous':'missing'};
}
// Same first-party host, with a short navigation-only hint. Never embed the
// request ID, client ID, access token, email, password or third-party redirect.
export const CLIENT_REQUEST_PORTAL_URL='https://tbs-accounting.vercel.app/?requests';
const htmlEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const visibleText=value=>htmlEscape(value).replace(/\r?\n/g,'<br>');
export function clientRequestEmail(request){
 const title=String(request.title||'Información solicitada').trim();
 const details=String(request.details||'').trim();
 const dueDate=String(request.due_date||'');
 const due=/^\d{4}-\d{2}-\d{2}$/.test(dueDate)?dueDate.split('-').reverse().join('/'):'Sin fecha específica';
 const replyInstructions='Puede responder directamente a este correo para coordinar la entrega de la información. No necesita tener acceso a TBS Engine.';
 const safeInstructions='Por seguridad, no envíe contraseñas ni datos sensibles sin acordar un medio seguro.';
 return {
  subject:'TBS | Solicitud de información',
  text:['Estimado/a cliente:', 'Twelve Business Strategies LLC solicita la siguiente información:',
   'Solicitud: '+title, ...(details?['Instrucciones: '+details]:[]), 'Fecha límite: '+due,
   replyInstructions,
   'Si ya tiene un usuario autorizado en TBS Engine, también puede responder y cargar documentos de forma privada en Client Requests: '+CLIENT_REQUEST_PORTAL_URL,
   safeInstructions,
   'Gracias por su colaboración.\nTwelve Business Strategies LLC\nadmin@twelvestrategies.com'].join('\n\n'),
  html:'<!doctype html><html lang="es"><body style="font-family:Arial,sans-serif;color:#243247;font-size:15px;line-height:1.6">'+
   '<p>Estimado/a cliente:</p><p>Twelve Business Strategies LLC solicita la siguiente información:</p>'+
   '<p><strong>Solicitud:</strong> '+visibleText(title)+'</p>'+
   (details?'<p><strong>Instrucciones:</strong> '+visibleText(details)+'</p>':'')+
   '<p><strong>Fecha límite:</strong> '+htmlEscape(due)+'</p>'+
   '<p>'+replyInstructions+'</p>'+
   '<p>Si ya tiene un usuario autorizado en TBS Engine, también puede responder y cargar documentos de forma privada en Client Requests: '+
   '<a href="'+CLIENT_REQUEST_PORTAL_URL+'" style="color:#17365D;font-weight:600;text-decoration:underline">Ver solicitud en TBS</a>.</p>'+
   '<p style="font-size:13px;color:#52647B">'+safeInstructions+'</p>'+
   '<p>Gracias por su colaboración.<br><strong>Twelve Business Strategies LLC</strong><br>admin@twelvestrategies.com</p></body></html>'
 };
}

const reply=(res,status,body)=>res.status(status).json(body);
export function clientRequestBearer(header){
  return typeof header==='string'?(header.trim().match(/^Bearer\s+(\S+)$/i)||[])[1]||'':'';
}
export function createClientRequestHandler({createSupabaseClient=createClient,fetcher=fetch,env=process.env}={}){
 return async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return reply(res,405,{error:'Method not allowed.'});}
  const token=clientRequestBearer(req.headers?.authorization);
  if(!token)return reply(res,401,{error:'Staff login required. Please sign in again.'});
  let body=req.body||{};
  if(typeof body==='string'){try{body=JSON.parse(body);}catch{return reply(res,400,{error:'Invalid request.'});}}
  const {requestId,clientId,action='send'}=body||{};
  if(!['send','preview'].includes(action))return reply(res,400,{error:'Invalid action.'});
  if(action==='preview'?!uuid.test(String(clientId||'')):!uuid.test(String(requestId||'')))
    return reply(res,400,{error:action==='preview'?'Valid client ID required.':'Valid request ID required.'});
  const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL;
  const key=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;
  const publicKey=env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY||env.VITE_SUPABASE_ANON_KEY;
  const resendKey=env.RESEND_API_KEY;
  if(!url||!key||!publicKey||!resendKey)return reply(res,503,{error:'Notification service is not configured.'});
  try{
    const authOptions={persistSession:false,autoRefreshToken:false};
    const admin=createSupabaseClient(url,key,{auth:authOptions});
    const {data:caller,error:userError}=await admin.auth.getUser(token);
    if(userError||!caller?.user?.id)return reply(res,401,{error:'Invalid or expired session. Please sign in again.'});
    const {data:staff,error:profileError}=await admin.from('profiles').select('role,access_level').eq('id',caller.user.id).maybeSingle();
    if(profileError)return reply(res,503,{error:'Could not verify staff access.'});
    if(staff?.role!=='staff')return reply(res,403,{error:'Only TBS staff and the CFO can notify clients.'});

    // The service credential must NOT be used for this read: otherwise a staff
    // user could notify a client in a restricted workspace by guessing an ID.
    const scoped=createSupabaseClient(url,publicKey,{auth:authOptions,global:{headers:{Authorization:'Bearer '+token}}});
    if(action==='preview'){
      const {data:client,error}=await scoped.from('clients').select('id').eq('id',clientId).maybeSingle();
      if(error)return reply(res,503,{error:'Could not verify client access.'});
      if(!client)return reply(res,404,{error:'Client not found or access denied.'});
      const contact=await resolveRequestContact(admin,client.id);
      return reply(res,200,{success:true,...contact,message:recipientFailure[contact.status]||''});
    }
    const {data:request,error:requestError}=await scoped.from('tbs_client_requests').select('id,client_id,status,title,details,due_date').eq('id',requestId).maybeSingle();
    if(requestError)return reply(res,503,{error:'Could not verify request access.'});
    if(!request)return reply(res,404,{error:'Client Request not found or access denied.'});
    if(['COMPLETED','CANCELLED'].includes(request.status))return reply(res,409,{error:'Reopen this request before sending a notification.'});

    const contact=await resolveRequestContact(admin,request.client_id);
    if(contact.status!=='found')return reply(res,409,{error:recipientFailure[contact.status]||'No client contact email available.'});
    const mail=await fetcher('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:'Bearer '+resendKey,'Content-Type':'application/json'},
      body:JSON.stringify({from:env.RESEND_FROM||'onboarding@resend.dev',to:[contact.email],
        reply_to:'admin@twelvestrategies.com',...clientRequestEmail(request)})
    });
    if(!mail.ok)return reply(res,502,{error:'The email provider did not accept the notification. Request remains saved.'});
    // Record only provider-accepted sends. A failed audit must not be mistaken for
    // a failed email, since that could prompt staff to send a duplicate.
    let auditRecorded=false,acceptedAt=null,providerMessageId=null;
    try{
      const receipt=typeof mail.json==='function'?await mail.json():null;
      if(typeof receipt?.id==='string')providerMessageId=receipt.id.slice(0,200);
    }catch{/* Provider already accepted; a response parsing failure is not rejection. */}
    try{
      const {data:logged,error:logError}=await admin.from('tbs_client_request_email_events').insert({
        request_id:request.id,sent_by:caller.user.id,provider_message_id:providerMessageId
      }).select('accepted_at').single();
      if(!logError&&logged?.accepted_at){auditRecorded=true;acceptedAt=logged.accepted_at;}
    }catch{/* Report accepted mail accurately, even if evidence storage is unavailable. */}
    return reply(res,200,{success:true,accepted:1,attempted:1,recipient:contact.email,auditRecorded,acceptedAt});

  }catch(e){return reply(res,503,{error:'Notification service temporarily unavailable.'});}
 };
}
export default createClientRequestHandler();
