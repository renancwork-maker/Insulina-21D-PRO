import {accountCookie,clearAccountCookie,accountFromCookie,simpleActor,simpleCookie,verifiedSimpleCookie} from './lib/vip-sessions.mjs';
import {loginClients,normalizeEmail,profileByEmail,sendEmailCode,verifyEmailCode} from './lib/email-login.mjs';

const responseHeaders = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (body,status=200) => Response.json(body,{status,headers:responseHeaders});

async function hasPaidAccess(db,id) {
  const {data,error} = await db.from('wiapy_transactions').select('tier').eq('user_id',id).eq('status','paid').in('tier',['basic','premium']).limit(1);
  if (error) throw error;
  return data.length > 0;
}

async function accessMode(db,id) {
  const {data:legacy,error} = await db.from('clube_legacy_access').select('user_id').eq('user_id',id).maybeSingle();
  if (error) throw error;
  if (!legacy) return null;
  const {data:plan,error:planError} = await db.from('clube_individual_plans').select('reset_version').eq('user_id',id).maybeSingle();
  if (planError) throw planError;
  return {plan};
}

async function logSimpleAccess(db,request,id) {
  const ua = request.headers.get('user-agent') || '';
  const os = /iPhone|iPad|iPod/i.test(ua) ? 'ios' : /Android/i.test(ua) ? 'android' : /Windows|Macintosh|Linux|CrOS/i.test(ua) ? 'desktop' : 'other';
  try {
    const {error} = await db.rpc('clube_registrar_login_simples',{p_user_id:id,p_os:os});
    if (error) throw error;
  } catch (error) {
    console.error('[direct-login-activity]',String(error?.code || 'registration_failed').slice(0,80));
  }
}

export default async function handler(request) {
  if (request.method !== 'POST') return json({error:'method_not_allowed'},405);
  let body;
  try { body = await request.json(); } catch { return json({error:'invalid_request'},400); }
  const action = body?.action;
  if (action === 'simple-logout') {
    const headers = new Headers(responseHeaders);
    headers.append('Set-Cookie',simpleCookie('',0));
    headers.append('Set-Cookie',clearAccountCookie('account'));
    headers.append('Set-Cookie',clearAccountCookie('proof'));
    return Response.json({ok:true},{headers});
  }
  if (!['send','verify','simple-status'].includes(action)) return json({error:'invalid_action'},400);
  const clients = loginClients();
  if (!clients) return json({error:'service_unavailable'},503);
  const {db,auth,secret} = clients;
  try {
    if (action === 'simple-status') {
      const id = accountFromCookie(request,secret,'account');
      if (!id || accountFromCookie(request,secret,'proof') !== id) return json({error:'access_required'},401);
      const mode = await accessMode(db,id);
      if (!mode || !await hasPaidAccess(db,id)) return json({error:'verification_required'},403);
      return json({ok:true,local_id:simpleActor(request,secret),...(mode.plan ? {private_plan:true,reset_version:mode.plan.reset_version} : {})});
    }

    const email = normalizeEmail(body.email ?? body.identifier);
    if (!email) return json({error:'invalid_email'},400);
    const token = typeof body.code === 'string' ? body.code.trim() : '';
    if (action === 'verify' && !/^\d{6,10}$/.test(token)) return json({error:'invalid_code'},401);

    const profile = await profileByEmail(db,email);
    const eligible = profile && profile.active !== false && await hasPaidAccess(db,profile.id);
    if (action === 'send') {
      // A mesma resposta vale para números sem compra para evitar expor cadastros.
      if (eligible) await sendEmailCode(auth,email);
      return json({ok:true});
    }
    if (!eligible) return json({error:'invalid_code'},401);
    const session = await verifyEmailCode(auth,db,profile.id,email,token);
    if (!session) return json({error:'invalid_code'},401);

    const mode = await accessMode(db,profile.id);
    const headers = new Headers(responseHeaders);
    if (mode && !mode.plan) {
      await logSimpleAccess(db,request,profile.id);
      headers.append('Set-Cookie',verifiedSimpleCookie(secret,profile.id));
      headers.append('Set-Cookie',accountCookie(secret,profile.id,'account'));
      headers.append('Set-Cookie',accountCookie(secret,profile.id,'proof'));
      return Response.json({ok:true,simple:true},{headers});
    }
    headers.append('Set-Cookie',simpleCookie('',0));
    headers.append('Set-Cookie',clearAccountCookie('account'));
    headers.append('Set-Cookie',clearAccountCookie('proof'));
    return Response.json({ok:true,access_token:session.access_token,refresh_token:session.refresh_token},{headers});
  } catch (error) {
    console.error('[email-login]',String(error?.code || 'server_error').slice(0,80));
    return json({error:'service_unavailable'},503);
  }
}

export const config = {path:'/api/purchase-direct-login'};
