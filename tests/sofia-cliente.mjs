import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
// Testa o handler sofia-cliente de ponta a ponta com Supabase simulado. Nunca acessa rede nem producao.
const fnUrl=p=>new URL('../netlify/functions/'+p,import.meta.url);
const toData=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const lib=(await readFile(fnUrl('lib/sofia.mjs'),'utf8')).replace(`import {createClient} from '@supabase/supabase-js';`,'const createClient=(...a)=>globalThis.__mockClient(...a);');
assert.ok(!lib.includes('@supabase/supabase-js'),'mock do Supabase nao aplicado');
const src=(await readFile(fnUrl('sofia-cliente.mjs'),'utf8')).replace(`'./lib/sofia.mjs'`,`'${toData(lib)}'`).replace(`'./lib/sofia-name-lookup.mjs'`,`'${fnUrl('lib/sofia-name-lookup.mjs').href}'`);
assert.ok(!src.includes('./lib/'),'imports relativos nao substituidos');
const {default:handler}=await import(toData(src));

const API='a'.repeat(40),CHANNEL='c'.repeat(40),PHONE='5511999998888';
Object.assign(process.env,{SOFIA_API_SECRET:API,SOFIA_CHANNEL_SECRET:CHANNEL,SUPABASE_URL:'https://mock.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only-secret'});
const token=(phone=PHONE,secret=CHANNEL)=>{const p=Buffer.from(JSON.stringify({phone,exp:Date.now()+60000,conversation_id:'conv-1'})).toString('base64url');return p+'.'+createHmac('sha256',secret).update('sofia-sender-v1:'+p).digest('base64url');};

let db,calls;
const reset=(o={})=>{calls=[];db={contacts:[{user_id:'u1',payment_id:'p1'}],payments:[{user_id:'u1',payment_id:'p1',tier:'basic',status:'paid',amount_cents:3700}],profile:{id:'u1',email:'cliente@gmail.com',plan:'basic',active:true},byName:[],fail:null,...o};};
const rows=(table,f)=>table==='profiles'?(f.some(x=>x[0]==='ilike')?db.byName:db.profile):table==='wiapy_purchase_contacts'?db.contacts:table==='wiapy_transactions'?db.payments:table==='sofia_support_queue'?[]:null;
globalThis.__mockClient=()=>({from(table){const f=[];const q={select:()=>q,limit:()=>q,maybeSingle:()=>q,eq:(k,v)=>(f.push(['eq',k,v]),q),in:(k,v)=>(f.push(['in',k,v]),q),ilike:(k,v)=>(f.push(['ilike',k,v]),q),then(ok,ko){calls.push([table,...f]);const r=db.fail===table?{data:null,error:{code:'TEST_ERROR'}}:{data:rows(table,f),error:null};return Promise.resolve(r).then(ok,ko);}};return q;}});
const byNameCalls=()=>calls.filter(c=>c.slice(1).some(x=>x[0]==='ilike'));
const call=async(body,auth='Bearer '+API)=>{const r=await handler(new Request('https://test.invalid/api/sofia-cliente',{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};};

test('recusa segredo da API errado e token do WhatsApp ausente ou forjado',async()=>{
 reset();
 assert.equal((await call({sender_token:token()},'Bearer errado')).status,401);
 assert.deepEqual((await call({})).body,{status:'identity_required',cliente:null});
 assert.deepEqual((await call({sender_token:token(PHONE,'x'.repeat(40))})).body,{status:'identity_required',cliente:null});
 assert.equal(calls.length,0);
});

test('telefone digitado diferente do remetente verificado e recusado antes de consultar o banco',async()=>{
 reset();
 assert.deepEqual((await call({sender_token:token(),telefone:'11988887777'})).body,{status:'identity_mismatch',cliente:null});
 assert.equal(calls.length,0);
});

test('telefone verificado devolve o e-mail de acesso completo',async()=>{
 reset();
 const r=await call({sender_token:token()});
 assert.equal(r.status,200);assert.equal(r.body.status,'ok');
 assert.equal(r.body.cliente.email_acesso,'cliente@gmail.com');
 assert.equal(r.body.cliente.plano,'basic');assert.equal(r.body.cliente.acesso_ativo,true);
 assert.deepEqual(calls[0],['wiapy_purchase_contacts',['eq','phone_digits','11999998888']]);
 assert.equal(byNameCalls().length,0);
});

test('cadastro inativo devolve o e-mail com plano inactive',async()=>{
 reset({profile:{id:'u1',email:'cliente@gmail.com',plan:'basic',active:false}});
 const r=await call({sender_token:token()});
 assert.equal(r.body.status,'ok');assert.equal(r.body.cliente.email_acesso,'cliente@gmail.com');
 assert.equal(r.body.cliente.plano,'inactive');assert.equal(r.body.cliente.acesso_ativo,false);
});

test('telefone sem compra pede o nome completo',async()=>{
 reset({contacts:[]});
 assert.deepEqual((await call({sender_token:token()})).body,{status:'not_found',cliente:null,pedir_nome_completo:true});
 assert.equal(byNameCalls().length,0);
});

test('nome completo encontrado devolve so o e-mail mascarado',async()=>{
 reset({contacts:[],byName:[{email:'maria.souza@gmail.com',active:true}]});
 const r=await call({sender_token:token(),nome_completo:'  Maria   Souza '});
 assert.deepEqual(r.body,{status:'found_by_name',email_mascarado:'ma***@gm***.com',acesso_ativo:true,cliente:null});
 assert.ok(!JSON.stringify(r.body).includes('maria.souza'));
 assert.deepEqual(byNameCalls()[0],['profiles',['ilike','name','Maria Souza']]);
});

test('nome repetido, invalido ou inexistente nao revela e-mail',async()=>{
 reset({contacts:[],byName:[{email:'a@x.com',active:true},{email:'b@y.com',active:true}]});
 assert.deepEqual((await call({sender_token:token(),nome_completo:'Maria Souza'})).body,{status:'ambiguous',cliente:null});
 reset({contacts:[]});
 assert.deepEqual((await call({sender_token:token(),nome_completo:'Maria'})).body,{status:'name_invalid',cliente:null});
 assert.equal(byNameCalls().length,0);
 assert.deepEqual((await call({sender_token:token(),nome_completo:'Maria Souza'})).body,{status:'not_found',cliente:null});
});

test('e-mail divergente bloqueia tambem a busca por nome',async()=>{
 reset({byName:[{email:'maria.souza@gmail.com',active:true}]});
 const r=await call({sender_token:token(),email:'outra@gmail.com',nome_completo:'Maria Souza'});
 assert.deepEqual(r.body,{status:'identity_mismatch',cliente:null,pedir_nome_completo:false});
 assert.equal(byNameCalls().length,0);
});

test('erro no banco responde 503 sem detalhes',async()=>{
 reset({fail:'wiapy_purchase_contacts'});
 const r=await call({sender_token:token()});
 assert.equal(r.status,503);assert.deepEqual(r.body,{status:'service_unavailable'});
});
