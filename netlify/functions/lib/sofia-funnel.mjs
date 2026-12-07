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
const vipReplies={meals:approved.meals,shopping:approved.shopping,start:approved.start,recipe_help:'No app, abra a receita e confira os ingredientes e o modo de preparo. Diga o nome da receita para eu orientar. Posso ajudar com os 14 cartões de receitas do app, omelete, tapioca e salada; para outros preparos, consulte a receita original no aplicativo.',recipe_omelete:'Para fazer uma omelete, bata os ovos, coloque numa frigideira antiaderente em fogo médio-baixo e cozinhe até firmar completamente. Use os ingredientes e quantidades da sua receita.',recipe_tapioca:'Espalhe a goma de tapioca hidratada em uma frigideira antiaderente, em fogo médio, até unir os grãos. Acrescente o recheio da receita e dobre. Se usar ovos, cozinhe-os completamente.',recipe_salad:'Lave e higienize os vegetais conforme o rótulo do produto próprio para alimentos. Escorra bem, monte a salada e mantenha refrigerada; coloque o molho perto da hora de servir.',vip_materials:'Abra https://app.digitalco.site/ e toque em Meus PDFs VIP. Confirme o e-mail da compra pelo próprio aplicativo, se solicitado. Lá estão os 8 bônus.'};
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
  if(topic==='greeting')return reply('vip','Oi! Aqui é a Sofia, do atendimento automatizado da DigitalCo 💚 Posso ajudar com o aplicativo, materiais VIP e receitas. Qual é sua dúvida?');
  if(topic==='vip_info')return reply('vip','Posso ajudar com o acesso aos materiais e orientações do VIP. Para consultar seu acesso ou bônus, abra https://app.digitalco.site/ e confirme seu e-mail no app. Não é necessário comprar novamente.');
  if(vipReplies[topic])return reply('vip',vipReplies[topic]);
  const recipe=recipeReply(topic);if(recipe)return reply('vip',recipe);
  return human('vip_human');
 }
 const canSell=sales&&!state.opt_out;
 const link=(test?'[Teste administrativo] ':'')+'Link do VIP: '+CHECKOUT+'\nSe já comprou o VIP, não pague novamente; peça a conferência da equipe.';
 if(topic==='greeting')return reply('essential',canSell?'Oi! Aqui é a Sofia, do atendimento automatizado da DigitalCo 💚 Como posso ajudar? Se quiser conhecer o plano VIP, escreva “Quero saber mais sobre o plano VIP”.':approved.greeting);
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

