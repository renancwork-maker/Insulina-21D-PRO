import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import primary from '../netlify/functions/purchase-direct-login.mjs';
import phase2 from '../netlify/functions/fase2-login.mjs';
import {actorKey,accountCookie} from '../netlify/functions/lib/vip-sessions.mjs';

const id='00000000-0000-4000-8000-000000000001';
const otherId='00000000-0000-4000-8000-000000000002';
const sessionId='00000000-0000-4000-8000-000000000003';
const email='customer@example.test';
const secret='test-only-secret';
const sessionToken=`null.${Buffer.from(JSON.stringify({session_id:sessionId})).toString('base64url')}.null`;
Object.assign(process.env,{SUPABASE_URL:'https://mock.invalid',SUPABASE_ANON_KEY:'test-only-key',SUPABASE_SERVICE_ROLE_KEY:secret,ADMIN_EMAILS:'',LOGIN_OTP_CHANNEL:'whatsapp',WHATSAPP_LOGIN_ENABLED:'true'});
const calls=[];
let legacy=true,plan=null,paid=true,active=true,verifiedId=id,confirmed=true,activityError=false;
globalThis.fetch=async (input,options)=>{
 const url=new URL(input),body=options.body?JSON.parse(options.body):null;
 calls.push({path:url.pathname,body});
 switch(url.pathname){
  case '/rest/v1/profiles':return Response.json(url.searchParams.get('email')===`eq.${email}`?[{id,email,active}]:[]);
  case '/rest/v1/wiapy_transactions':return Response.json(paid?[{tier:'basic'}]:[]);
  case '/rest/v1/clube_legacy_access':return Response.json(legacy?[{user_id:id}]:[]);
  case '/rest/v1/clube_individual_plans':return Response.json(plan?[plan]:[]);
  case '/rest/v1/rpc/clube_registrar_login_simples':return activityError?Response.json({code:'TEST_ERROR'},{status:503}):Response.json(null);
  case '/rest/v1/clube_verified_sessions':return new Response(null,{status:201});
  case '/auth/v1/otp':return Response.json({});
  case '/auth/v1/verify':return body.token==='123456'?Response.json({access_token:sessionToken,refresh_token:'test-refresh',expires_in:3600,user:{id:verifiedId,email,...(confirmed?{email_confirmed_at:'2026-12-14'}:{})}}):Response.json({code:'otp_expired'},{status:403});
  default:throw Error(`Unexpected request ${url.pathname}`);
 }
};
const cookies=response=>response.headers.getSetCookie().map(line=>line.split(';')[0]).join('; ');
const req=(body,cookie='')=>new Request('https://test.invalid/api/login',{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify(body)});
const verify={action:'verify',email,code:'123456'};

assert.equal((await primary(req({action:'direct',identifier:email}))).status,400);
for(const handler of [primary,phase2]){
 assert.equal((await handler(req({action:'send',email:'(11) 91234-5678'}))).status,400);
 assert.equal((await handler(req({action:'send',phone:'+5511912345678'}))).status,400);
 assert.equal(calls.length,0);
 const sent=await handler(req({action:'send',email:' Customer@Example.Test ',channel:'whatsapp'}));
 assert.deepEqual(await sent.json(),{ok:true});
 const otp=calls.findLast(call=>call.path==='/auth/v1/otp').body;
 assert.equal(otp.email,email);
 assert.equal(otp.phone,undefined);
 assert.equal(otp.channel,undefined);
 assert.equal(calls.findLast(call=>call.path==='/auth/v1/otp').body.create_user,false);
 calls.length=0;
 const unknown=await handler(req({action:'send',email:'unknown@example.test'}));
 assert.deepEqual(await unknown.json(),{ok:true});
 assert.equal(calls.some(call=>call.path==='/auth/v1/otp'),false);
 calls.length=0;
}
paid=false;
assert.deepEqual(await (await primary(req({action:'send',email}))).json(),{ok:true});
assert.equal(calls.some(call=>call.path==='/auth/v1/otp'),false);
assert.equal((await primary(req(verify))).status,401);
paid=true;active=false;
assert.equal((await primary(req(verify))).status,401);
assert.equal((await phase2(req(verify))).status,401);
active=true;verifiedId=otherId;
assert.equal((await primary(req(verify))).status,401);
assert.equal((await phase2(req(verify))).status,401);
verifiedId=id;confirmed=false;
assert.equal((await primary(req(verify))).status,401);
confirmed=true;
assert.equal((await primary(req({...verify,code:'765432'}))).status,401);
assert.equal(calls.some(call=>call.path==='/rest/v1/clube_verified_sessions'),false);

const signed=await primary(req(verify));
const cookie=cookies(signed);
assert.deepEqual(await signed.json(),{ok:true,simple:true});
assert.match(signed.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);
assert.equal(calls.findLast(call=>call.path==='/auth/v1/verify').body.type,'email');
assert.deepEqual(calls.findLast(call=>call.path==='/rest/v1/clube_verified_sessions').body,{session_id:sessionId,user_id:id});
assert.deepEqual(await (await primary(req({action:'simple-status'},cookie))).json(),{ok:true,local_id:actorKey(secret,id)});
assert.equal((await primary(req({action:'simple-status'},cookie+'x'))).status,401);
assert.equal((await primary(req({action:'simple-status'}))).status,401);
const oldPayload=`${Date.now()+60_000}.${actorKey(secret,id)}`;
const oldSignature=createHmac('sha256',secret).update('clube-simple-v1:'+oldPayload).digest('hex');
const oldCookie=`clube_simple_access=${oldPayload}.${oldSignature}; ${accountCookie(secret,id,'account')}; ${accountCookie(secret,id,'proof')}`;
assert.equal((await primary(req({action:'simple-status'},oldCookie))).status,401);

activityError=true;
assert.equal((await primary(req(verify))).status,200);
plan={reset_version:2};
assert.equal((await (await primary(req({action:'simple-status'},cookie))).json()).private_plan,true);
assert.equal((await (await primary(req(verify))).json()).access_token,sessionToken);
legacy=false;
assert.equal((await primary(req({action:'simple-status'},cookie))).status,403);
assert.equal((await (await primary(req(verify))).json()).access_token,sessionToken);
assert.equal((await (await phase2(req(verify))).json()).access_token,sessionToken);
assert.ok((await primary(req({action:'simple-logout'},cookie))).headers.getSetCookie().every(value=>value.includes('Max-Age=0')));
console.log('OK: e-mail nos dois fluxos, vínculo de compra, código inválido, sessão segura e cookies da conta legada.');
