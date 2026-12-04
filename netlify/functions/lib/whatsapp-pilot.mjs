import { createHmac,timingSafeEqual } from 'node:crypto';
export const pilotOn=env=>env.SOFIA_WHATSAPP_PILOT_ENABLED==='true'&&/^\d{10,15}$/.test(env.SOFIA_WHATSAPP_TEST_PHONE||'')&&env.WHATSAPP_PHONE_NUMBER_ID==='1530233966836868'&&env.WHATSAPP_BUSINESS_ACCOUNT_ID==='1725631979189967';
// Diagnose the Brazilian legacy representation without authorizing it.
export function pilotPhoneVariant(from, configured){
 if(typeof from!=='string'||typeof configured!=='string')return false;
 if(!/^\d{10,15}$/.test(from)||!/^\d{10,15}$/.test(configured))return false;
 if(from===configured)return true;
 const legacy=n=>/^55[1-9]{2}9[6-9]\d{7}$/.test(n)?n.slice(0,4)+n.slice(5):null;
 return legacy(from)===configured||legacy(configured)===from;
}
export function pilotMessages(payload,env,diagnostic=()=>{}){
 const enabled=env.SOFIA_WHATSAPP_PILOT_ENABLED==='true';
 const phoneConfigured=/^\d{10,15}$/.test(env.SOFIA_WHATSAPP_TEST_PHONE||'');
 const testIds=env.WHATSAPP_PHONE_NUMBER_ID==='1530233966836868'&&env.WHATSAPP_BUSINESS_ACCOUNT_ID==='1725631979189967';
 diagnostic({stage:'pilot_config',pilot_enabled:enabled,phone_configured:phoneConfigured,test_ids_match:testIds});
 if(!pilotOn(env)||payload?.object!=='whatsapp_business_account')return [];
 const rows=[];
 for(const e of payload.entry||[]){if(String(e.id)!==env.WHATSAPP_BUSINESS_ACCOUNT_ID)continue;
 for(const c of e.changes||[]){const v=c.value;if(c.field!=='messages'||String(v?.metadata?.phone_number_id)!==env.WHATSAPP_PHONE_NUMBER_ID)continue;
 for(const m of v.messages||[]){
 const phone_match=m.from===env.SOFIA_WHATSAPP_TEST_PHONE;
 const phone_variant_match=!phone_match&&pilotPhoneVariant(m.from,env.SOFIA_WHATSAPP_TEST_PHONE);
 const message_type_valid=m.type==='text';
 const id_valid=typeof m.id==='string'&&m.id.length>0&&m.id.length<=512;
 const text=typeof m.text?.body==='string'?m.text.body.trim():'';
 const ts=Number(m.timestamp)*1000,now=Date.now();
 const timestamp_valid=Number.isFinite(ts)&&ts>=now-600000&&ts<=now+60000;
 const text_valid=text.length>0&&text.length<=1000;
 const prefix_match=/^TESTE SOFIA(?:\s|$)/i.test(text);
 const eligible=phone_match&&message_type_valid&&id_valid&&timestamp_valid&&text_valid&&prefix_match;
 diagnostic({stage:'pilot_filter',phone_match,phone_variant_match,message_type_valid,id_valid,timestamp_valid,text_valid,prefix_match,eligible});
 if(!eligible)continue;
 // Exact allowlist only; no automatic authorization of alternate numbers.
 rows.push({message_id:m.id,phone:env.SOFIA_WHATSAPP_TEST_PHONE,prompt:text.slice(0,1000)});
 }}}return rows;
}
export const safeEqual=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length>0&&x.length===y.length&&timingSafeEqual(x,y)};
export function relevanceConfig(env){
 let u;try{u=new URL(env.RELEVANCE_API_URL||'');}catch{throw Error('invalid_relevance_url');}if(u.protocol!=='https:'||u.hostname!=='api-bcbe5a.stack.tryrelevance.com'||u.pathname!=='/latest/agents/trigger'||u.username||u.password||u.search||u.hash)throw Error('invalid_relevance_url');
 if(!env.RELEVANCE_API_KEY||!env.RELEVANCE_AGENT_ID)throw Error('missing_relevance_config');
 return {base:u.origin+'/latest',trigger:u.href,headers:{Authorization:env.RELEVANCE_API_KEY,'Content-Type':'application/json'}};
}
const idOk=x=>typeof x==='string'&&/^[\w-]{1,160}$/.test(x);
// Fixed allowlist: never expose raw error messages, bodies, URLs, tokens or IDs.
const knownErrors=new Set(['invalid_relevance_url','missing_relevance_config','invalid_conversation','unknown_job_response','invalid_job','unknown_poll_response','agent_failed','reply_not_correlated','unsafe_or_unknown_reply','pilot_not_configured','unknown_send_response','claim_lost','upstream_network','upstream_timeout','upstream_invalid_json']);
export function pilotErrorDetails(e){
 const message=typeof e?.message==='string'?e.message:'';
 const http=/^upstream_([1-5][0-9]{2})$/.exec(message);
 if(http)return {error_code:'upstream_http',http_status:Number(http[1])};
 if(knownErrors.has(message))return {error_code:message};
 const code=typeof e?.code==='string'?e.code:'';
 if(/^(?:[0-9]{2}[0-9A-Z]{3}|PGRST[0-9]{3})$/.test(code))return {error_code:'database_error',database_code:code};
 return {error_code:'unexpected_error'};
}
async function api(fetcher,url,options,operation,diagnostic){
 let r;try{r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});}catch(e){throw Error(e?.name==='TimeoutError'||e?.name==='AbortError'?'upstream_timeout':'upstream_network');}
 diagnostic({stage:'upstream_response',operation,http_status:r.status});
 if(!r.ok){
  if(operation==='whatsapp_send'){
   let e;try{e=(await r.json())?.error;}catch{}
   const numeric=v=>Number.isSafeInteger(v)&&v>=0?v:null;
   diagnostic({stage:'whatsapp_error',meta_code:numeric(e?.code),meta_subcode:numeric(e?.error_subcode)});
  }
  throw Error('upstream_'+r.status);
 }
 try{return await r.json();}catch{throw Error('upstream_invalid_json');}
}
export async function startJob(env,row,conversation,fetcher=fetch,diagnostic=()=>{}){const c=relevanceConfig(env);const content='[TESTE INTERNO DIGITALCO. Responda como Sofia, sem usar ferramentas, sem ofertas, links ou dados de clientes. Responda em português em até 3 frases. Não afirme ser humana.]\n'+row.prompt;
 const body={agent_id:env.RELEVANCE_AGENT_ID,message:{role:'user',content}};if(conversation){if(!idOk(conversation))throw Error('invalid_conversation');body.conversation_id=conversation;}
 const result=await api(fetcher,c.trigger,{method:'POST',headers:c.headers,body:JSON.stringify(body)},'relevance_trigger',diagnostic);
 const job=result?.job_info;
 const nested=job?.conversation_id,top=result?.conversation_id;
 const candidates=[nested,top].filter(x=>x!==null&&x!==undefined&&x!=='');
 const resolved=candidates[0];
 const conflict=candidates.some(x=>x!==resolved)||!!(conversation&&resolved&&conversation!==resolved);
 const validJob=idOk(job?.studio_id)&&idOk(job?.job_id);
 diagnostic({stage:'trigger_response_shape',job_info_present:!!job,studio_id_valid:idOk(job?.studio_id),job_id_valid:idOk(job?.job_id),conversation_id_valid:idOk(resolved)&&!conflict,nested_conversation_valid:idOk(nested),top_conversation_valid:idOk(top),conversation_conflict:conflict});
 if(!validJob)throw Error('unknown_job_response');
 // Preserve acknowledged job even if the conversation cannot be resolved; never retrigger automatically.
 if(!idOk(resolved)||conflict){const e=Error('unknown_job_response');e.acceptedJob={studio_id:job.studio_id,job_id:job.job_id};throw e;}
 return {studio_id:job.studio_id,job_id:job.job_id,conversation_id:resolved,agent_prompt:content};}

