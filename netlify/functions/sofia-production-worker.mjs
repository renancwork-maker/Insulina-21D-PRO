import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {productionConfig,allowedPhone,localPhone,productionIdentity,adminTestPhone,ADMIN_TEST_PHONES,approved,finalReply,sendProduction,contextMessage,trigger,poll,productionError} from './lib/sofia-production.mjs';
export const config={schedule:'* * * * *'};
const log=x=>console.info('[sofia-production-v4.3]',JSON.stringify(x));
const response=x=>new Response(x);
export default async function(){const env=process.env,cfg=productionConfig(env);log({stage:'config',enabled:cfg.enabled,ids:cfg.ids,agent:cfg.agent,credentials:cfg.credentials,ready:cfg.ready,all:cfg.all});if(!cfg.ready)return response('disabled');let db,row,stage='connect';
 try{db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});stage='claim';const claim=await db.rpc('sofia_production_claim');if(claim.error)throw claim.error;row=claim.data?.[0];if(!row){log({stage:'idle'});return response('idle');}
 const update=async v=>{const r=await db.from('sofia_production_queue').update({...v,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');if(r.error||r.data?.length!==1)throw Error('claim_lost');row={...row,...v};};
 const active=async()=>{const r=await db.from('sofia_production_control').select('enabled').eq('id',1).single();if(r.error)throw r.error;return r.data?.enabled===true&&allowedPhone(env,row.phone)&&Date.now()-Date.parse(row.received_at)<20*60000;};
 const paused=async()=>{const phones=adminTestPhone(env,row.phone)?ADMIN_TEST_PHONES:[row.phone];const p=await db.from('sofia_production_pauses').select('paused').in('phone',phones).eq('paused',true).limit(1);if(p.error)throw p.error;return !!p.data?.length;};
 const openTicket=async()=>{const t=await db.from('sofia_support_queue').select('id').eq('phone_digits',localPhone(row.phone)).eq('status','open').limit(1);if(t.error)throw t.error;return !!t.data?.length;};
 const isTest=adminTestPhone(env,row.phone);
 const handoff=async(category,userId)=>{if(isTest){await update({status:'human',user_id:userId||null});log({stage:'admin_test_handoff',category});return response('admin_test_handoff');}const exists=await openTicket();if(exists){await update({status:'human',user_id:userId||null});return response('human');}
  const r=await db.from('sofia_support_queue').upsert({user_id:userId||null,phone_digits:localPhone(row.phone),conversation_id:'prod-'+createHash('sha256').update(row.message_id).digest('hex'),category},{onConflict:'phone_digits,conversation_id,category',ignoreDuplicates:true});if(r.error)throw r.error;
  log({stage:'human_queue',category});if(!await active()||await paused()){await update({status:'human',user_id:userId||null});return response('human');}
  await update({status:'sending',user_id:userId||null});stage='handoff_ack';if(!await active()||await paused()){await update({status:'human'});return response('human');}
  const ack=category==='refund'?'Olá! Sou a Sofia, assistente virtual da DigitalCo. Registrei sua solicitação para a equipe. O atendimento continuará por aqui, sem necessidade de contratar outro plano.':'Olá! Sou a Sofia, assistente virtual da DigitalCo. Registrei seu atendimento para nossa equipe humana. Continue por aqui, neste WhatsApp.';
  const outbound=await sendProduction(env,row.phone,ack,fetch,log);await update({status:'human',outbound_id:outbound});return response('human');};
 if(!await active()){log({stage:'blocked_inactive'});await update({status:'blocked'});return response('blocked');}if(await paused()||await openTicket()){log({stage:'paused_or_ticket'});await update({status:'human'});return response('human');}
 stage='identity';const identity=await productionIdentity(db,env,row.phone);if(!identity||row.user_id&&row.user_id!==identity.id){log({stage:'identity_unverified',admin_test:isTest});return await handoff(row.category==='refund'?'refund':'other',null);}
 log({stage:'identity_verified',admin_test:identity.test===true});if(identity.plan!=='basic')return await handoff(row.category==='refund'?'refund':'vip_human',identity.id);
 // Exact, non-sensitive commercial signals only; never unlock offers or checkout. Opt-out is recorded even without an automated offer.
 if(row.status==='starting'&&row.commercial_event&&!identity.test){stage='event';const ev=await db.rpc('sofia_record_event',{p_user_id:identity.id,p_conversation_id:'prod-'+identity.id,p_event:row.commercial_event});if(ev.error)throw ev.error;}
 if(row.category||!approved[row.topic])return await handoff(row.category||'other',identity.id);
 if(row.status==='starting'){
  stage='history';const prev=await db.from('sofia_production_queue').select('conversation_id').eq('user_id',identity.id).eq('phone',row.phone).eq('status','sent').not('conversation_id','is',null).order('created_at',{ascending:false}).limit(1);if(prev.error)throw prev.error;
  const ctx={cliente_identificado:true,identidade_verificada:true,plano:'basic',acesso_ativo:true,vip_score:0,nao_ofertar:true,ultima_oferta:null,dias_desde_ultima_oferta:null,reembolso_aberto:false,atendimento_em_fila:false,compra_vip_aprovada:false,compra_vip_pendente:null,oferta_automatica_permitida:false,checkout_solicitado_permitido:false};
  stage='trigger';const job=await trigger(env,contextMessage(ctx,'Tema de suporte identificado pelo backend: '+row.topic+'. Responda somente sobre este tema, sem ofertas. Canal de suporte: este WhatsApp.'),prev.data?.[0]?.conversation_id);await update({...job,user_id:identity.id,status:'polling'});log({stage:'agent_started'});return response('agent_started');
 }
 stage='poll';const d=await poll(env,row);if(!d){log({stage:'polling'});await update({status:'polling'});return response('polling');}log({stage:'agent_json_valid'});const text=finalReply(row.topic,d);if(!text)return await handoff('other',identity.id);
 stage='recheck';if(!await active()||await paused()||await openTicket()){await update({status:'human'});return response('human');}const re=await productionIdentity(db,env,row.phone);if(!re||re.id!==identity.id||re.plan!=='basic'){await update({status:'blocked'});return response('blocked');}
 await update({status:'sending'});stage='send';if(!await active()||await paused()||await openTicket()){await update({status:'human'});return response('human');}const outbound=await sendProduction(env,row.phone,text,fetch,log);await update({status:'sent',outbound_id:outbound});log({stage:'sent'});return response('sent');
 }catch(e){log({stage:'review',operation:stage,...productionError(e)});if(db&&row)try{await db.from('sofia_production_queue').update({status:'review',updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status);}catch{}return new Response('review',{status:503});}
}
