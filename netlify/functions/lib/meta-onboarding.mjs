import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
export const APP_ID='2424645941700595';
export const ORIGIN='https://app.digitalco.site';
export const CALLBACK=ORIGIN+'/.netlify/functions/meta-oauth-callback';
export const OFFICIAL_NUMBER='5511932383351';
const idOk=v=>typeof v==='string'&&/^\d{5,25}$/.test(v);
export const validId=idOk;
export const owner=e=>e.SOFIA_META_OWNER_BUSINESS_ID||'1329986513540736';
export const enabled=e=>e.SOFIA_META_ONBOARDING_ENABLED==='true'&&idOk(owner(e));
const equal=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&x.length>0&&timingSafeEqual(x,y);};
const digest=(s,key)=>createHmac('sha256',key).update('sofia-meta-onboarding-v1:'+s).digest('hex');
export function createState(secret,now=Date.now()){const state=randomBytes(32).toString('hex')+'.'+now;return {state,cookie:state+'.'+digest(state,secret)};}
export function validState(state,cookie,secret,now=Date.now()){
 if(!secret||typeof state!=='string'||typeof cookie!=='string'||!/^\w{64}\.\d{13}$/.test(state))return false;
 const time=Number(state.split('.')[1]);return time<=now+5000&&now-time<=30*60000&&equal(cookie,state+'.'+digest(state,secret));
}
export function hostedLink(raw,state){const u=new URL(raw);const legacy=u.pathname===('/embedded_signup/'+APP_ID)||u.pathname===('/embedded_signup/'+APP_ID+'/');const current=u.pathname==='/messaging/whatsapp/onboard/'||u.pathname==='/messaging/whatsapp/onboard';const app=u.searchParams.get('app_id');const redirect=u.searchParams.get('redirect_uri');if(u.protocol!=='https:'||!['business.facebook.com','www.facebook.com','facebook.com'].includes(u.hostname)||u.username||u.password||u.port||(!legacy&&!current)||(current&&app!==APP_ID)||(app&&app!==APP_ID)||(redirect&&redirect!==CALLBACK))throw Error('hosted_link_invalid');if(state)u.searchParams.set('state',state);return u.toString();}
export function collectAccountUpdates(payload,e,diagnostic=()=>{}){
 const out=[];if(!enabled(e)||payload?.object!=='whatsapp_business_account')return out;
 for(const entry of payload.entry||[])for(const ch of entry.changes||[]){if(ch.field!=='account_update')continue;const v=ch.value||{},w=v.waba_info||{};const event=v.event,owner_match=w.owner_business_id===owner(e),id_valid=idOk(w.waba_id)&&idOk(String(entry.id)),id_match=w.waba_id===String(entry.id);const supported=['PARTNER_ADDED','PARTNER_REMOVED','PARTNER_APP_INSTALLED','PARTNER_APP_UNINSTALLED'].includes(event);const partner_match=!w.partner_app_id||w.partner_app_id===APP_ID;const ts=Number(entry.time);const timestamp_valid=Number.isFinite(ts)&&ts>0&&ts<=Date.now()/1000+60;diagnostic({stage:'meta_onboarding_account_update',owner_match,id_valid,id_match,partner_match,supported,timestamp_valid});if(owner_match&&id_valid&&partner_match&&supported&&timestamp_valid)out.push({source:'account_update',event,waba_id:w.waba_id,owner_business_id:w.owner_business_id,event_at:new Date(ts*1000).toISOString()});}
 return out;
}
const version=e=>/^v\d+\.\d+$/.test(e.WHATSAPP_GRAPH_API_VERSION||'')?e.WHATSAPP_GRAPH_API_VERSION:'v27.0';
export async function graph(e,path,{token,method='GET',params,body,fetcher=fetch}={}){
 const u=new URL('https://graph.facebook.com/'+version(e)+'/'+path);for(const [k,v] of Object.entries(params||{}))u.searchParams.set(k,String(v));
 const res=await fetcher(u,{method,redirect:'error',signal:AbortSignal.timeout(10000),headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(body?{body:new URLSearchParams(body)}:{})});
 let d;try{d=await res.json();}catch{throw Error('graph_invalid_response');}
 if(!res.ok||d.error){const err=Error('graph_request_failed');err.graphCode=Number(d?.error?.code)||null;err.graphSubcode=Number(d?.error?.error_subcode)||null;err.httpStatus=res.status;throw err;}return d;
}
export const safeError=e=>({error:['hosted_link_invalid','graph_invalid_response','graph_request_failed','token_not_verified','official_number_not_found','scope_not_verified','business_token_unavailable','ambiguous_official_number'].includes(e?.message)?e.message:'onboarding_failed',graphCode:e?.graphCode||null,graphSubcode:e?.graphSubcode||null});
export async function inspectWaba(e,waba,token,fetcher=fetch){
 if(!idOk(waba)||!token)throw Error('scope_not_verified');
 const d=await graph(e,waba+'/phone_numbers',{token,params:{fields:'id,display_phone_number,platform_type,is_on_biz_app',limit:100},fetcher});
 const matches=(d.data||[]).filter(x=>idOk(x.id)&&String(x.display_phone_number||'').replace(/\D/g,'')===OFFICIAL_NUMBER);
 if(matches.length>1)throw Error('ambiguous_official_number');if(!matches.length)throw Error('official_number_not_found');const p=matches[0];
 let subscribed=null;try{const a=await graph(e,waba+'/subscribed_apps',{token,fetcher});subscribed=(a.data||[]).some(x=>x.whatsapp_business_api_data?.id===APP_ID);}catch{}
 return {waba_id:waba,phone_number_id:p.id,platform_type:['CLOUD_API','ON_PREMISE'].includes(p.platform_type)?p.platform_type:null,is_on_biz_app:typeof p.is_on_biz_app==='boolean'?p.is_on_biz_app:null,app_subscribed:subscribed};
}
export async function inspectWithSystemToken(e,waba,fetcher=fetch){return inspectWaba(e,waba,e.SOFIA_PRODUCTION_ACCESS_TOKEN,fetcher);}
// Hosted ES: fetch-only token retrieval is an explicit administrator operation, never automatic from a webhook.
export async function inspectHosted(e,waba,fetcher=fetch){
 const system=e.SOFIA_PRODUCTION_ACCESS_TOKEN;if(!system||!e.META_APP_SECRET)throw Error('business_token_unavailable');
 const proof=createHmac('sha256',e.META_APP_SECRET).update(system).digest('hex');
 const d=await graph(e,owner(e)+'/system_user_access_tokens',{method:'POST',token:system,body:{appsecret_proof:proof,fetch_only:'true'},fetcher});
 if(typeof d.access_token!=='string'||!d.access_token)throw Error('business_token_unavailable');return inspectWaba(e,waba,d.access_token,fetcher);
}
export async function inspectOAuth(e,code,fetcher=fetch){
 const d=await graph(e,'oauth/access_token',{params:{client_id:APP_ID,client_secret:e.META_APP_SECRET,code,redirect_uri:CALLBACK},fetcher});
 if(typeof d.access_token!=='string'||!d.access_token)throw Error('business_token_unavailable');
 const dbg=await graph(e,'debug_token',{token:APP_ID+'|'+e.META_APP_SECRET,params:{input_token:d.access_token},fetcher});const x=dbg.data;
 if(!x?.is_valid||String(x.app_id)!==APP_ID)throw Error('token_not_verified');
 const ids=[...new Set((x.granular_scopes||[]).filter(s=>s.scope==='whatsapp_business_management'||s.scope==='whatsapp_business_messaging').flatMap(s=>s.target_ids||[]).filter(idOk))];if(!ids.length||ids.length>20)throw Error('scope_not_verified');
 const results=[];for(const id of ids){try{results.push(await inspectWaba(e,id,d.access_token,fetcher));}catch{}}
 if(results.length!==1)throw Error(results.length?'ambiguous_official_number':'official_number_not_found');return results[0];
}