// V6 keeps entitlements, but never routes normal non-VIP conversation to a person.
export const ACCESS_HELP='Abra https://app.digitalco.site/ e utilize o mesmo e-mail informado na compra. Se precisar, use a opção de acesso/recuperação exibida na tela. Confira também a caixa de spam. Não envie senha, código de acesso ou dados de cartão por aqui.';
export function pauseV6(plan,pauses,now=Date.now()){
 return (pauses||[]).some(p=>p.paused&&(p.reason==='admin'||(plan==='premium'&&p.reason==='manual'&&Date.parse(p.updated_at)>now-10*60000)));
}
export function decideV6(input){
 const {plan,topic,category,event,state={},previous={},operationalOpen=false}=input;
 const reply=(kind,text,operational=null)=>({kind,text,...(operational?{operational}:{})});
 const human=()=>({kind:'human',category:'vip_human'});
 const vip=plan==='premium';
 if(state.stop_contact||event==='stop_contact'||['opt_out','offer_declined','opt_in'].includes(event))return decide(input);
 if(topic==='urgent_health')return reply('essential','Se houver risco imediato à saúde, ligue para o SAMU (192, no Brasil) ou procure um pronto atendimento agora. Não aguarde resposta pelo WhatsApp. Não posso avaliar emergências ou substituir atendimento médico.','urgent');
 if(topic==='bot_identity')return reply('essential','Sou a Sofia, atendimento automatizado da DigitalCo. Posso ajudar com acesso, compras e conteúdo do aplicativo.');
 if(topic==='calendar')return reply('essential','Abra https://app.digitalco.site/ com seu e-mail da compra. No Calendário dos 21 dias, o dia de hoje aparece circulado. Toque em qualquer dia para consultar o cardápio, as bebidas e a rotina. O checklist anterior aparece quando estiver registrado.');
 if(topic==='secret_mix')return reply('essential','Não precisa misturar as três receitas. Escolha uma delas, se for adequada para você, e use os ingredientes indicados nela. Quando houver opções de líquido, escolha apenas uma. No app, toque em “Veja aqui seu SEGREDO DA INSULINA” para conferir as quantidades e os cuidados. Qual das três receitas você está preparando?');
 if(topic==='secret_liquid')return reply('essential','Você escolhe apenas um dos líquidos listados na receita. Não é necessário juntar leite, água e chá. Cada preparo tem suas opções e cuidados; confira a receita em “Veja aqui seu SEGREDO DA INSULINA”. Qual delas você escolheu?');
 if(topic==='secret_recipes')return reply('essential','No app https://app.digitalco.site/ toque em “Veja aqui seu SEGREDO DA INSULINA”. Lá estão as três receitas originais, os chás e os shots, com ingredientes, líquidos e preparo. Escolha apenas uma das três receitas, se for adequada a você; não é necessário misturar todas. Consulte a rotina diariamente e siga uma alimentação equilibrada. Tomar apenas chá não garante resultados; nem a rotina completa garante emagrecimento ou controle da glicemia. Chás são opcionais e não substituem medicamentos.');
 if(topic==='refund'||category==='refund')return reply('essential','Entendo que você quer cancelar ou pedir reembolso. Para a equipe analisar seu caso, me informe por favor o motivo do pedido e o e-mail usado na compra. O pedido será encaminhado para análise; esta mensagem não confirma que o estorno já foi feito. Não envie senha, código de acesso ou dados de cartão.','refund');
 if(topic==='refund_info')return reply('essential','Consulte as condições de cancelamento e reembolso em https://app.digitalco.site/termos/ . Se deseja solicitar análise do seu caso, me informe o motivo do pedido e o e-mail usado na compra. O envio não significa que o estorno já foi concluído.');
 if(topic==='delivery_question')return reply('essential','Você tem razão em cobrar o que foi informado sobre o envio pelo WhatsApp. Vou ajudar a localizar o problema. Você chegou a receber alguma mensagem ou link por aqui? E qual e-mail usou na compra? Não envie senha, código ou dados de cartão.');
 if(topic==='frustration')return reply('essential','Entendo sua frustração — minhas respostas anteriores não resolveram e não vou repetir os mesmos passos. Para eu identificar onde está o bloqueio, me diga somente: você consegue abrir o aplicativo, mas o material aparece bloqueado, ou não consegue entrar na conta? Se puder, informe também o e-mail usado na compra. Não envie senha nem código.');
 if(topic==='payment_question')return reply('essential','Você precisa de ajuda com um pagamento já realizado ou quer saber como consultar uma compra? Se já pagou, não faça outro pagamento. Não envie dados de cartão, senha ou código.');
 if(topic==='purchase_access')return reply('essential',ACCESS_HELP+' Se o acesso continuar indisponível, diga “paguei e não recebi” para registrar a conferência.');
 if(topic==='privacy')return reply('essential','Para solicitar exclusão de conta ou de dados, siga as instruções em https://app.digitalco.site/exclusao-de-dados/ . Não envie senhas ou documentos por aqui.');
 if(topic==='safe_health')return reply('essential','Posso ajudar com o acesso e o preparo culinário das receitas do aplicativo. Alimentos não substituem insulina nem medicamentos; não altere seu tratamento sem orientação profissional. Para dúvidas sobre saúde, procure um profissional de saúde. Se sua dúvida é sobre uma receita, diga o nome dela.');
 if(topic==='purchase_claim'||category==='payment')return reply('essential','Entendi que você precisa de ajuda com uma compra. Não pague novamente. '+ACCESS_HELP+' Se mesmo assim o acesso não aparecer, sua solicitação ficará registrada para conferência administrativa.','payment');
 if(topic==='access_problem'||category==='technical'){
  if(['access_problem','purchase_access','password','delivery_question'].includes(previous.topic))return reply('essential','Entendi que o acesso ainda não funcionou. Para descobrir a causa, me diga qual destes pontos acontece agora: (1) o e-mail não é reconhecido; (2) você entra, mas o material fica bloqueado; (3) o link/mensagem do WhatsApp não chegou; ou (4) aparece uma mensagem de erro. Informe o e-mail usado na compra e, se houver, copie apenas o texto do erro — sem senha ou código.');
  return reply('essential',ACCESS_HELP+' O que aparece na tela: (1) o e-mail não é reconhecido; (2) você entra, mas o material fica bloqueado; (3) o link/mensagem do WhatsApp não chegou; ou (4) aparece uma mensagem de erro? Informe também o e-mail usado na compra. Não envie senha nem código.');
 }
 if(topic==='password'||topic==='access')return reply('essential',ACCESS_HELP);
 if(topic==='human_request')return vip?human():reply('essential','Posso ajudar por aqui, pelo atendimento automatizado da Sofia. Me diga se sua dúvida é sobre acesso, pagamento, reembolso ou conteúdo. Se houver uma solicitação que exija análise administrativa, vou registrá-la.');
 if(topic==='product_info')return reply('essential','O Clube do Segredo reúne uma rotina de 21 dias, cardápio e receitas culinárias para consultar no aplicativo. Você quer saber como acessar uma compra ou como encontrar as receitas?');
 if(operationalOpen&&(['greeting','clarify','funnel_yes','vip_info'].includes(topic)))return reply('essential','Vamos priorizar sua solicitação de compra ou reembolso. '+ACCESS_HELP+' Você pode me dizer se conseguiu entrar ou se o conteúdo continua bloqueado.');
 if(topic==='clarify'||topic==='other'||topic==='funnel_yes'){
  if(['secret_recipes','secret_mix','secret_liquid','calendar'].includes(previous.topic))return decideV6({...input,topic:previous.topic,category:null,event:null});
  if(previous.topic==='recipe_help'||/^receita_/.test(previous.topic||''))return reply('essential','Para eu orientar corretamente, me diga o nome exato da receita que está na tela. As quantidades e o líquido variam conforme a receita; não misture ingredientes por tentativa.');
  if(['purchase_claim','purchase_access','access_problem','password','delivery_question','frustration'].includes(previous.topic))return reply('essential',ACCESS_HELP+' Qual etapa não funcionou: o e-mail não é reconhecido, o material fica bloqueado depois de entrar, não chegou a mensagem/link do WhatsApp, ou aparece algum erro? Diga o e-mail da compra e o texto do erro (sem senha ou código).');
  if(topic==='clarify'&&previous.topic==='vip_info'&&!vip&&!operationalOpen&&!state.opt_out&&input.sales)return reply('commercial',BENEFITS+' Você quer saber sobre os benefícios ou o acesso?');
  return reply('essential','Claro! Me diga um pouco mais: você precisa acessar o aplicativo, resolver uma compra, encontrar uma receita ou saber como funciona o produto?');
 }
 if(plan==='unverified')return reply('essential',ACCESS_HELP+' Não é necessário comprar novamente para verificar seu acesso.');
 if(topic==='greeting')return reply(vip?'vip':'essential','Oi! Aqui é a Sofia, do atendimento automatizado da DigitalCo 💚 Como posso ajudar? Posso orientar sobre acesso, compras e receitas.');
 if(topic==='recipe_help'&&vip&&/^receita_\d{2}$/.test(previous.topic||'')){const last=recipeReply(previous.topic);if(last)return reply('vip',last);}
 if(topic==='recipe_help')return reply('essential','Se sua dúvida for sobre o Segredo da Insulina, abra o botão “Veja aqui seu SEGREDO DA INSULINA” no app. Escolha uma das três receitas, não misture todas. O líquido e as quantidades estão indicados em cada receita. Me diga o nome exato da receita que aparece no aplicativo, para eu identificar os ingredientes e o modo de preparo corretos. Cada receita tem suas próprias quantidades e líquido.');
 const result=decide({...input,sales:input.sales&&!operationalOpen});
 if(result.kind==='human')return reply('essential','Posso ajudar com acesso, compras e receitas. Diga o que você deseja fazer ou o nome da receita no aplicativo, para eu orientar sem inventar informações.');
 return result;
}
