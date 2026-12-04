import {createClient} from '@supabase/supabase-js';
import {lookup,stateFor,phoneDigits} from './lib/sofia.mjs';
import {enabled,eligibility,contextMessage,signals,safeReply,trigger,poll,testPhrase,testScore} from './lib/sofia-commercial.mjs';
import {sendPilot} from './lib/whatsapp-pilot.mjs';
export const config={schedule:'* * * * *'};
export default async function(){const env=process.env;if(!enabled(env))return new Response('disabled');let admin,row;try{
 admin=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 const c=await admin.rpc('sofia_commercial_claim',{p_phone:env.SOFIA_WHATSAPP_TEST_PHONE});if(c.error)throw c.error;row=c.data?.[0];if(!row)return new Response('idle');
 const update=async v=>{const r=await admin.from('sofia_commercial_queue').update({...v,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');if(r.error||r.data?.length!==1)throw Error('claim_lost');row.status=v.status||row.status;};
 // Exact verified phone mapping only. Never select a customer from model output or typed identifiers.
 const sender={phone:phoneDigits(row.phone)};const m=await lookup(admin,sender);if(!m.profile||m.profile.id!==env.SOFIA_COMMERCIAL_TEST_USER_ID){await update({status:'blocked',prompt:null});return new Response('identity_required');}
 const s=await stateFor(admin,m.profile,sender);if(s.plano!=='basic'||!s.acesso_ativo||s.atendimento_em_fila||s.reembolso_aberto||(row.user_id&&row.user_id!==m.profile.id)){await update({status:'blocked',prompt:null});return new Response('not_eligible');}
 if(row.status==='starting'){
  // Real customer content is not sent in this release: only narrow predefined test phrases.
  const ev=signals(row.prompt||'');const generic=testPhrase(row.prompt||'');
  if(!ev.length&&!generic){await update({status:'blocked',prompt:null});return new Response('test_phrase_required');}
  const history=await admin.from('sofia_commercial_queue').select('events').eq('user_id',m.profile.id).eq('phone',row.phone).eq('status','sent').limit(100);if(history.error)throw history.error;const simulatedScore=testScore([...(history.data||[]),{events:ev}]);
  const ctx={cliente_identificado:true,identidade_verificada:true,plano:s.plano,acesso_ativo:s.acesso_ativo,vip_score:simulatedScore,nao_ofertar:s.nao_ofertar,reembolso_aberto:s.reembolso_aberto,atendimento_em_fila:s.atendimento_em_fila,compra_vip_aprovada:s.compra_vip_aprovada,compra_vip_pendente:s.compra_vip_pendente,...eligibility(s),oferta_automatica_permitida:false,checkout_solicitado_permitido:false};
  const prev=await admin.from('sofia_commercial_queue').select('conversation_id').eq('user_id',m.profile.id).eq('phone',row.phone).eq('status','sent').order('updated_at',{ascending:false}).limit(1);if(prev.error)throw prev.error;
  const job=await trigger(env,contextMessage(ctx,row.prompt),prev.data?.[0]?.conversation_id);await update({...job,user_id:m.profile.id,status:'polling',prompt:null,events:ev,test_score:simulatedScore});return new Response('agent_started');
 }
 const d=await poll(env,row);if(!d){await update({status:'polling'});return new Response('agent_running');}
 // Score signals are deterministic; this release does not modify real customer state.
 // Preserve real customer scores during this test. Keep only explicit event names in the isolated queue.
 const recordedEvents=row.events||[];
 const text=safeReply(d,s);await update({status:'sending'});const id=await sendPilot(env,row.phone,text);await update({status:'sent',outbound_id:id,events:recordedEvents});return new Response('sent');
 }catch(e){console.error('[sofia-commercial]',JSON.stringify({stage:row?.status||'preflight',code:/^upstream_\d{3}$/.test(e?.message)?e.message:'review_required'}));if(admin&&row)await admin.from('sofia_commercial_queue').update({status:'review',prompt:null,events:[],updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status);return new Response('review_required',{status:503});}};
