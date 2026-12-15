import {createClient} from '@supabase/supabase-js';
import {timingSafeEqual} from 'node:crypto';
export const PRODUCT='6b19bca9fb6a0fc44c9c24ca',CHECKOUT='https://pay.wiapy.com/sVqdPzQ_RN5',ACCESS='https://digitalco.site/fase-2';
export const json=(o,status=200)=>Response.json(o,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export const admin=()=>createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
export const checked=r=>{if(r.error)throw r.error;return r.data;};
export const enabled=()=>process.env.WIAPY_FASE2_ENABLED==='true';
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const elapsed=(a,b)=>Math.floor((Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000);
export function authorized(value,secret){const a=Buffer.from(value||''),b=Buffer.from(secret||'');return b.length>=16&&a.length===b.length&&timingSafeEqual(a,b);}
// The authenticated Wiapy payload contains the actual product and checkout IDs.
// A configured checkout ID is an optional extra restriction, not a dependency.
export function isPhase2Event(b,checkoutExpected=process.env.WIAPY_FASE2_CHECKOUT_ID){
 return (Array.isArray(b?.products)&&b.products.some(p=>p?.id===PRODUCT))||Boolean(checkoutExpected&&b?.checkout?.id===checkoutExpected);
}
export function paymentEvent(b,checkoutExpected){
 const p=b?.payment,c=b?.checkout;if(!p||!['paid','refunded','chargedback'].includes(p.status))return {ignored:'not_final'};
 if(!isPhase2Event(b,checkoutExpected))return {ignored:'other_product_or_checkout'};
 if(!Array.isArray(b.products)||b.products.length!==1||b.products[0]?.id!==PRODUCT)throw Error('invalid_product_combination');
 if(typeof c?.id!=='string'||!/^[-a-zA-Z0-9_]{1,128}$/.test(c.id)||(checkoutExpected&&c.id!==checkoutExpected))throw Error('invalid_checkout');
 const email=String(b.customer?.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof p.id!=='string'||!/^[-a-zA-Z0-9_]{1,128}$/.test(p.id))throw Error('invalid_identity');
 if(p.type!=='payment'||(p.status==='paid'&&(c.amount!==990||p.amount!==990)))throw Error('invalid_amount_or_type');
 return {p_id:p.id,p_product:PRODUCT,p_checkout:c.id,p_email:email,p_status:p.status};
}
export async function access(db,user){
 const email=String(user.email||'').toLowerCase();
 const p=checked(await db.from('profiles').select('id,email,active,plan').eq('id',user.id).maybeSingle());
 if(!p||p.active!==true||String(p.email).toLowerCase()!==email||!user.email_confirmed_at)return {paid:false,test:false,vip:false,active:false};
 // Match pending payment only to verified owner; never reassign a previously linked payment.
 checked(await db.from('fase2_payments').update({user_id:user.id}).eq('email',email).is('user_id',null).eq('status','paid'));
 const [orders,test]=await Promise.all([db.from('fase2_payments').select('payment_id').eq('user_id',user.id).eq('status','paid').limit(1),db.from('fase2_test_grants').select('user_id').eq('user_id',user.id).gt('expires_at',new Date().toISOString()).maybeSingle()]);
 return {paid:checked(orders).length>0,test:!!checked(test),vip:p.plan==='premium',active:true};
}
export function onboarding(b){
 const num=(k,min,max,int=false)=>{const v=b[k];if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(int&&!Number.isInteger(v)))throw Error('invalid_'+k);return v;};
 if(b.consent!==true||!['female','male','unspecified'].includes(b.sex)||!['low','light','moderate'].includes(b.activity)||typeof b.needs_review!=='boolean')throw Error('invalid_profile');
 return {weight_kg:num('weight_kg',30,350),height_cm:num('height_cm',120,230),age:num('age',18,110,true),sex:b.sex,activity:b.activity,diet_pct:num('diet_pct',0,100,true),water_pct:num('water_pct',0,100,true),exercise_pct:num('exercise_pct',0,100,true),needs_review:b.needs_review};
}
export function checkin(b,start,dayNow=today()){
 if(!Number.isInteger(b.day)||b.day<22||b.day>42||b.day>22+elapsed(dayNow,start)||typeof b.diet!=='boolean'||!Number.isInteger(b.water_ml)||b.water_ml<0||b.water_ml>10000||!Number.isInteger(b.activity_min)||b.activity_min<0||b.activity_min>180)throw Error('invalid_checkin');
 return {day:b.day,diet:b.diet,water_ml:b.water_ml,activity_min:b.activity_min};
}
export async function sendDelivery(db,id){
 if(process.env.FASE2_PURCHASE_EMAIL_ENABLED==='false')return 'disabled';
 if(!process.env.RESEND_API_KEY||!process.env.RESEND_FROM_EMAIL)throw Error('delivery_not_configured');
 if(!checked(await db.rpc('fase2_claim_email',{p_id:id})))return 'not_claimed';
 const row=checked(await db.from('fase2_payments').select('email,status').eq('payment_id',id).single());if(row.status!=='paid')return 'revoked';
 const text=`Parabéns por continuar sua jornada com o Clube do Segredo! 💚\n\nSeu pagamento da Fase 2 foi confirmado. São mais 21 dias de receitas, planejamento alimentar e acompanhamento.\n\nAcesse: ${ACCESS}\n\n1. Informe o mesmo e-mail usado na conta da Fase 1 e na compra.\n2. Digite o código recebido por e-mail. Se o código não aparecer, confira Spam ou Lixo Eletrônico.\n3. Responda ao questionário e atualize seus dados para iniciar no Dia 22.\n\nSe o código não chegar ou se você comprou com um e-mail diferente do seu cadastro, escreva para suporte@digitalco.site.\n\nEstamos muito felizes em continuar ao seu lado!\nEquipe Clube do Segredo — DigitalCo.`;
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`fase2-${id}`},body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL,to:[row.email],subject:'Parabéns! Pagamento da Fase 2 confirmado 💚',text})});
 if(!r.ok)throw Error('delivery_http_'+r.status);
 checked(await db.from('fase2_payments').update({email_sent_at:new Date().toISOString()}).eq('payment_id',id));return 'sent';
}

export function referralDestination(raw=process.env.FASE2_REFERRAL_URL){try{const u=new URL(raw);if(u.protocol==='https:'&&!u.username&&!u.password&&u.hostname&&!u.pathname.startsWith('/api/')&&!u.pathname.startsWith('/fase-2'))return u.href;}catch{}return null;}
