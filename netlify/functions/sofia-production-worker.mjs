import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {productionConfig,allowedPhone,localPhone,adminTestPhone,sendProduction,productionError} from './lib/sofia-production.mjs';
import {funnelIdentity,variants,phoneVariants,contactKey,nextState,decideV6,pauseV6} from './lib/sofia-funnel.mjs';
import {memoryContext,relevanceRoute} from './lib/sofia-memory-v6.mjs';
import {sendResendEmail} from './access-email.mjs';
import legacy from './lib/sofia-production-legacy.mjs';
export const config={schedule:'* * * * *'};
const log=x=>console.info('[sofia-production-v6]',JSON.stringify(x));
const response=x=>new Response(x);
async function processOne(db,env){let row,stage='claim';
 try{
 const claim=await db.rpc('sofia_production_claim');if(claim.error)throw claim.error;row=claim.data?.[0];if(!row){log({stage:'idle'});return 'idle';}
 const update=async v=>{const r=await db.from('sofia_production_queue').update({...v,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');if(r.error||r.data?.length!==1)throw Error('claim_lost');row={...row,...v};};
 const active=async()=>{const r=await db.from('sofia_production_control').select('enabled').eq('id',1).single();if(r.error)throw r.error;return r.data?.enabled===true&&allowedPhone(env,row.phone)&&Date.now()-Date.parse(row.received_at)<20*60000;};
 const test=adminTestPhone(env,row.phone),key=contactKey(row.phone);
 if(!await active()){await update({status:'blocked'});return 'blocked';}
 stage='identity';const identity=await funnelIdentity(db,env,row.phone);log({stage:'identity_verified',plan:identity.plan,admin_test:test});
 const paused=async()=>{if(row.topic==='urgent_health')return false;const p=await db.from('sofia_production_pauses').select('paused,reason,updated_at').in('phone',phoneVariants(row.phone)).eq('paused',true);if(p.error)throw p.error;return pauseV6(identity.plan,p.data);};
 if(row.user_id&&row.user_id!==identity.id){await update({status:'blocked'});return 'blocked';}
 // Persist only explicit commercial signals. No admin tests in commercial state; no customer text to Relevance.
 stage='state';let prior={};if(!test){const r=await db.from('sofia_funnel_state').select('signals,score,opt_out,stop_contact').eq('contact_key',key).maybeSingle();if(r.error)throw r.error;prior=r.data||{};}
 let legacyOptOut=false;if(identity.id&&!test){const r=await db.from('sofia_customer_state').select('opt_out').eq('user_id',identity.id).maybeSingle();if(r.error)throw r.error;legacyOptOut=r.data?.opt_out===true;}
 let event=row.commercial_event,topic=row.topic;
 if(test){const h=await db.from('sofia_production_queue').select('commercial_event').eq('contact_key',key).eq('admin_test',true).in('status',['sent','blocked','human']).not('commercial_event','is',null).order('created_at',{ascending:true}).limit(100);if(h.error)throw h.error;for(const x of h.data||[])prior=nextState(prior,x.commercial_event);}
 const history=await db.from('sofia_production_queue').select('topic,reply_kind').eq('contact_key',key).eq('admin_test',test).eq('status','sent').gte('updated_at',new Date(Date.now()-30*60000).toISOString()).order('updated_at',{ascending:false}).limit(8);if(history.error)throw history.error;
 const previous=(history.data||[]).find(x=>!['clarify','other','funnel_yes','thanks','greeting'].includes(x.topic))||history.data?.[0]||{};
 // No automatic checkout for ambiguous affirmative messages.
 const tickets=test?{data:[]}:await db.from('sofia_support_queue').select('id,category').in('phone_digits',variants(row.phone)).eq('status','open');if(tickets.error)throw tickets.error;
 const operationalOpen=(tickets.data||[]).some(x=>['refund','payment'].includes(x.category));
 const permittedEvent=['opt_out','offer_declined','stop_contact','opt_in'].includes(event)||['basic','prospect'].includes(identity.plan)?event:null;
 const state=nextState(prior,permittedEvent);if(!test&&permittedEvent){
 if(['opt_out','offer_declined','stop_contact'].includes(permittedEvent)){const r=await db.rpc('sofia_funnel_opt_out',{p_phone:row.phone,p_stop:permittedEvent==='stop_contact'});if(r.error)throw r.error;}
 else if(permittedEvent==='opt_in'){const r=await db.from('sofia_funnel_state').update({opt_out:false,signals:[],score:0,updated_at:new Date().toISOString()}).eq('contact_key',key).eq('stop_contact',false);if(r.error)throw r.error;}
 else if(!state.opt_out){const r=await db.from('sofia_funnel_state').upsert({contact_key:key,signals:state.signals,score:state.score,updated_at:new Date().toISOString()},{onConflict:'contact_key'});if(r.error)throw r.error;}
 }
 if(legacyOptOut)state.opt_out=true;
 if(state.stop_contact||event==='stop_contact'){await update({status:'blocked',admin_test:test});return 'blocked';}
 if(await paused()){log({stage:'explicit_or_recent_vip_pause'});await update({status:'human',admin_test:test});return 'human';}
 // A ticket is not a pause. Deduplicate administrative work by open category.
 const register=async category=>{
  if(test)return null;
  const actual=category==='urgent'?'other':category;
  const existing=category==='urgent'?null:(tickets.data||[]).find(t=>t.category===actual);
  if(existing)return existing.id;
  const conversation_id=(category==='urgent'?'urgent-':'prod-')+createHash('sha256').update(row.message_id).digest('hex');
  const r=await db.from('sofia_support_queue').upsert({user_id:identity.id,phone_digits:localPhone(row.phone),conversation_id,category:actual},{onConflict:'phone_digits,conversation_id,category',ignoreDuplicates:true}).select('id').maybeSingle();if(r.error)throw r.error;
  log({stage:'ticket_registered',category,plan:identity.plan});return r.data?.id||null;
 };
 const [count,offer]=await Promise.all([db.from('sofia_production_queue').select('message_id',{count:'exact',head:true}).eq('contact_key',key).eq('status','sent').eq('reply_kind','courtesy').eq('admin_test',test),db.from('sofia_production_queue').select('message_id').eq('contact_key',key).eq('status','sent').in('reply_kind',['offer','checkout']).eq('admin_test',test).gte('updated_at',new Date(Date.now()-7*86400000).toISOString()).limit(1)]);if(count.error||offer.error)throw count.error||offer.error;
 const input={previous,operationalOpen,plan:identity.plan,topic,category:row.category,event,state,used:count.count||0,recentOffer:!!offer.data?.length,sales:env.SOFIA_PRODUCTION_SALES_ENABLED==='true',test};
 // Adapt to recent labels and aggregated FAQ frequencies; failure leaves the fixed route intact.
 if(topic==='clarify'&&!test&&!operationalOpen&&!event&&!state.opt_out){
  try{const stats=await db.rpc('sofia_v6_faq_stats');if(!stats.error){const context=memoryContext(history.data||[],stats.data||[]);const selected=await relevanceRoute(env,context);if(selected!=='clarify'){input.topic=selected;input.category=null;log({stage:'memory_route',topic:selected});}}}catch{log({stage:'memory_fallback'});}
 }
 const choice=decideV6(input);log({stage:'route',plan:identity.plan,reply_kind:choice.kind,score:test?null:state.score,courtesy_used:input.used,admin_test:test});
 if(choice.kind==='silent'){await update({status:'blocked',admin_test:test});return 'blocked';}
 if(choice.kind==='human'){
  if(identity.plan!=='premium')throw Error('non_vip_handoff');
  await register('vip_human');
  choice.kind='vip_handoff';choice.text='Registrei seu pedido de atendimento humano VIP no painel da equipe. Enquanto isso, posso continuar ajudando por aqui. Não envie senhas ou dados de pagamento.';
 }
 let urgentTicket=null;if(choice.operational){try{const ticket=await register(choice.operational);if(choice.operational==='urgent')urgentTicket=ticket;}catch(e){log({stage:'ticket_failed',...productionError(e)});if(choice.operational!=='urgent')choice.text=choice.operational==='refund'?'Não consegui registrar seu pedido de reembolso agora. Tente novamente ou use o suporte informado no comprovante da compra. Não envie senhas ou dados bancários.':'Não consegui registrar a conferência agora. Não pague novamente. '+choice.text.replace('sua solicitação ficará registrada para conferência administrativa.','tente novamente ou use o suporte da confirmação da compra.');}}
 // V5 invoked Relevance for approved topics but sent only the fixed backend text.
 // V6 sends that controlled response directly, including old polling rows; no raw chat to AI.
 stage='recheck';if(!await active()){await update({status:'blocked'});return 'blocked';}if(await paused()){await update({status:'human'});return 'human';}const re=await funnelIdentity(db,env,row.phone);if(re.id!==identity.id||re.plan!==identity.plan){await update({status:'blocked'});return 'blocked';}
 await update({status:'sending',user_id:identity.id,reply_kind:choice.kind,plan_at_send:identity.plan,admin_test:test,commercial_event:event||null});stage='send';if(!await active()){await update({status:'blocked'});return 'blocked';}if(await paused()){await update({status:'human'});return 'human';}
 if(!test){const stop=await db.from('sofia_funnel_state').select('opt_out,stop_contact').eq('contact_key',key).maybeSingle();if(stop.error)throw stop.error;if(stop.data?.stop_contact||(stop.data?.opt_out&&(['offer','checkout','commercial','limit'].includes(choice.kind)||choice.text.includes('conhecer o plano VIP')))){await update({status:'blocked'});return 'blocked';}}
 const outbound=await sendProduction(env,row.phone,(test?'[Teste administrativo] ':'')+choice.text.replace(/^\[Teste administrativo\] /,''),fetch,log);await update({status:'sent',outbound_id:outbound});log({stage:'sent',plan:identity.plan,reply_kind:choice.kind});
 if(urgentTicket){try{const recipients=(env.ADMIN_EMAILS||'').split(',').map(x=>x.trim()).filter(x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));for(const to of recipients){await sendResendEmail({to,emailMessage:{subject:'DigitalCo — URGENTE: atendimento Sofia',text:'Possível emergência relatada. Chamado '+urgentTicket+'. Consulte o painel. A Sofia orientou buscar atendimento de emergência sem aguardar.',html:'<p>Possível emergência relatada. Consulte o painel administrativo imediatamente.</p>'},idempotencyKey:'sofia-urgent-'+urgentTicket+'-'+Buffer.from(to).toString('base64url')});}if(recipients.length)await db.from('sofia_support_queue').update({notified_at:new Date().toISOString()}).eq('id',urgentTicket);log({stage:'urgent_notification',recipients:recipients.length});}catch{log({stage:'urgent_notification_failed'});}}
 return 'sent';
 }catch(e){log({stage:'review',operation:stage,...productionError(e)});if(row)try{await db.from('sofia_production_queue').update({status:'review',updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status);}catch{}return 'review';}
}
export default async function(){const env=process.env;if(env.SOFIA_PRODUCTION_FUNNEL_ENABLED!=='true')return legacy();const cfg=productionConfig(env);log({stage:'config',ready:cfg.ready,all:cfg.all,sales:env.SOFIA_PRODUCTION_SALES_ENABLED==='true'});if(!cfg.ready)return response('disabled');const db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});const start=Date.now(),results=[];for(let i=0;i<5&&Date.now()-start<12000;i++){const r=await processOne(db,env);results.push(r);if(r==='idle')break;}return response(results.join(','));}
