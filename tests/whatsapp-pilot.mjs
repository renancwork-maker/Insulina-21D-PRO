import test from 'node:test';import assert from 'node:assert/strict';
import {pilotOn,pilotMessages,startJob,pollJob,sendPilot} from '../netlify/functions/lib/whatsapp-pilot.mjs';
const env={SOFIA_WHATSAPP_PILOT_ENABLED:'true',SOFIA_WHATSAPP_TEST_PHONE:'5511999999999',WHATSAPP_PHONE_NUMBER_ID:'1530233966836868',WHATSAPP_BUSINESS_ACCOUNT_ID:'1725631979189967',WHATSAPP_GRAPH_API_VERSION:'v25.0',WHATSAPP_ACCESS_TOKEN:'fake',RELEVANCE_API_KEY:'fake',RELEVANCE_AGENT_ID:'fake-agent',RELEVANCE_API_URL:'https://api-bcbe5a.stack.tryrelevance.com/latest/agents/trigger'};
const response=x=>Response.json(x);
const payload=(from=env.SOFIA_WHATSAPP_TEST_PHONE,body='TESTE SOFIA olá')=>({object:'whatsapp_business_account',entry:[{id:env.WHATSAPP_BUSINESS_ACCOUNT_ID,changes:[{field:'messages',value:{metadata:{phone_number_id:env.WHATSAPP_PHONE_NUMBER_ID},messages:[{id:'wamid.1',from,type:'text',timestamp:String(Math.floor(Date.now()/1000)),text:{body}}]}}]}]});
test('pilot only opt-in test number and explicit message',()=>{assert.equal(pilotOn({...env,SOFIA_WHATSAPP_PILOT_ENABLED:'false'}),false);assert.equal(pilotMessages(payload('5511888888888'),env).length,0);assert.equal(pilotMessages(payload(env.SOFIA_WHATSAPP_TEST_PHONE,'olá'),env).length,0);assert.equal(pilotMessages(payload(),env).length,1);assert.equal(pilotOn({...env,WHATSAPP_PHONE_NUMBER_ID:'commercial'}),false)});
test('trigger sends no customer credentials and preserves conversation',async()=>{const r=await startJob(env,{prompt:'TESTE SOFIA oi'},'conv',async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(b.conversation_id,'conv');assert.equal(b.agent_id,'fake-agent');assert.equal(opts.headers.Authorization,'fake');assert(!opts.body.includes(env.SOFIA_WHATSAPP_TEST_PHONE));return response({job_info:{studio_id:'studio',job_id:'job',conversation_id:'conv'}})});assert.equal(r.conversation_id,'conv');});
const pollRow={studio_id:'studio',job_id:'job',conversation_id:'conv',agent_prompt:null};
const completed=answer=>({type:'complete',updates:[{type:'chain-success',output:{status:'complete',errors:[],output:{answer,debug:{private:'do not expose'}}}}]});
test('poll uses the saved job and extracts only nested answer',async()=>{let calls=0;const logs=[];const r=await pollJob(env,pollRow,async(url,opts)=>{calls++;assert.equal(url,'https://api-bcbe5a.stack.tryrelevance.com/latest/studios/studio/async_poll/job');assert.equal(opts.headers.Authorization,'fake');return response(completed('Olá!'));},x=>logs.push(x));assert.equal(r,'Olá!');assert.equal(calls,1);assert(!JSON.stringify(logs).includes('private'));assert(!JSON.stringify(logs).includes('Olá'));});
test('poll waits while incomplete',async()=>{assert.equal(await pollJob(env,pollRow,async()=>response({type:'running',updates:[]})),null);});
test('poll rejects missing, ambiguous, failed and unsafe outputs',async()=>{for(const p of [completed('https://example.com'),completed(''),completed(null),{type:'complete',updates:[]},{type:'complete',updates:[{type:'chain-error'}]},{type:'complete',updates:[...completed('one').updates,...completed('two').updates]},{type:'complete',updates:[{type:'chain-success',output:{status:'complete',errors:['failure'],output:{answer:'hi'}}}]}])await assert.rejects(pollJob(env,pollRow,async()=>response(p)));});
test('send only to allowlisted recipient',async()=>{await assert.rejects(sendPilot(env,'5511888888888','oi',()=>assert.fail()));const id=await sendPilot(env,env.SOFIA_WHATSAPP_TEST_PHONE,'oi',async(url,opts)=>{assert.equal(JSON.parse(opts.body).to,env.SOFIA_WHATSAPP_TEST_PHONE);return response({messages:[{id:'wamid.out'}]})});assert.equal(id,'wamid.out')});
test('Brazilian legacy ninth digit match remains restricted',()=>{
 const config={...env,SOFIA_WHATSAPP_TEST_PHONE:'5535991234567'};
 const logs=[];const rows=pilotMessages(payload('553591234567'),config,x=>logs.push(x));
 assert.equal(rows.length,0);assert.equal(logs[1].phone_variant_match,true);assert.equal(logs[1].phone_match,false);
 assert.equal(pilotMessages(payload('553591234568'),config).length,0);
 assert.equal(pilotMessages(payload('551191234567'),config).length,0);
});
test('diagnostics show filter decisions without personal data',()=>{
 const logs=[];const p=payload('5511888888888','TESTE SOFIA private');
 p.entry[0].changes[0].value.messages[0].timestamp='1';
 assert.equal(pilotMessages(p,env,x=>logs.push(x)).length,0);
 assert.equal(logs[1].phone_match,false);assert.equal(logs[1].timestamp_valid,false);
 assert.equal(logs[1].prefix_match,true);assert(!JSON.stringify(logs).includes('private'));assert(!JSON.stringify(logs).includes('5511'));
});
test('upstream HTTP errors expose status but never response body',async()=>{
 const {pilotErrorDetails}=await import('../netlify/functions/lib/whatsapp-pilot.mjs');const logs=[];
 await assert.rejects(startJob(env,{prompt:'TESTE SOFIA secret'},null,async()=>new Response('private-token',{status:401}),x=>logs.push(x)),e=>{assert.deepEqual(pilotErrorDetails(e),{error_code:'upstream_http',http_status:401});return true;});
 assert.deepEqual(logs,[{stage:'upstream_response',operation:'relevance_trigger',http_status:401}]);
});
test('response shape diagnostic does not expose IDs or payload',async()=>{
 const logs=[];await assert.rejects(startJob(env,{prompt:'TESTE SOFIA private'},null,async()=>response({job_info:{studio_id:'secret-id',job_id:'job',conversation_id:null},private:'secret'}),x=>logs.push(x)),/unknown_job_response/);
 assert.equal(logs[1].conversation_id_valid,false);assert(!JSON.stringify(logs).includes('secret'));
});
test('network and invalid JSON failures have safe fixed codes',async()=>{
 const {pilotErrorDetails,relevanceConfig}=await import('../netlify/functions/lib/whatsapp-pilot.mjs');
 await assert.rejects(startJob(env,{prompt:'test'},null,async()=>{throw new Error('secret-token');}),/upstream_network/);
 await assert.rejects(startJob(env,{prompt:'test'},null,async()=>new Response('invalid secret')),/upstream_invalid_json/);
 assert.deepEqual(pilotErrorDetails(new Error('secret-token')),{error_code:'unexpected_error'});
 assert.deepEqual(pilotErrorDetails({code:'42501',message:'private'}),{error_code:'database_error',database_code:'42501'});
 assert.throws(()=>relevanceConfig({...env,RELEVANCE_API_URL:'bad'}),/invalid_relevance_url/);
});

