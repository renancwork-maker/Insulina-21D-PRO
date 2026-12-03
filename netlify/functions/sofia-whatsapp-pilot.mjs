import {createClient} from '@supabase/supabase-js';
import {pilotOn,safeEqual,startJob,pollJob,sendPilot} from './lib/whatsapp-pilot.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
// Manual, server-authenticated diagnostic. No schedule or automatic production traffic.
export default async function handler(req){const env=process.env;if(req.method!=='POST')return json({status:'method_not_allowed'},405);if(!env.SOFIA_API_SECRET||!safeEqual(req.headers.get('authorization'),'Bearer '+env.SOFIA_API_SECRET))return json({status:'unauthorized'},401);if(!pilotOn(env))return json({status:'pilot_disabled'});let admin,row;
 try{admin=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});const r=await admin.rpc('sofia_claim_whatsapp_pilot',{p_phone:env.SOFIA_WHATSAPP_TEST_PHONE});if(r.error)throw r.error;row=r.data?.[0];if(!row)return json({status:'idle_or_busy'});
 const update=async values=>{const r=await admin.from('sofia_whatsapp_pilot_queue').update({...values,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');if(r.error||r.data?.length!==1)throw Error('claim_lost');};
 if(row.status==='starting'){
 const prev=await admin.from('sofia_whatsapp_pilot_queue').select('conversation_id').eq('phone',row.phone).eq('status','sent').not('conversation_id','is',null).order('updated_at',{ascending:false}).limit(1);if(prev.error)throw prev.error;
 const job=await startJob(env,row,prev.data?.[0]?.conversation_id);await update({...job,status:'polling',prompt:null});return json({status:'agent_started'});
 }
 const text=await pollJob(env,row);if(text===null){await update({status:'polling'});return json({status:'agent_running'});}
 // Never resend on ambiguous send failure. A manual check is required instead.
 await update({status:'sending',agent_prompt:null});row.status='sending';const id=await sendPilot(env,row.phone,text);await update({status:'sent',outbound_id:id});return json({status:'sent'});
 }catch(e){if(admin&&row){try{await admin.from('sofia_whatsapp_pilot_queue').update({status:'review',prompt:null,agent_prompt:null,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status);}catch{}}console.error('[sofia-whatsapp-pilot] processing_failed');return json({status:'review_required'},503);}}
