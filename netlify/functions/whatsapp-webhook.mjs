import {collectAccountUpdates} from './lib/meta-onboarding.mjs';
import {collectProduction,adminTestPhone} from './lib/sofia-production.mjs';
import {collect as commercialMessages,commercialError} from './lib/sofia-commercial.mjs';
import {pilotMessages} from './lib/whatsapp-pilot.mjs';
import { createHmac, timingSafeEqual } from 'node:crypto';
const reply=(text,status=200)=>new Response(text,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
const equal=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length>0&&x.length===y.length&&timingSafeEqual(x,y)};
export function verifySignature(raw,signature,secret){return !!secret&&equal(signature,'sha256='+createHmac('sha256',secret).update(raw).digest('hex'));}
export function extractEvents(payload,phoneId,accountId){
 const out=[];if(payload?.object!=='whatsapp_business_account')return out;
 for(const entry of payload.entry||[]){if(String(entry.id)!==accountId)continue;
  for(const change of entry.changes||[]){const v=change.value;if(change.field!=='messages'||String(v?.metadata?.phone_number_id)!==phoneId)continue;
   for(const m of v.messages||[]){if(typeof m.id!=='string'||m.id.length>512||!/^\d{7,15}$/.test(String(m.from||'')))continue;
    out.push({message_id:m.id,kind:'inbound',message_type:String(m.type||'unknown').slice(0,40)});
   }
   for(const s of v.statuses||[]){if(typeof s.id!=='string'||s.id.length>512||!['sent','delivered','read','failed'].includes(s.status))continue;
    out.push({message_id:s.id,kind:s.status,message_type:'status'});
   }
  }
 }return out;
}
export function makeHandler(env=process.env,store=async (rows,pilotRows,commercialRows=[],production={rows:[],echoes:[]})=>{const {createClient}=await import('@supabase/supabase-js');const admin=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});if(rows.length){const {error}=await admin.from('sofia_whatsapp_webhook_events').upsert(rows,{onConflict:'message_id,kind',ignoreDuplicates:true});if(error)throw error;}if(pilotRows.length){const p=await admin.from('sofia_whatsapp_pilot_queue').upsert(pilotRows,{onConflict:'message_id',ignoreDuplicates:true});if(p.error)throw p.error;}if(commercialRows.length){const c=await admin.from('sofia_commercial_queue').upsert(commercialRows,{onConflict:'message_id',ignoreDuplicates:true});if(c.error)throw c.error;}for(const x of production.echoes){const r=await admin.rpc('sofia_production_echo',{p_phone:x.phone,p_message_id:x.message_id,p_at:x.at});if(r.error)throw r.error;}if(production.rows.length){if(env.SOFIA_PRODUCTION_FUNNEL_ENABLED==='true'){for(const x of production.rows){if(!adminTestPhone(env,x.phone)&&['opt_out','offer_declined','stop_contact'].includes(x.commercial_event)){const r=await admin.rpc('sofia_funnel_opt_out',{p_phone:x.phone,p_stop:x.commercial_event==='stop_contact'});if(r.error)throw r.error;}}}const ctl=await admin.from('sofia_production_control').select('enabled').eq('id',1).single();if(ctl.error)throw ctl.error;console.info('[whatsapp-webhook]',JSON.stringify({stage:'production_storage_control',enabled:ctl.data?.enabled===true,candidates:production.rows.length}));if(ctl.data?.enabled){const r=await admin.from('sofia_production_queue').upsert(production.rows,{onConflict:'message_id',ignoreDuplicates:true});if(r.error)throw r.error;console.info('[whatsapp-webhook]',JSON.stringify({stage:'production_storage_complete',submitted:production.rows.length}));}}},storeOnboarding=async events=>{const {createClient}=await import('@supabase/supabase-js');const db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});const r=await db.from('sofia_meta_onboarding_events').upsert(events,{onConflict:'source,event,waba_id,event_at',ignoreDuplicates:true});if(r.error)throw r.error;}){
 return async req=>{try{
  if(req.method==='GET'){
   const q=new URL(req.url).searchParams;const token=env.WHATSAPP_VERIFY_TOKEN;
   if(!token)return reply('not configured',503);
   const challenge=q.get('hub.challenge');
   if(q.get('hub.mode')!=='subscribe'||!equal(q.get('hub.verify_token'),token)||!challenge||challenge.length>256)return reply('forbidden',403);
   return reply(challenge);
  }
  if(req.method!=='POST')return reply('method not allowed',405);
  if(!env.META_APP_SECRET||!env.WHATSAPP_PHONE_NUMBER_ID||!env.WHATSAPP_BUSINESS_ACCOUNT_ID||!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return reply('not configured',503);
  const raw=Buffer.from(await req.arrayBuffer());if(raw.length>1024*1024)return reply('too large',413);
  if(!verifySignature(raw,req.headers.get('x-hub-signature-256'),env.META_APP_SECRET))return reply('forbidden',403);
  let payload;try{payload=JSON.parse(raw.toString('utf8'));}catch{return reply('invalid json',400);}
  const rows=extractEvents(payload,env.WHATSAPP_PHONE_NUMBER_ID,env.WHATSAPP_BUSINESS_ACCOUNT_ID);
  // Fase de diagnóstico: não armazena conteúdo, telefone ou dados de saúde e não dispara a IA.
  const diagnostic=data=>console.info('[whatsapp-webhook]',JSON.stringify(data));
  diagnostic({stage:'event_filter',accepted_events:rows.length});
  const onboarding=collectAccountUpdates(payload,env,diagnostic);if(onboarding.length){await storeOnboarding(onboarding);diagnostic({stage:'meta_onboarding_storage',submitted:onboarding.length});}
  if(rows.length){const pilotRows=pilotMessages(payload,env,diagnostic);const commercialRows=commercialMessages(payload,env,diagnostic);diagnostic({stage:'storage_start',commercial_queue_candidates:commercialRows.length});await store(rows,pilotRows,commercialRows);diagnostic({stage:'storage_complete',events_submitted:rows.length,queue_submitted:pilotRows.length,commercial_queue_submitted:commercialRows.length});}
  const production=collectProduction(payload,env,Date.now(),diagnostic);if(production.rows.length||production.echoes.length){await store([],[],[],production);diagnostic({stage:'production_ingress',candidates:production.rows.length,echoes:production.echoes.length});}
  return reply('EVENT_RECEIVED');
 }catch(e){console.error('[whatsapp-webhook]',JSON.stringify({stage:'processing_failed',...commercialError(e)}));return reply('temporarily unavailable',503);}};
}
export default makeHandler();
