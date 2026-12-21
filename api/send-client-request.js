// Secure, staff-only notification for an existing Client Request.
// Both ordinary TBS staff and the CFO (staff supervisor) can send notifications.
// The caller must be able to read the request under their own RLS permissions.
// No confidential request content or attachments leave the portal.
import {createClient} from '@supabase/supabase-js';
import {CLIENT_ACCESS_OPERATIONS} from '../src/tbsClientAccess.js';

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
  const {requestId}=body||{};
  if(typeof requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))
    return reply(res,400,{error:'Valid request ID required.'});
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
    const {data:request,error:requestError}=await scoped.from('tbs_client_requests').select('id,client_id,status').eq('id',requestId).maybeSingle();
    if(requestError)return reply(res,503,{error:'Could not verify request access.'});
    if(!request)return reply(res,404,{error:'Client Request not found or access denied.'});
    if(['COMPLETED','CANCELLED'].includes(request.status))return reply(res,409,{error:'Reopen this request before sending a notification.'});

    // Only client accounts with permission to open Client Requests may receive
    // the email. The sender cannot supply or override a recipient's address.
    const {data:profiles,error:profilesError}=await admin.from('profiles').select('id')
      .eq('client_id',request.client_id).eq('role','client').eq('access_level',CLIENT_ACCESS_OPERATIONS).limit(20);
    if(profilesError)return reply(res,503,{error:'Could not retrieve assigned client accounts.'});
    if(!profiles?.length)return reply(res,409,{error:'No registered client account with Client Requests access is linked to this business. Ask the CFO to review Client Access.'});
    const addresses=[];
    for(const p of profiles){
      const {data,error}=await admin.auth.admin.getUserById(p.id);
      if(!error&&data?.user?.email&&data?.user?.email_confirmed_at)addresses.push(data.user.email.trim().toLowerCase());
    }
    const distinct=[...new Set(addresses)].slice(0,20);
    if(!distinct.length)return reply(res,409,{error:'No verified client email address is available for this business.'});
    let accepted=0;
    for(const to of distinct){
      try{
        const mail=await fetcher('https://api.resend.com/emails',{
          method:'POST',headers:{Authorization:'Bearer '+resendKey,'Content-Type':'application/json'},
          body:JSON.stringify({from:env.RESEND_FROM||'onboarding@resend.dev',to:[to],
            reply_to:'admin@twelvestrategies.com',
            subject:'TBS — New request in your client portal',
            text:'Twelve Business Strategies has a new document or information request for your business. Sign in to your private portal to review and respond: https://tbs-accounting.vercel.app/\n\nThis email contains no sensitive financial information.'})
        });
        if(mail.ok)accepted++;
      }catch{/* Continue to other verified recipients; report partial acceptance. */}
    }
    if(!accepted)return reply(res,502,{error:'The email provider did not accept the notification. Request remains saved.'});
    return reply(res,200,{success:true,accepted,attempted:distinct.length});
  }catch(e){return reply(res,503,{error:'Notification service temporarily unavailable.'});}
 };
}
export default createClientRequestHandler();