test('trigger accepts conversation ID at response root',async()=>{
 const logs=[];const result=await startJob(env,{prompt:'TESTE SOFIA 007'},null,async()=>response({conversation_id:'conv-root',job_info:{studio_id:'studio',job_id:'job'}}),x=>logs.push(x));
 assert.equal(result.conversation_id,'conv-root');assert.equal(logs[1].top_conversation_valid,true);assert.equal(logs[1].conversation_id_valid,true);
});
test('trigger accepts matching nested and root IDs',async()=>{
 const result=await startJob(env,{prompt:'test'},'conv',async()=>response({conversation_id:'conv',job_info:{studio_id:'studio',job_id:'job',conversation_id:'conv'}}));assert.equal(result.conversation_id,'conv');
});
test('trigger rejects conflicting IDs and preserves accepted job',async()=>{
 await assert.rejects(startJob(env,{prompt:'test'},null,async()=>response({conversation_id:'different',job_info:{studio_id:'studio',job_id:'job',conversation_id:'conv'}})),e=>{assert.equal(e.message,'unknown_job_response');assert.deepEqual(e.acceptedJob,{studio_id:'studio',job_id:'job'});return true;});
});
test('missing conversation preserves accepted job without retry',async()=>{
 let calls=0;await assert.rejects(startJob(env,{prompt:'test'},null,async()=>{calls++;return response({job_info:{studio_id:'studio',job_id:'job'}})}),e=>{assert.deepEqual(e.acceptedJob,{studio_id:'studio',job_id:'job'});return true;});assert.equal(calls,1);
});
test('root conversation cannot switch an existing conversation',async()=>{
 await assert.rejects(startJob(env,{prompt:'test'},'original',async()=>response({conversation_id:'other',job_info:{studio_id:'studio',job_id:'job'}})),/unknown_job_response/);
});

test('verified test recipient uses outbound ninth digit but inbound exact allowlist remains',async()=>{
 const config={...env,SOFIA_WHATSAPP_TEST_PHONE:'553588832083'};const logs=[];
 assert.equal(pilotMessages(payload('5535988832083'),config).length,0);
 assert.equal(pilotMessages(payload('553588832083'),config).length,1);
 await assert.rejects(sendPilot(config,'5535988832083','oi',()=>assert.fail()));
 const id=await sendPilot(config,config.SOFIA_WHATSAPP_TEST_PHONE,'oi',async(url,opts)=>{
 assert.equal(url,'https://graph.facebook.com/v25.0/1530233966836868/messages');
 assert.deepEqual(JSON.parse(opts.body),{messaging_product:'whatsapp',recipient_type:'individual',to:'5535988832083',type:'text',text:{body:'[Teste Sofia] oi',preview_url:false}});
 return response({messages:[{id:'wamid.out'}]});},x=>logs.push(x));
 assert.equal(id,'wamid.out');assert.equal(logs[0].recipient_variant_used,true);assert(!JSON.stringify(logs).includes('5535'));
});
test('Meta error diagnostics contain only numeric codes',async()=>{
 const logs=[];await assert.rejects(sendPilot(env,env.SOFIA_WHATSAPP_TEST_PHONE,'oi',async()=>Response.json({error:{code:131030,error_subcode:42,message:'private-token'}},{status:400}),x=>logs.push(x)),/upstream_400/);
 assert.deepEqual(logs.at(-1),{stage:'whatsapp_error',meta_code:131030,meta_subcode:42});assert(!JSON.stringify(logs).includes('private'));
});
