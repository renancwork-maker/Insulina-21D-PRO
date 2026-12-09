import assert from 'node:assert/strict';
import {PRODUCT} from '../netlify/functions/lib/fase2.mjs';
import webhook from '../netlify/functions/wiapy-webhook.mjs';
import alias from '../netlify/functions/wiapy-fase2-webhook.mjs';
import worker from '../netlify/functions/fase2-email-worker.mjs';
// All HTTP requests intercepted, no calls to real services. Simulated DB contracts, not an SQL integration test.
const token='test-only-webhook-token-123';
Object.assign(process.env,{WIAPY_WEBHOOK_TOKEN:token,WIAPY_FASE2_ENABLED:'true',FASE2_PURCHASE_EMAIL_ENABLED:'true',WIAPY_PURCHASE_EMAIL_ENABLED:'false',SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only-service-role',RESEND_API_KEY:'test-only-resend',RESEND_FROM_EMAIL:'test@example.com',WIAPY_BASIC_CHECKOUT_ID:'basic',WIAPY_PREMIUM_CHECKOUT_ID:'vip'});
delete process.env.WIAPY_FASE2_CHECKOUT_ID;delete process.env.WIAPY_FASE2_WEBHOOK_TOKEN;
const rows=new Map(),legacy=[],emails=[];let failMail=false,failDb=false;
const response=(x,status=200)=>Response.json(x,{status});
globalThis.fetch=async (input,init={})=>{
 const u=new URL(typeof input==='string'?input:input.url||String(input)); const b=init.body?JSON.parse(init.body):null;
 if(u.hostname==='api.resend.com'){if(failMail)return response({error:'mock failure'},500);emails.push({b,key:new Headers(init.headers).get('Idempotency-Key')});return response({id:'sent'});}
 assert.equal(u.hostname,'mock.invalid'); const path=u.pathname.split('/').at(-1);
 if(path==='fase2_apply_payment'){if(failDb)return response({code:'TEST_DB',message:'test'},500);const old=rows.get(b.p_id);if(old&&['refunded','chargedback'].includes(old.status))return response(old.status);rows.set(b.p_id,{...old,email:b.p_email,status:b.p_status,payment_id:b.p_id});return response(b.p_status);}
 if(path==='fase2_claim_email'){const row=rows.get(b.p_id);if(!row||row.status!=='paid'||row.email_sent_at||row.claimed)return response(false);row.claimed=true;return response(true);}
 if(path==='fase2_payments'){const id=u.searchParams.get('payment_id')?.replace(/^eq\./,'');if(init.method==='PATCH'){Object.assign(rows.get(id),b);return new Response(null,{status:204});}if(id)return response(rows.get(id));return response([...rows.values()].filter(x=>x.status==='paid'&&!x.email_sent_at&&!x.claimed));}
 if(path==='profiles')return response([{id:'00000000-0000-4000-8000-000000000001'}]);
 if(path==='wiapy_apply_payment'||path==='wiapy_refund_payment'){legacy.push({path,b});return response(path==='wiapy_apply_payment'?'paid':true);}
 if(path==='wiapy_purchase_contacts')return new Response(null,{status:204});
 if(path==='clube_vip_attribute')return response(true);
 throw Error('Unexpected mock call '+u.pathname);
};
const base={payment:{id:'p1',status:'paid',amount:990,type:'payment'},checkout:{id:'extension-internal-id',amount:990},products:[{id:PRODUCT}],customer:{email:'TEST@example.com'}};
const make=(b,t=token)=>new Request('https://test.invalid/api/wiapy-webhook',{method:'POST',headers:{authorization:t,'content-type':'application/json'},body:JSON.stringify(b)});
const call=async(b,t=token,h=webhook)=>{const r=await h(make(b,t));return {status:r.status,data:await r.json()};};
assert.equal((await call(base,'bad')).status,401);assert.equal(rows.size,0);
assert.equal((await call({...base,payment:{...base.payment,status:'unpaid'}})).data.ignored,'not_final');assert.equal(rows.size,0);
assert.equal((await call({...base,payment:{...base.payment,amount:989}})).status,400);
assert.equal((await call({...base,products:[...base.products,{id:'other'}]})).status,400);
assert.equal((await call({...base,checkout:{...base.checkout,id:'basic'}})).status,503);
process.env.WIAPY_FASE2_CHECKOUT_ID='different';assert.equal((await call(base)).status,400);delete process.env.WIAPY_FASE2_CHECKOUT_ID;
process.env.WIAPY_FASE2_ENABLED='false';assert.equal((await call(base)).status,503);process.env.WIAPY_FASE2_ENABLED='true';
assert.equal((await call(base)).data.delivery,'sent');assert.equal(rows.size,1);assert.equal(legacy.length,0);assert.equal(emails.length,1);assert.equal(emails[0].key,'fase2-p1');assert.match(emails[0].b.text,/https:\/\/digitalco.site\/fase-2/);assert.equal(emails[0].b.to[0],'test@example.com');
assert.equal((await call(base)).data.delivery,'not_claimed');assert.equal((await call(base,token,alias)).data.delivery,'not_claimed');assert.equal(emails.length,1);
process.env.WIAPY_FASE2_ENABLED='false';assert.equal((await call({...base,payment:{...base.payment,status:'refunded',amount:0}})).data.status,'refunded');process.env.WIAPY_FASE2_ENABLED='true';assert.equal((await call(base)).data.status,'refunded');assert.equal(emails.length,1);
const p2={...base,payment:{...base.payment,id:'p2'}};failMail=true;assert.equal((await call(p2)).data.delivery,'queued');assert.equal(rows.get('p2').status,'paid');failMail=false;rows.get('p2').claimed=false;assert.equal((await worker()).status,200);assert.equal(emails.length,2);
const p3={...base,payment:{...base.payment,id:'p3'}};failDb=true;assert.equal((await call(p3)).status,500);assert.equal(emails.length,2);failDb=false;
process.env.FASE2_PURCHASE_EMAIL_ENABLED='false';assert.equal((await call(p3)).data.delivery,'disabled');assert.equal(rows.get('p3').status,'paid');assert.equal(emails.length,2);
for(const [checkout,tier] of [['basic','basic'],['vip','premium']]){const b={...base,checkout:{id:checkout,amount:2000},payment:{...base.payment,id:'legacy-'+checkout,amount:2000},products:[{id:'old-product'}]};assert.equal((await call(b)).data.tier,tier);assert.equal(legacy.at(-1).b.p_tier,tier);assert.equal((await call({...b,payment:{...b.payment,status:'chargedback'}})).data.action,'refund_checked');}
assert.equal((await call({...base,checkout:{id:'other'},products:[{id:'other'}]})).data.ignored,'other_checkout');assert.equal(legacy.length,4);assert.equal(rows.size,3);
console.log('OK: webhook único, token existente, ID opcional, produto/valor, rejeição de combos, proteção de Basic/VIP, venda desativada, duplicidade, alias, estorno, falha de e-mail e retry, falha de DB, e-mail desativado. Transporte simulado.');
