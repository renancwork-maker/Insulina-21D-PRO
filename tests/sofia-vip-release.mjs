import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {buildEmail} from '../netlify/functions/email-templates.mjs';
import {materials} from '../netlify/functions/lib/vip-materials.mjs';
const basic=buildEmail({name:'Teste',email:'teste@example.invalid',appUrl:'https://app.digitalco.site/',tier:'basic'});
const vip=buildEmail({name:'Teste',email:'teste@example.invalid',appUrl:'https://app.digitalco.site/',tier:'premium'});
assert.equal(materials.length,8);for(const m of materials){assert.ok(vip.text.includes(m.title));assert.ok(vip.html.includes('material='+m.id));assert.ok(!basic.html.includes('material='+m.id));}
assert.match(vip.subject,/VIP/);assert.ok(!basic.subject.includes('VIP'));
const src=await readFile(new URL('../netlify/functions/lib/sofia.mjs',import.meta.url),'utf8');
const {verifiedSender,context}=await import('data:text/javascript;base64,'+Buffer.from(src.replace("import {createClient} from '@supabase/supabase-js';",'const createClient=()=>({mock:true});')).toString('base64'));
const secret='s'.repeat(64),key='k'.repeat(64),now=Date.now();
const payload=Buffer.from(JSON.stringify({phone:'5511999998888',exp:now+120000,conversation_id:'test-123'})).toString('base64url');
const token=payload+'.'+createHmac('sha256',secret).update('sofia-sender-v1:'+payload).digest('base64url');
assert.deepEqual(verifiedSender(token,secret,now),{phone:'11999998888',conversation_id:'test-123'});assert.equal(verifiedSender(token+'x',secret,now),null);assert.equal(verifiedSender(token,secret,now+130000),null);
Object.assign(process.env,{SOFIA_CHANNEL_SECRET:secret,SOFIA_API_SECRET:key,SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'mock'});
const req=(body,auth=key)=>new Request('https://mock.invalid',{method:'POST',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body)});
assert.equal((await context(req({},'wrong'))).response.status,401);
assert.equal((await (await context(req({email:'teste@example.invalid',telefone:'5511999998888'}))).response.json()).status,'identity_required');
assert.equal((await (await context(req({sender_token:token,telefone:'5511999999999'}))).response.json()).status,'identity_mismatch');
assert.ok((await context(req({sender_token:token}))).admin.mock);
let state={paid:true,verified:true,active:true,plan:'premium',storageCalls:0};
globalThis.vipMock=()=>({auth:{getUser:async()=>({data:{user:{id:'buyer'}}})},rpc:async()=>({data:state.verified}),from(table){const q={select(){return q},eq(){return q},gt(){return q},limit:async()=>({data:state.paid?[{tier:'premium',status:'paid'}]:[]}),maybeSingle:async()=>({data:{active:state.active,plan:state.plan}})};return q;},storage:{from(bucket){assert.equal(bucket,'vip-materiais');return {createSignedUrls:async(paths,ttl)=>{state.storageCalls++;assert.equal(ttl,900);return {data:paths.map(path=>({path,signedUrl:'https://mock.invalid/'+path}))};}}}}});
const vc=(await readFile(new URL('../netlify/functions/vip-support.mjs',import.meta.url),'utf8')).replace("import { createClient } from '@supabase/supabase-js';",'const createClient=globalThis.vipMock;').replace('./lib/vip-sessions.mjs',new URL('../netlify/functions/lib/vip-sessions.mjs',import.meta.url).href).replace('./lib/vip-materials.mjs',new URL('../netlify/functions/lib/vip-materials.mjs',import.meta.url).href);
process.env.SUPABASE_ANON_KEY='mock';const {default:handler}=await import('data:text/javascript;base64,'+Buffer.from(vc).toString('base64'));
const get=async()=>await (await handler(req({destination:'materials'},'mock'))).json();
for(const scenario of [{paid:false},{verified:false},{active:false},{plan:'basic'}]){state={paid:true,verified:true,active:true,plan:'premium',storageCalls:0,...scenario};assert.ok(!(await get()).materials);assert.equal(state.storageCalls,0);}
state={paid:true,verified:true,active:true,plan:'premium',storageCalls:0};assert.equal((await get()).materials.length,8);assert.equal(state.storageCalls,1);
console.log('OK: e-mail VIP com 8 links, básico sem links, API exige segredo e prova válida, biblioteca bloqueia básico, estorno e sessão sem verificação.');
