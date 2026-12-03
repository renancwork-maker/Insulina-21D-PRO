import {createHmac,timingSafeEqual} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
export const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const eq=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length>0&&x.length===y.length&&timingSafeEqual(x,y)};
export function phoneDigits(raw){let n=String(raw||'').replace(/\D/g,'');if(n.startsWith('55')&&[12,13].includes(n.length))n=n.slice(2);return /^[1-9][0-9]{9,10}$/.test(n)?n:null;}
export function verifiedSender(token,secret,now=Date.now()){
 if(!secret||secret.length<32||typeof token!=='string'||token.length>1024)return null;
 const [payload,signature,...extra]=token.split('.');if(extra.length||!payload||!signature||!eq(signature,createHmac('sha256',secret).update('sofia-sender-v1:'+payload).digest('base64url')))return null;
 try{const d=JSON.parse(Buffer.from(payload,'base64url').toString());const phone=phoneDigits(d.phone);if(!phone||!Number.isSafeInteger(d.exp)||d.exp<now||d.exp>now+600000||!/^[-\w:.]{1,120}$/.test(d.conversation_id||''))return null;return {phone,conversation_id:d.conversation_id};}catch{return null;}
}
export async function context(request){
 if(request.method!=='POST')return {response:json({status:'method_not_allowed'},405)};
 const {SOFIA_API_SECRET,SOFIA_CHANNEL_SECRET,SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY}=process.env;
 if(!SOFIA_API_SECRET||SOFIA_API_SECRET.length<32||!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY)return {response:json({status:'not_configured'},503)};
 if(!eq(request.headers.get('authorization'),'Bearer '+SOFIA_API_SECRET))return {response:json({status:'unauthorized'},401)};
 let body;try{const raw=await request.text();if(raw.length>12000)throw Error();body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{return {response:json({status:'invalid_request'},400)};}
 // Um telefone/e-mail digitado pela cliente ou pela IA não autentica o titular.
 const sender=verifiedSender(body.sender_token,SOFIA_CHANNEL_SECRET);
 if(!sender)return {response:json({status:'identity_required',cliente:null})};
 const supplied=body.telefone?phoneDigits(body.telefone):sender.phone;
 if(supplied!==sender.phone)return {response:json({status:'identity_mismatch',cliente:null})};
 const admin=createClient(SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 return {admin,body,sender};
}
export async function lookup(admin,sender,email){
 const {data:contacts,error}=await admin.from('wiapy_purchase_contacts').select('user_id,payment_id').eq('phone_digits',sender.phone).limit(101);if(error)throw error;
 if(!contacts?.length)return {status:'not_found',profile:null};
 if(contacts.length>100)return {status:'ambiguous',profile:null};
 const {data:payments,error:te}=await admin.from('wiapy_transactions').select('user_id,payment_id,tier,status,amount_cents').in('payment_id',contacts.map(x=>x.payment_id)).eq('status','paid');if(te)throw te;
 const owners=[...new Set((payments||[]).filter(x=>contacts.some(c=>c.payment_id===x.payment_id&&c.user_id===x.user_id)).map(x=>x.user_id))];
 if(owners.length!==1)return {status:owners.length?'ambiguous':'not_found',profile:null};
 const {data:p,error:pe}=await admin.from('profiles').select('id,email,plan,active').eq('id',owners[0]).maybeSingle();if(pe)throw pe;
 if(!p||email&&String(email).trim().toLowerCase()!==p.email?.toLowerCase())return {status:'identity_mismatch',profile:null};
 return {status:'ok',profile:p};
}
export async function stateFor(admin,p,sender){
 const [pay,act,state,queue]=await Promise.all([
 admin.from('wiapy_transactions').select('tier,status,amount_cents').eq('user_id',p.id).limit(100),
 admin.from('app_user_activity').select('last_open_at,pwa_installed_at').eq('user_id',p.id).maybeSingle(),
 admin.from('sofia_customer_state').select('score,opt_out,last_offer_at').eq('user_id',p.id).maybeSingle(),
 admin.from('sofia_support_queue').select('category').eq('phone_digits',sender.phone).eq('status','open').limit(100)]);
 for(const r of [pay,act,state,queue])if(r.error)throw r.error;
 const rows=pay.data||[],vip=rows.some(x=>x.tier==='premium'&&x.status==='paid'&&x.amount_cents>0);
 const paid=rows.some(x=>x.tier==='basic'&&x.status==='paid');
 const plan=p.active?(vip?'premium':p.plan==='basic'&&paid?'basic':'review'):'inactive';
 return {plano:plan,compra_vip_aprovada:vip,compra_vip_pendente:null,pendencia_verificada:false,acesso_ativo:p.active===true,ultimo_acesso:act.data?.last_open_at||null,pwa_detectado:!!act.data?.pwa_installed_at,vip_score:state.data?.score||0,nao_ofertar:state.data?.opt_out||false,ultima_oferta:state.data?.last_offer_at||null,reembolso_aberto:(queue.data||[]).some(x=>x.category==='refund'),atendimento_em_fila:!!queue.data?.length,oferta_automatica_permitida:false};
}
export function fail(e){console.error('[sofia]',String(e?.code||'internal_error').slice(0,60));return json({status:'service_unavailable'},503);}
