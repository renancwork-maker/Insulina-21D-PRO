import {ORIGIN,CALLBACK,owner,enabled,createState,validState,hostedLink,inspectWithSystemToken,inspectHosted,inspectOAuth,safeError,validId} from './lib/meta-onboarding.mjs';
const COOKIE='__Host-sofia_meta_state';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const json=(v,status=200,extra={})=>Response.json(v,{status,headers:{...headers,...extra}});
const text=(v,status=200,extra={})=>new Response(v,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8',...extra}});
const cookie=(v,age)=>`${COOKIE}=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
const redirect=(status)=>new Response(null,{status:303,headers:{...headers,Location:ORIGIN+'/admin/?meta_onboarding='+status,'Set-Cookie':cookie('',0)}});
async function database(env){const {createClient}=await import('@supabase/supabase-js');return createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});}
async function authorized(req,db,env){const bearer=/^Bearer (\S+)$/i.exec(req.headers.get('authorization')||'');if(!bearer)return false;const {data,error}=await db.auth.getUser(bearer[1]);return !error&&!!data?.user?.email_confirmed_at&&String(env.ADMIN_EMAILS||'').split(',').map(s=>s.trim().toLowerCase()).includes(String(data.user.email||'').trim().toLowerCase());}
export function makeHandler(env=process.env,{dbFactory=database,auth=authorized,fetcher=fetch}={}){return async req=>{
 const u=new URL(req.url);if(u.origin!==ORIGIN||u.pathname!==new URL(CALLBACK).pathname)return text('Endereço inválido.',400);
 const action=u.searchParams.get('action');
 if(req.method==='GET'&&!action){
  // The official hosted flow can complete via signed account_update rather than an OAuth code.
  if(!u.searchParams.has('code')){if(u.searchParams.has('error')||u.searchParams.has('error_code'))return redirect('cancelled');return text('Sofia — retorno da Meta. O cadastro hospedado também é confirmado pelo webhook account_update. Volte ao painel administrativo para verificar a conexão.');}
  if(!enabled(env)||!env.META_APP_SECRET)return redirect('disabled');
  const state=u.searchParams.get('state'),c=(req.headers.get('cookie')||'').split(/;\s*/).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
  if(!validState(state,c,env.META_APP_SECRET))return redirect('state_invalid');
  const code=u.searchParams.get('code');if(!code||code.length>4096)return redirect('invalid_code');
  try{const db=await dbFactory(env);const info=await inspectOAuth(env,code,fetcher);const r=await db.from('sofia_meta_onboarding_events').insert({source:'oauth',event:'PHONE_VERIFIED',owner_business_id:owner(env),waba_id:info.waba_id,phone_id:info.phone_number_id,event_at:new Date().toISOString(),platform_type:info.platform_type,is_on_biz_app:info.is_on_biz_app,app_subscribed:info.app_subscribed});if(r.error)throw Error('storage_failed');return redirect('verified');}catch(e){console.info('[sofia-meta-onboarding]',JSON.stringify({stage:'oauth_failed',...safeError(e)}));return redirect('failed');}
 }
 if(!['GET','POST'].includes(req.method))return json({error:'method_not_allowed'},405);
 if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY||!env.ADMIN_EMAILS)return json({error:'not_configured'},503);
 try{const db=await dbFactory(env);if(!await auth(req,db,env))return json({error:'admin_only'},403);
  if(req.method==='GET'&&action==='status'){const r=await db.from('sofia_meta_onboarding_events').select('source,event,waba_id,phone_id,event_at,platform_type,is_on_biz_app,app_subscribed').eq('owner_business_id',owner(env)).order('event_at',{ascending:false}).limit(30);if(r.error)return json({error:'execute_sql_18'},503);return json({enabled:enabled(env),hosted_link_configured:!!env.SOFIA_META_HOSTED_SIGNUP_URL,events:r.data||[]});}
  if(req.method!=='POST'||req.headers.get('origin')!==ORIGIN)return json({error:'invalid_request'},403);
  if(!enabled(env)||!env.META_APP_SECRET)return json({error:'onboarding_disabled'},409);
  // Keep production inactive while authorizing/rechecking the channel.
  const ctl=await db.from('sofia_production_control').select('enabled').eq('id',1).single();if(ctl.error||ctl.data?.enabled!==false||env.SOFIA_PRODUCTION_ENABLED==='true')return json({error:'disable_production_first'},409);
  if(action==='start'){if(!env.SOFIA_META_HOSTED_SIGNUP_URL)return json({error:'hosted_link_missing'},409);const s=createState(env.META_APP_SECRET);return json({url:hostedLink(env.SOFIA_META_HOSTED_SIGNUP_URL,s.state)},200,{'Set-Cookie':cookie(s.cookie,1800)});}
  if(action==='inspect'||action==='inspect_hosted'){
   const body=await req.json();const waba=body?.waba_id;if(!validId(waba))return json({error:'invalid_waba'},400);
   // A new WABA can only be inspected after a signed event for our business or a verified OAuth callback.
   if(waba!==env.SOFIA_PRODUCTION_WABA_ID){const r=await db.from('sofia_meta_onboarding_events').select('waba_id').eq('waba_id',waba).eq('owner_business_id',owner(env)).in('event',['PARTNER_ADDED','PARTNER_APP_INSTALLED','PHONE_VERIFIED']).limit(1);if(r.error||!r.data?.length)return json({error:'waba_not_confirmed'},403);}
   const info=action==='inspect_hosted'?await inspectHosted(env,waba,fetcher):await inspectWithSystemToken(env,waba,fetcher);return json({...info,configured_ids_match:info.waba_id===env.SOFIA_PRODUCTION_WABA_ID&&info.phone_number_id===env.SOFIA_PRODUCTION_PHONE_NUMBER_ID,token_saved:false});
  }
  return json({error:'unknown_action'},400);
 }catch(e){return json(safeError(e),502);}
};}
export default makeHandler();
