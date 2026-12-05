import {createClient} from '@supabase/supabase-js';
import {enabled,eligibility,contextMessage,signals,safeReply,trigger,poll,testPhrase,testScore,testIdentity,commercialConfig,commercialError} from './lib/sofia-commercial.mjs';
import {sendPilot} from './lib/whatsapp-pilot.mjs';
export const config={schedule:'* * * * *'};
export default async function(){const env=process.env;const log=data=>console.info('[sofia-commercial-v3]',JSON.stringify(data));log({stage:'worker_config',...commercialConfig(env)});if(!enabled(env)){log({stage:'disabled'});return new Response('disabled');}let admin,row,operation='connect';try{
 admin=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 operation='claim';const c=await admin.rpc('sofia_commercial_claim',{p_phone:env.SOFIA_WHATSAPP_TEST_PHONE});if(c.error)throw c.error;row=c.data?.[0];if(!row){log({stage:'idle'});return new Response('idle');}log({stage:'claimed',status:row.status});
 const update=async v=>{const r=await admin.from('sofia_commercial_queue').update({...v,updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status).select('message_id');if(r.error||r.data?.length!==1)throw Error('claim_lost');row.status=v.status||row.status;};
 // Only the dedicated test Auth account; no production purchase or access changes.
 operation='identity';const m=await testIdentity(admin,env,row);if(!m){log({stage:'identity_blocked'});await update({status:'blocked',prompt:null});return new Response('identity_required');}
 log({stage:'identity_verified'});const s=m.state;
 if(row.status==='starting'){
  // Real customer content is not sent in this release: only narrow predefined test phrases.
  const ev=signals(row.prompt||'');const generic=testPhrase(row.prompt||'');
  if(!ev.length&&!generic){log({stage:'test_phrase_blocked'});await update({status:'blocked',prompt:null});return new Response('test_phrase_required');}
  operation='history';const history=await admin.from('sofia_commercial_queue').select('events').eq('user_id',m.id).eq('phone',row.phone).eq('status','sent').limit(100);if(history.error)throw history.error;const simulatedScore=testScore([...(history.data||[]),{events:ev}]);
  const ctx={cliente_identificado:true,identidade_verificada:true,plano:s.plano,acesso_ativo:s.acesso_ativo,vip_score:simulatedScore,nao_ofertar:s.nao_ofertar,reembolso_aberto:s.reembolso_aberto,atendimento_em_fila:s.atendimento_em_fila,compra_vip_aprovada:s.compra_vip_aprovada,compra_vip_pendente:s.compra_vip_pendente,...eligibility(s),oferta_automatica_permitida:false,checkout_solicitado_permitido:false};
  const prev=await admin.from('sofia_commercial_queue').select('conversation_id').eq('user_id',m.id).eq('phone',row.phone).eq('status','sent').order('updated_at',{ascending:false}).limit(1);if(prev.error)throw prev.error;
  operation='agent_trigger';log({stage:'agent_trigger'});const job=await trigger(env,contextMessage(ctx,row.prompt),prev.data?.[0]?.conversation_id);await update({...job,user_id:m.id,status:'polling',prompt:null,events:ev,test_score:simulatedScore});log({stage:'agent_started'});return new Response('agent_started');
 }
 operation='agent_poll';const d=await poll(env,row);if(!d){await update({status:'polling'});log({stage:'agent_running'});return new Response('agent_running');}
 // Score signals are deterministic; this release does not modify real customer state.
 // Preserve real customer scores during this test. Keep only explicit event names in the isolated queue.
 const recordedEvents=row.events||[];
 operation='validate_reply';log({stage:'agent_json_valid'});const text=safeReply(d,s);await update({status:'sending'});operation='whatsapp_send';log({stage:'whatsapp_send'});const id=await sendPilot(env,row.phone,text);await update({status:'sent',outbound_id:id,events:recordedEvents});log({stage:'sent'});return new Response('sent');
 }catch(e){console.error('[sofia-commercial]',JSON.stringify({stage:'worker_error',operation,status:row?.status||'preflight',...commercialError(e)}));if(admin&&row)await admin.from('sofia_commercial_queue').update({status:'review',prompt:null,events:[],updated_at:new Date().toISOString()}).eq('message_id',row.message_id).eq('status',row.status);return new Response('review_required',{status:503});}};
