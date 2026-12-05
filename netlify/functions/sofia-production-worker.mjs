import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {productionConfig,allowedPhone,localPhone,adminTestPhone,approved,sendProduction,contextMessage,trigger,poll,productionError} from './lib/sofia-production.mjs';
import {funnelIdentity,variants,phoneVariants,contactKey,nextState,decide} from './lib/sofia-funnel.mjs';
import legacy from './lib/sofia-production-legacy.mjs';
export const config={schedule:'* * * * *'};
const log=x=>console.info('[sofia-production-v5]',JSON.stringify(x));
const response=x=>new Response(x);
async function processOne(db,env){let row,stage='claim';
 try{
 const claim=await db.rpc('sofia_production_claim');if(claim.error)throw claim.error;row=claim.data?.[0];if(!row){log({stage:'idle'});return 'idle';}
 const update=async v=>{const r=await db.from('sofia_production_queue').update({...v,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');if(r.error||r.data?.length!==1)throw Error('claim_lost');row={...row,...v};};
 const active=async()=>{const r=await db.from('sofia_production_control').select('enabled').eq('id',1).single();if(r.error)throw r.error;return r.data?.enabled===true&&allowedPhone(env,row.phone)&&Date.now()-Date.parse(row.received_at)<20*60000;};
 const paused=async()=>{const p=await db.from('sofia_production_pauses').select('paused').in('phone',phoneVariants(row.phone)).eq('paused',true).limit(1);if(p.error)throw p.error;return !!p.data?.length;};
 const openTicket=async()=>{const t=await db.from('sofia_support_queue').select('id').in('phone_digits',variants(row.phone)).eq('status','open').limit(1);if(t.error)throw t.error;return !!t.data?.length;};
 const test=adminTestPhone(env,row.phone),key=contactKey(row.phone);
 if(!await active()){await update({status:'blocked'});return 'blocked';}
 stage='identity';const identity=await funnelIdentity(db,env,row.phone);log({stage:'identity_verified',plan:identity.plan,admin_test:test});
 if(row.user_id&&row.user_id!==identity.id){await update({status:'blocked'});return 'blocked';}
 // Persist only explicit commercial signals. No admin tests in commercial state; no customer text to Relevance.
 stage='state';let prior={};if(!test){const r=await db.from('sofia_funnel_state').select('signals,score,opt_out,stop_contact').eq('contact_key',key).maybeSingle();if(r.error)throw r.error;prior=r.data||{};}
 let legacyOptOut=false;if(identity.id&&!test){const r=await db.from('sofia_customer_state').select('opt_out').eq('user_id',identity.id).maybeSingle();if(r.error)throw r.error;legacyOptOut=r.data?.opt_out===true;}
 let event=row.commercial_event,topic=row.topic;
 if(test){const h=await db.from('sofia_production_queue').select('commercial_event').eq('contact_key',key).eq('admin_test',true).in('status',['sent','blocked','human']).not('commercial_event','is',null).order('created_at',{ascending:true}).limit(100);if(h.error)throw h.error;for(const x of h.data||[])prior=nextState(prior,x.commercial_event);}
 if(topic==='funnel_yes'&&['basic','prospect'].includes(identity.plan)){const p=await db.from('sofia_production_queue').select('reply_kind').eq('contact_key',key).eq('admin_test',test).eq('status','sent').gte('updated_at',new Date(Date.now()-30*60000).toISOString()).order('updated_at',{ascending:false}).limit(1);if(p.error)throw p.error;const kind=p.data?.[0]?.reply_kind;if(kind==='commercial'||kind==='limit'){topic='vip_info';event=kind==='commercial'?'checkout_requested':'vip_benefits';}}
 const permittedEvent=['opt_out','offer_declined','stop_contact','opt_in'].includes(event)||['basic','prospect'].includes(identity.plan)?event:null;
 const state=nextState(prior,permittedEvent);if(!test&&permittedEvent){
 if(['opt_out','offer_declined','stop_contact'].includes(permittedEvent)){const r=await db.rpc('sofia_funnel_opt_out',{p_phone:row.phone,p_stop:permittedEvent==='stop_contact'});if(r.error)throw r.error;}
 else if(permittedEvent==='opt_in'){const r=await db.from('sofia_funnel_state').update({opt_out:false,signals:[],score:0,updated_at:new Date().toISOString()}).eq('contact_key',key).eq('stop_contact',false);if(r.error)throw r.error;}
 else if(!state.opt_out){const r=await db.from('sofia_funnel_state').upsert({contact_key:key,signals:state.signals,score:state.score,updated_at:new Date().toISOString()},{onConflict:'contact_key'});if(r.error)throw r.error;}
 }
 if(legacyOptOut)state.opt_out=true;
 if(state.stop_contact||event==='stop_contact'){await update({status:'blocked',admin_test:test});return 'blocked';}
 if(await paused()||await openTicket()){log({stage:'paused_or_ticket'});await update({status:'human',admin_test:test});return 'human';}
 const handoff=async category=>{if(!test){const r=await db.from('sofia_support_queue').upsert({user_id:identity.id,phone_digits:localPhone(row.phone),conversation_id:'prod-'+createHash('sha256').update(row.message_id).digest('hex'),category},{onConflict:'phone_digits,conversation_id,category',ignoreDuplicates:true});if(r.error)throw r.error;}
  if(!await active()||await paused()){await update({status:'human',user_id:identity.id,admin_test:test});return 'human';}
  const ack=(test?'[Teste administrativo] ':'')+(category==='refund'?'Sou a Sofia, assistente virtual DigitalCo. Registrei sua solicitação de reembolso para a equipe. Não é necessário comprar outro plano.':'Sou a Sofia, assistente virtual DigitalCo. Encaminhei sua dúvida para a equipe humana. Continue por aqui. Não envie senhas ou dados de pagamento.');
  await update({status:'sending',user_id:identity.id,plan_at_send:identity.plan,reply_kind:'handoff',admin_test:test});stage='handoff_ack';if(!await active()||await paused()){await update({status:'human'});return 'human';}
  const outbound=await sendProduction(env,row.phone,ack,fetch,log);await update({status:'human',outbound_id:outbound});return 'human';};
 const [count,offer]=await Promise.all([db.from('sofia_production_queue').select('message_id',{count:'exact',head:true}).eq('contact_key',key).eq('status','sent').eq('reply_kind','courtesy').eq('admin_test',test),db.from('sofia_production_queue').select('message_id').eq('contact_key',key).eq('status','sent').in('reply_kind',['offer','checkout']).eq('admin_test',test).gte('updated_at',new Date(Date.now()-7*86400000).toISOString()).limit(1)]);if(count.error||offer.error)throw count.error||offer.error;
 const input={plan:identity.plan,topic,category:row.category,event,state,used:count.count||0,recentOffer:!!offer.data?.length,sales:env.SOFIA_PRODUCTION_SALES_ENABLED==='true',test};
 const choice=decide(input);log({stage:'route',plan:identity.plan,reply_kind:choice.kind,score:test?null:state.score,courtesy_used:input.used,admin_test:test});
 if(choice.kind==='human')return await handoff(choice.category);
 if(choice.kind==='silent'){await update({status:'blocked',admin_test:test});return 'blocked';}
 // Relevance remains for verified, approved support topics; sales and limits are server policy.
 const useAgent=!!identity.id&&['essential','vip'].includes(choice.kind)&&!!approved[row.topic]&&!event;
 if(useAgent&&row.status==='starting'){
  stage='history';const prev=await db.from('sofia_production_queue').select('conversation_id').eq('user_id',identity.id).eq('contact_key',key).eq('status','sent').eq('plan_at_send',identity.plan).not('conversation_id','is',null).order('created_at',{ascending:false}).limit(1);if(prev.error)throw prev.error;
  const ctx={cliente_identificado:true,identidade_verificada:true,plano:identity.plan,acesso_ativo:true,vip_score:0,nao_ofertar:true,ultima_oferta:null,reembolso_aberto:false,atendimento_em_fila:false,compra_vip_aprovada:identity.plan==='premium',oferta_automatica_permitida:false,checkout_solicitado_permitido:false};
  stage='trigger';const job=await trigger(env,contextMessage(ctx,'Tema de suporte identificado pelo backend: '+row.topic+'. Responda somente sobre este tema, sem ofertas. Canal de suporte: este WhatsApp.'),prev.data?.[0]?.conversation_id);await update({...job,user_id:identity.id,status:'polling',admin_test:test});log({stage:'agent_started'});return 'agent_started';
 }
 if(row.status==='checking'&&row.job_id){stage='poll';const d=await poll(env,row);if(!d){await update({status:'polling'});return 'polling';}log({stage:'agent_json_valid'});if(d.encaminhar_equipe&&choice.kind==='vip')return await handoff('vip_human');}
 stage='recheck';if(!await active()||await paused()||await openTicket()){await update({status:'human'});return 'human';}const re=await funnelIdentity(db,env,row.phone);if(re.id!==identity.id||re.plan!==identity.plan){await update({status:'blocked'});return 'blocked';}
 await update({status:'sending',user_id:identity.id,reply_kind:choice.kind,plan_at_send:identity.plan,admin_test:test,commercial_event:event||null});stage='send';if(!await active()||await paused()||await openTicket()){await update({status:'human'});return 'human';}
 if(!test){const stop=await db.from('sofia_funnel_state').select('opt_out,stop_contact').eq('contact_key',key).maybeSingle();if(stop.error)throw stop.error;if(stop.data?.stop_contact||(stop.data?.opt_out&&(['offer','checkout','commercial','limit'].includes(choice.kind)||choice.text.includes('conhecer o plano VIP')))){await update({status:'blocked'});return 'blocked';}}
 const outbound=await sendProduction(env,row.phone,choice.text,fetch,log);await update({status:'sent',outbound_id:outbound});log({stage:'sent',plan:identity.plan,reply_kind:choice.kind});return 'sent';
 }catch(e){log({stage:'review',operation:stage,...productionError(e)});if(row)try{await db.from('sofia_production_queue').update({status:'review',updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status);}catch{}return 'review';}
}
export default async function(){const env=process.env;if(env.SOFIA_PRODUCTION_FUNNEL_ENABLED!=='true')return legacy();const cfg=productionConfig(env);log({stage:'config',ready:cfg.ready,all:cfg.all,sales:env.SOFIA_PRODUCTION_SALES_ENABLED==='true'});if(!cfg.ready)return response('disabled');const db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});const start=Date.now(),results=[];for(let i=0;i<5&&Date.now()-start<12000;i++){const r=await processOne(db,env);results.push(r);if(['idle','polling','agent_started','review'].includes(r))break;}return response(results.join(','));}
