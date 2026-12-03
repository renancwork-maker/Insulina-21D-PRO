import test from 'node:test';import assert from 'node:assert/strict';
import {pilotOn,pilotMessages,startJob,pollJob,sendPilot} from '../netlify/functions/lib/whatsapp-pilot.mjs';
const env={SOFIA_WHATSAPP_PILOT_ENABLED:'true',SOFIA_WHATSAPP_TEST_PHONE:'5511999999999',WHATSAPP_PHONE_NUMBER_ID:'1530233966836868',WHATSAPP_BUSINESS_ACCOUNT_ID:'1725631979189967',WHATSAPP_GRAPH_API_VERSION:'v25.0',WHATSAPP_ACCESS_TOKEN:'fake',RELEVANCE_API_KEY:'fake',RELEVANCE_AGENT_ID:'fake-agent',RELEVANCE_API_URL:'https://api-bcbe5a.stack.tryrelevance.com/latest/agents/trigger'};
const response=x=>Response.json(x);
const payload=(from=env.SOFIA_WHATSAPP_TEST_PHONE,body='TESTE SOFIA olá')=>({object:'whatsapp_business_account',entry:[{id:env.WHATSAPP_BUSINESS_ACCOUNT_ID,changes:[{field:'messages',value:{metadata:{phone_number_id:env.WHATSAPP_PHONE_NUMBER_ID},messages:[{id:'wamid.1',from,type:'text',timestamp:String(Math.floor(Date.now()/1000)),text:{body}}]}}]}]});
test('pilot only opt-in test number and explicit message',()=>{assert.equal(pilotOn({...env,SOFIA_WHATSAPP_PILOT_ENABLED:'false'}),false);assert.equal(pilotMessages(payload('5511888888888'),env).length,0);assert.equal(pilotMessages(payload(env.SOFIA_WHATSAPP_TEST_PHONE,'olá'),env).length,0);assert.equal(pilotMessages(payload(),env).length,1);assert.equal(pilotOn({...env,WHATSAPP_PHONE_NUMBER_ID:'commercial'}),false)});
test('trigger sends no customer credentials and preserves conversation',async()=>{const r=await startJob(env,{prompt:'TESTE SOFIA oi'},'conv',async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(b.conversation_id,'conv');assert.equal(b.agent_id,'fake-agent');assert.equal(opts.headers.Authorization,'fake');assert(!opts.body.includes(env.SOFIA_WHATSAPP_TEST_PHONE));return response({job_info:{studio_id:'studio',job_id:'job',conversation_id:'conv'}})});assert.equal(r.conversation_id,'conv');});
test('poll waits for successful chain and correlates reply',async()=>{const row={studio_id:'studio',job_id:'job',conversation_id:'conv',agent_prompt:'test'};assert.equal(await pollJob(env,row,async()=>response({updates:[]})),null);const r=await pollJob(env,row,async url=>url.includes('async_poll')?response({updates:[{type:'chain-success'}]}):response({results:[{data:{message:{role:'agent',content:'Olá!'}}},{data:{message:{role:'user',content:'test'}}}]}));assert.equal(r,'Olá!');});
test('poll rejects old and unsafe response',async()=>{const row={studio_id:'studio',job_id:'job',conversation_id:'conv',agent_prompt:'test'};await assert.rejects(pollJob(env,row,async url=>url.includes('async_poll')?response({updates:[{type:'chain-success'}]}):response({results:[{data:{message:{role:'user',content:'test'}}},{data:{message:{role:'agent',content:'old'}}}]})));});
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
