import {recipeReply} from './sofia-recipe-catalog.mjs';
import {CHECKOUT} from './sofia-commercial.mjs';
import {approved,localPhone,adminTestPhone,productionIdentity} from './sofia-production.mjs';
export const LIMIT=3, THRESHOLD=70;
export const POINTS={human_interest:20,extra_recipes:25,vip_benefits:30,vip_price:40,checkout_requested:70};
export const BENEFITS='O VIP inclui atendimento automatizado pelo WhatsApp 24 horas, ajuda com receitas e dúvidas de preparo, 8 materiais bônus e acesso vitalício ao conteúdo. Atendimento humano conforme disponibilidade. Pagamento único de R$ 67,00, sem mensalidade.';
export const variants=p=>{const n=localPhone(p);if(!n)return [];if(/^\d{2}9[6-9]\d{7}$/.test(n))return [n,n.slice(0,2)+n.slice(3)];if(/^\d{2}[6-9]\d{7}$/.test(n))return [n,n.slice(0,2)+'9'+n.slice(2)];return [n];};
export const contactKey=p=>{const a=variants(p);return a.length?'55'+a.sort((x,y)=>x.length-y.length)[0]:p;};
export const phoneVariants=p=>variants(p).map(n=>'55'+n);
export async function funnelIdentity(db,env,phone){
 if(adminTestPhone(env,phone)){const x=await productionIdentity(db,env,phone);return x||{plan:'unverified',id:null};}
 const forms=variants(phone);if(!forms.length)return {plan:'unverified',id:null};
 const c=await db.from('wiapy_purchase_contacts').select('user_id,payment_id').in('phone_digits',forms).limit(101);if(c.error)throw c.error;
 if(!c.data?.length)return {plan:'prospect',id:null};
 const owners=new Set(c.data.map(x=>x.user_id));if(c.data.length>100||owners.size!==1)return {plan:'unverified',id:null};
 const id=[...owners][0];const [p,t]=await Promise.all([db.from('profiles').select('id,plan,active').eq('id',id).maybeSingle(),db.from('wiapy_transactions').select('payment_id,user_id,status,tier,amount_cents').eq('user_id',id).limit(101)]);
 if(p.error||t.error)throw p.error||t.error;
 const rows=t.data||[];if(!p.data||p.data.active!==true||rows.length>100)return {plan:'unverified',id:null};
 const paid=rows.filter(x=>x.status==='paid'&&x.amount_cents>0);if(!paid.some(x=>c.data.some(y=>y.payment_id===x.payment_id&&y.user_id===id)))return {plan:'unverified',id:null};
 const vip=paid.some(x=>x.tier==='premium');const basic=paid.some(x=>x.tier==='basic');
 // Do not sell again on plan/payment conflicts or known unresolved premium attempts.
 if(p.data.plan==='premium'&&vip)return {id,plan:'premium'};
 if(p.data.plan==='basic'&&basic&&!vip&&!rows.some(x=>x.tier==='premium'&&!['refunded','chargedback'].includes(x.status)))return {id,plan:'basic'};
 return {plan:'unverified',id:null};
}
export function nextState(prior,event){
 const signals=new Set((prior?.signals||[]).filter(x=>Object.hasOwn(POINTS,x)));
 let opt_out=prior?.opt_out===true, stop_contact=prior?.stop_contact===true;
 if(['opt_out','offer_declined','stop_contact'].includes(event))opt_out=true;
 if(event==='stop_contact')stop_contact=true;
 if(event==='opt_in'&&!stop_contact){opt_out=false;signals.clear();}
 if(Object.hasOwn(POINTS,event||'')&&!opt_out)signals.add(event);
 return {signals:[...signals],score:Math.min(100,[...signals].reduce((n,x)=>n+POINTS[x],0)),opt_out,stop_contact};
}
const essential=new Set(['access','install']);
const extra=new Set(['meals','shopping','start','recipe_help','recipe_omelete','recipe_tapioca','recipe_salad','vip_materials']);
const vipReplies={meals:approved.meals,shopping:approved.shopping,start:approved.start,recipe_help:'No app, abra a receita e confira os ingredientes e o modo de preparo. Diga o nome da receita para eu orientar. Posso ajudar com os 14 cartões de receitas do app, omelete, tapioca e salada; outros preparos serão encaminhados à equipe.',recipe_omelete:'Para fazer uma omelete, bata os ovos, coloque numa frigideira antiaderente em fogo médio-baixo e cozinhe até firmar completamente. Use os ingredientes e quantidades da sua receita.',recipe_tapioca:'Espalhe a goma de tapioca hidratada em uma frigideira antiaderente, em fogo médio, até unir os grãos. Acrescente o recheio da receita e dobre. Se usar ovos, cozinhe-os completamente.',recipe_salad:'Lave e higienize os vegetais conforme o rótulo do produto próprio para alimentos. Escorra bem, monte a salada e mantenha refrigerada; coloque o molho perto da hora de servir.',vip_materials:'Abra https://app.digitalco.site/ e toque em Meus PDFs VIP. Confirme o e-mail da compra pelo próprio aplicativo, se solicitado. Lá estão os 8 bônus.'};
export function decide({plan,topic,category,event,state={},used=0,recentOffer=false,sales=false,test=false}){
 const reply=(kind,text)=>({kind,text});const human=(category='other')=>({kind:'human',category});
 if(event==='stop_contact'||state.stop_contact)return {kind:'silent'};
 if(event==='opt_out'||event==='offer_declined')return reply('essential','Tudo bem! Não vou enviar ofertas. Se precisar de suporte, continue por aqui.');
 if(event==='opt_in')return reply('essential','Certo! Você pode perguntar sobre o VIP quando quiser.');
 if(category&&category!=='commercial')return human(category);
 if(topic==='funnel_yes')return reply('essential','Claro! Você quer saber sobre o VIP, acessar o aplicativo ou falar com a equipe?');
 if(topic==='thanks')return reply('essential',approved.thanks);
 if(essential.has(topic))return reply('essential',approved[topic]);
 if(plan==='unverified')return human('other');
 if(plan==='premium'){
  if(topic==='greeting')return reply('vip','Olá! Sou a Sofia, assistente virtual DigitalCo 💚 Posso ajudar com o aplicativo, materiais VIP e receitas. Qual é sua dúvida?');
  if(topic==='vip_info')return reply('vip','Posso ajudar com o acesso aos materiais e orientações do VIP. Para consultar seu acesso ou bônus, abra https://app.digitalco.site/ e confirme seu e-mail no app. Não é necessário comprar novamente.');
  if(vipReplies[topic])return reply('vip',vipReplies[topic]);
  const recipe=recipeReply(topic);if(recipe)return reply('vip',recipe);
  return human('vip_human');
 }
 const canSell=sales&&!state.opt_out;
 const link=(test?'[Teste administrativo] ':'')+'Link do VIP: '+CHECKOUT+'\nSe já comprou o VIP, não pague novamente; peça a conferência da equipe.';
 if(topic==='greeting')return reply('essential',canSell?'Olá! Sou a Sofia, assistente virtual DigitalCo 💚 Como posso ajudar? Se quiser conhecer o plano VIP, escreva “Quero saber mais sobre o plano VIP”.':approved.greeting);
 if(topic==='vip_info'){
  if(!canSell)return reply('essential','Posso ajudar com informações gerais e suporte de acesso. Se você já comprou o VIP e precisa liberar o acesso, peça a conferência da equipe.');
  if(event==='checkout_requested')return reply('checkout',BENEFITS+'\n'+link);
  if(state.score>=THRESHOLD&&!recentOffer)return reply('offer',BENEFITS+'\nQuer liberar os benefícios? '+link);
  return reply('commercial',BENEFITS+'\nQuer que eu envie o link de compra? Se não quiser ofertas, escreva “não quero ofertas”.');
 }
 if(extra.has(topic)||/^receita_\d{2}$/.test(topic)){
  if(plan==='prospect')return reply('essential','Para consultar os conteúdos de uma compra, entre em https://app.digitalco.site/ com seu e-mail. Se já comprou e não consegue acessar, peça ajuda por aqui.');
  if(used<LIMIT)return reply('courtesy',`Orientação de cortesia ${used+1}/${LIMIT}. ${approved[topic]||'Abra a receita no aplicativo e consulte os ingredientes e o modo de preparo.'} As orientações extras de preparo pelo WhatsApp são um benefício VIP; acesso, pagamentos e reembolsos continuam com suporte.`);
  if(canSell&&state.score>=THRESHOLD&&!recentOffer)return reply('offer','Você utilizou as 3 orientações extras de cortesia. '+BENEFITS+'\n'+link);
  return reply('limit',canSell?'Você utilizou as 3 orientações extras de cortesia. O conteúdo do plano continua disponível no app. Para acompanhamento de receitas pelo WhatsApp, conheça o VIP. Quer saber os benefícios? O suporte de acesso, cobrança e reembolso continua disponível.':'Você utilizou as 3 orientações extras de cortesia. O conteúdo do plano continua disponível no app; suporte de acesso, cobrança e reembolso permanece disponível.');
 }
 return human('other');
}