export async function pollJob(env,row,fetcher=fetch,diagnostic=()=>{}){const c=relevanceConfig(env);if(![row.studio_id,row.job_id,row.conversation_id].every(idOk))throw Error('invalid_job');
 const p=await api(fetcher,c.base+'/studios/'+row.studio_id+'/async_poll/'+row.job_id,{headers:c.headers},'relevance_poll',diagnostic);
 if(!Array.isArray(p?.updates))throw Error('unknown_poll_response');
 if(p.updates.some(x=>['chain-error','chain-failure','chain-failed'].includes(x?.type)))throw Error('agent_failed');
 const successes=p.updates.filter(x=>x?.type==='chain-success');
 const result=successes.length===1?successes[0].output:null;
 const answer=result?.output?.answer;
 diagnostic({stage:'poll_response_shape',complete:p.type==='complete',success_count:successes.length,result_complete:result?.status==='complete',answer_present:typeof answer==='string'&&!!answer.trim(),errors_present:Array.isArray(result?.errors)&&result.errors.length>0});
 if(p.type!=='complete'){if(successes.length===0)return null;throw Error('unknown_poll_response');}
 if(successes.length!==1||result?.status!=='complete'||!Array.isArray(result?.errors))throw Error('unknown_poll_response');
 if(result.errors.length)throw Error('agent_failed');
 // The authenticated poll URL is scoped to the saved job; do not search unrelated conversation history or expose debug traces.
 const text=typeof answer==='string'?answer.trim():'';
 if(!text||text.length>1000||/https?:|www\.|\b\d{7,}\b|@/i.test(text))throw Error('unsafe_or_unknown_reply');
 return text;}

export async function sendPilot(env,phone,text,fetcher=fetch,diagnostic=()=>{}){if(!pilotOn(env)||phone!==env.SOFIA_WHATSAPP_TEST_PHONE||!/^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_API_VERSION||'')||!env.WHATSAPP_ACCESS_TOKEN)throw Error('pilot_not_configured');const recipient=phone==='553588832083'?'5535988832083':phone;diagnostic({stage:'whatsapp_send_config',recipient_variant_used:recipient!==phone,graph_version:env.WHATSAPP_GRAPH_API_VERSION});const r=await api(fetcher,'https://graph.facebook.com/'+env.WHATSAPP_GRAPH_API_VERSION+'/'+env.WHATSAPP_PHONE_NUMBER_ID+'/messages',{method:'POST',headers:{Authorization:'Bearer '+env.WHATSAPP_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:recipient,type:'text',text:{body:'[Teste Sofia] '+text,preview_url:false}})},'whatsapp_send',diagnostic);if(!r?.messages?.[0]?.id)throw Error('unknown_send_response');return r.messages[0].id;}
