import {createClient} from '@supabase/supabase-js';
import {pilotOn,safeEqual,startJob,pollJob,sendPilot,relevanceConfig,pilotErrorDetails} from './lib/whatsapp-pilot.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const log=(level,stage,fields={})=>console[level]('[sofia-whatsapp-pilot] '+JSON.stringify({stage,...fields}));
// Manual, server-authenticated diagnostic. No schedule or automatic production traffic.
export default async function handler(req){
 const env=process.env;
 if(req.method!=='POST')return json({status:'method_not_allowed'},405);
 if(!env.SOFIA_API_SECRET||!safeEqual(req.headers.get('authorization'),'Bearer '+env.SOFIA_API_SECRET))return json({status:'unauthorized'},401);
 if(!pilotOn(env))return json({status:'pilot_disabled'});
 let admin,row,stage='preflight';
 const diagnostic=fields=>log('info',fields.stage,Object.fromEntries(Object.entries(fields).filter(([k])=>k!=='stage')));
 try{
  relevanceConfig(env);
  log('info','preflight',{relevance_configured:true,supabase_configured:!!(env.SUPABASE_URL&&env.SUPABASE_SERVICE_ROLE_KEY)});
  stage='supabase_client';admin=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  stage='claim_queue';const r=await admin.rpc('sofia_claim_whatsapp_pilot',{p_phone:env.SOFIA_WHATSAPP_TEST_PHONE});if(r.error)throw r.error;
  row=r.data?.[0];if(!row){log('info','claim_queue',{claimed:false});return json({status:'idle_or_busy'});}
  log('info','claim_queue',{claimed:true,starting:row.status==='starting',checking:row.status==='checking'});
  const update=async values=>{const r=await admin.from('sofia_whatsapp_pilot_queue').update({...values,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');if(r.error)throw r.error;if(r.data?.length!==1)throw Error('claim_lost');};
  if(row.status==='starting'){
   stage='previous_conversation';const prev=await admin.from('sofia_whatsapp_pilot_queue').select('conversation_id').eq('phone',row.phone).eq('status','sent').not('conversation_id','is',null).order('updated_at',{ascending:false}).limit(1);if(prev.error)throw prev.error;
   stage='relevance_trigger';const job=await startJob(env,row,prev.data?.[0]?.conversation_id,fetch,diagnostic);
   stage='persist_job';await update({...job,status:'polling',prompt:null});log('info','persist_job',{saved:true});return json({status:'agent_started'});
  }
  stage='relevance_poll';const text=await pollJob(env,row,fetch,diagnostic);
  if(text===null){stage='persist_polling';await update({status:'polling'});return json({status:'agent_running'});}
  stage='mark_sending';await update({status:'sending',agent_prompt:null});row.status='sending';
  stage='whatsapp_send';const id=await sendPilot(env,row.phone,text,fetch,diagnostic);
  stage='persist_sent';await update({status:'sent',outbound_id:id});log('info','persist_sent',{saved:true});return json({status:'sent'});
 }catch(e){
  const details=pilotErrorDetails(e);log('error','processing_failed',{failed_stage:stage,...details});
  if(admin&&row){try{const r=await admin.from('sofia_whatsapp_pilot_queue').update({...(stage==='relevance_trigger'&&e?.acceptedJob?e.acceptedJob:{}),status:'review',prompt:null,agent_prompt:null,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');log(r.error||r.data?.length!==1?'warn':'info','mark_review',{saved:!r.error&&r.data?.length===1});}catch{log('warn','mark_review',{saved:false});}}
  return json({status:'review_required',stage, ...details},503);
 }
}
