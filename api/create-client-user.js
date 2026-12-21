import { createClient } from '@supabase/supabase-js';
import { canManageClientAccess, CLIENT_ACCESS_COMBINATIONS, CLIENT_ACCESS_REQUESTS, normalizeClientAccessLevel, encodeClientAccessModules, clientAccessModules } from '../src/tbsClientAccess.js';
import { canSeeTbsClient } from '../src/tbsPrivateClientAccess.js';

function json(res, status, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(status).json(body);
}

function safeErrorMessage(err) {
  if (!err) return 'Unknown error.';
  if (typeof err === 'string') return err;
  return err.message || String(err);
}

export default async function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;

  // Prefer Supabase's current server-side secret key.
  // Keep the legacy service_role variable as a fallback for existing deployments.
  const adminKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  const keyType = process.env.SUPABASE_SECRET_KEY
    ? 'secret'
    : (process.env.SUPABASE_SERVICE_ROLE_KEY ? 'legacy_service_role' : 'missing');

  // Safe health check. It validates the admin key without exposing it.
  if (req.method === 'GET') {
    let supabaseHost = '';
    try {
      supabaseHost = supabaseUrl ? new URL(supabaseUrl).hostname : '';
    } catch {
      supabaseHost = 'INVALID_URL';
    }

    if (!supabaseUrl || !adminKey || supabaseHost === 'INVALID_URL') {
      return json(res, 200, {
        ok: false,
        service: 'create-client-user',
        hasSupabaseUrl: Boolean(supabaseUrl),
        hasAdminKey: Boolean(adminKey),
        keyType,
        supabaseHost,
        adminKeyValid: false,
      });
    }

    try {
      const admin = createClient(supabaseUrl, adminKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      // Harmless server-side call that requires a valid elevated key.
      const { error: validationError } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1,
      });

      return json(res, 200, {
        ok: !validationError,
        service: 'create-client-user',
        hasSupabaseUrl: true,
        hasAdminKey: true,
        keyType,
        supabaseHost,
        adminKeyValid: !validationError,
        validationError: validationError ? validationError.message : null,
      });
    } catch (err) {
      return json(res, 200, {
        ok: false,
        service: 'create-client-user',
        hasSupabaseUrl: true,
        hasAdminKey: true,
        keyType,
        supabaseHost,
        adminKeyValid: false,
        validationError: safeErrorMessage(err),
      });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return json(res, 405, { error: 'Method not allowed.' });
  }

  res.setHeader('Cache-Control', 'no-store');
  let stage = 'environment';
  try {
    if (!supabaseUrl || !adminKey) return json(res,500,{error:'Client access is not configured.',stage});
    const token=(String(req.headers?.authorization||'').match(/^Bearer\s+(\S+)$/i)||[])[1];
    if(!token)return json(res,401,{error:'Sign in as the TBS owner.',stage});
    const admin=createClient(supabaseUrl,adminKey,{auth:{persistSession:false,autoRefreshToken:false}});
    stage='verify-owner';
    const {data:callerData,error:callerError}=await admin.auth.getUser(token);
    if(callerError||!callerData?.user)return json(res,401,{error:'Invalid or expired session.',stage});
    const {data:callerProfile,error:callerProfileError}=await admin.from('profiles').select('role,access_level').eq('id',callerData.user.id).maybeSingle();
    if(callerProfileError)return json(res,503,{error:'Could not verify access permissions.',stage});
    if(!canManageClientAccess(callerData.user,callerProfile))return json(res,403,{error:'Only the authorized TBS owner can grant or edit client access.',stage});
    stage='request-body';
    let body=req.body||{};
    if(typeof body==='string'){try{body=JSON.parse(body);}catch{return json(res,400,{error:'Invalid request.',stage});}}
    const {clientId}=body;
    if(!/^[0-9a-f-]{36}$/i.test(String(clientId||'')))return json(res,400,{error:'Select a valid client.',stage});
    if(!canSeeTbsClient(clientId,'client-external-account'))return json(res,403,{error:'This private workspace cannot be shared with client accounts.',stage});
    stage='target-client';
    const {data:targetClient,error:clientError}=await admin.from('clients').select('id,name').eq('id',clientId).maybeSingle();
    if(clientError)return json(res,503,{error:'Could not verify the client workspace.',stage});
    if(!targetClient)return json(res,404,{error:'Client workspace not found.',stage});
    if(body.action==='list'){
      const {data:profiles,error}=await admin.from('profiles').select('id,access_level').eq('client_id',clientId).eq('role','client');
      if(error)return json(res,503,{error:'Could not retrieve client users.',stage});
      const users=[];
      for(const p of profiles||[]){
        const u=await admin.auth.admin.getUserById(p.id);
        if(u.error)return json(res,503,{error:'Could not verify an existing client user.',stage});
        if(u.data?.user?.email)users.push({id:p.id,email:u.data.user.email,accessLevel:normalizeClientAccessLevel(p.access_level),accessModules:clientAccessModules(p.access_level)});
      }
      users.sort((a,b)=>a.email.localeCompare(b.email));
      return json(res,200,{ok:true,users});
    }
    if(body.action&&body.action!=='save')return json(res,400,{error:'Invalid action.',stage});
    const normalizedEmail=String(body.email||'').trim().toLowerCase();
    const password=String(body.password||'');
    const accessLevel=Object.prototype.hasOwnProperty.call(body,'accessModules')?encodeClientAccessModules(body.accessModules):(body.accessLevel??CLIENT_ACCESS_REQUESTS);
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))return json(res,400,{error:'Enter a valid client email.',stage});
    if(!CLIENT_ACCESS_COMBINATIONS.includes(accessLevel))return json(res,400,{error:'Select valid client access modules.',stage});
    if(password&&password.length<8)return json(res,400,{error:'Password must contain at least 8 characters.',stage});
    stage='find-auth-user';
    let targetUser=null;
    // The list API is paginated. Never create a duplicate just because a user was on a later page.
    for(let page=1;page<=100;page++){
      const {data,error}=await admin.auth.admin.listUsers({page,perPage:1000});
      if(error)return json(res,503,{error:'Could not inspect existing users.',stage});
      const users=data?.users||[];
      targetUser=users.find(u=>String(u.email||'').toLowerCase()===normalizedEmail)||null;
      if(targetUser||users.length<1000)break;
      if(page===100)return json(res,503,{error:'Could not finish verifying existing users.',stage});
    }
    let newlyCreated=false;
    if(targetUser){
      stage='verify-existing-profile';
      const {data:profile,error}=await admin.from('profiles').select('role,client_id').eq('id',targetUser.id).maybeSingle();
      if(error)return json(res,503,{error:'Could not verify the existing account.',stage});
      if(profile?.role==='staff')return json(res,409,{error:'That email belongs to a staff account.',stage});
      if(profile?.client_id&&profile.client_id!==clientId)return json(res,409,{error:'That account is already linked to another client. No changes were made.',stage});
      if(!profile&&!password)return json(res,400,{error:'A password is required to link an unassigned account.',stage});
    }else{
      if(!password)return json(res,400,{error:'A password is required for a new client user.',stage});
      stage='create-auth-user';
      const {data,error}=await admin.auth.admin.createUser({email:normalizedEmail,password,email_confirm:true});
      if(error||!data?.user)return json(res,400,{error:error?.message||'Could not create the user.',stage});
      targetUser=data.user;newlyCreated=true;
    }
    stage='link-profile';
    const {error:profileError}=await admin.from('profiles').upsert({
      id:targetUser.id,role:'client',client_id:clientId,access_level: accessLevel,
    },{onConflict:'id'});
    if(profileError){
      if(newlyCreated){try{await admin.auth.admin.deleteUser(targetUser.id);}catch{}}
      return json(res,400,{error:'Could not save client access: '+profileError.message,stage});
    }
    stage='verify-profile-link';
    const {data:linked,error:verifyError}=await admin.from('profiles').select('id,role,client_id,access_level').eq('id',targetUser.id).maybeSingle();
    if(verifyError||linked?.role!=='client'||linked?.client_id!==clientId||linked?.access_level!==accessLevel)return json(res,500,{error:'Access was written but could not be verified.',stage});
    if(!newlyCreated&&password){
      stage='update-password';
      const {error}=await admin.auth.admin.updateUserById(targetUser.id,{password,email_confirm:true});
      if(error)return json(res,400,{error:'Access was saved, but the password could not be updated: '+error.message,stage});
    }
    return json(res,200,{ok:true,mode:newlyCreated?'created':'updated',userId:targetUser.id,email:normalizedEmail,clientId,clientName:targetClient.name,accessLevel,accessModules:clientAccessModules(accessLevel)});
  }catch(err){return json(res,500,{error:'Client access error at '+stage+': '+safeErrorMessage(err),stage});}
}
