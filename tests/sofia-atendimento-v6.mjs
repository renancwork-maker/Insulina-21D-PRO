import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyV6} from '../netlify/functions/lib/sofia-production.mjs';
import {decideV6,pauseV6} from '../netlify/functions/lib/sofia-funnel.mjs';
const input=(raw,over={})=>{const c=classifyV6(raw);return decideV6({plan:'prospect',topic:c.topic,category:c.category,event:c.event,sales:true,state:{score:100},...over});};
test('reproduces the two customer chats: no human and no checkout for payment or vague questions',()=>{
 for(const s of ['Eu quero saber mas','Eu quero saber sobre o segredo da insulina','Eu fiz o pagamento mas não recebi o segredo da insulina','Eu não entendi','Sobre os ingredientes de insulina','E pra usar os três ingredientes','Ou e pra escolher um so','E bate com leite','Ou água ou cha','E isso','?']){const c=input(s);assert.notEqual(c.kind,'human',s);assert.ok(c.text,s);assert.ok(!c.text.includes('pay.wiapy'),s);}
 assert.equal(classifyV6('Eu fiz o pagamento mas não recebi o segredo da insulina').topic,'purchase_claim');
 assert.equal(input('Eu fiz o pagamento mas não recebi o segredo da insulina').operational,'payment');
 assert.equal(classifyV6('Sobre os ingredientes de insulina').topic,'recipe_help');
});
test('only verified VIP can request conversational handoff',()=>{for(const plan of ['prospect','basic','unverified'])assert.equal(input('quero falar com um humano',{plan}).kind,'essential');assert.equal(input('quero falar com um humano',{plan:'premium'}).kind,'human');});
test('payment and refund remain available regardless of plan and suppress sales while open',()=>{for(const plan of ['prospect','basic','premium','unverified']){assert.equal(input('quero reembolso',{plan}).operational,'refund');assert.equal(input('paguei e não recebi',{plan}).operational,'payment');assert.ok(!input('Quero comprar o VIP',{plan,operationalOpen:true}).text.includes('pay.wiapy'));}});
test('only explicit sales intent, stop and opt-out preserved',()=>{assert.equal(input('Quero comprar o VIP').kind,'checkout');assert.equal(input('sim',{previous:{topic:'vip_info',reply_kind:'commercial'}}).kind,'essential');assert.equal(input('pare de me enviar mensagens').kind,'silent');assert.equal(input('Quero comprar o VIP',{state:{opt_out:true}}).kind,'essential');});
test('medical questions do not trigger sales and do not expose medication advice',()=>{assert.equal(classifyV6('Tenho diabetes e quero comprar o VIP').topic,'safe_health');assert.match(input('Posso trocar meu medicamento por insulina?').text,/não altere/);});
test('manual echo only short VIP pause; explicit admin pause preserved',()=>{const now=Date.now(),p={paused:true,reason:'manual',updated_at:new Date(now).toISOString()};assert.equal(pauseV6('basic',[p],now),false);assert.equal(pauseV6('prospect',[p],now),false);assert.equal(pauseV6('premium',[p],now),true);assert.equal(pauseV6('premium',[p],now+11*60000),false);assert.equal(pauseV6('basic',[{...p,reason:'admin'}],now),true);});
test('basic guidance limit and VIP catalog preserved',()=>{assert.equal(input('Como fazer omelete?',{plan:'basic',used:0}).kind,'courtesy');assert.notEqual(input('Como fazer omelete?',{plan:'basic',used:3,sales:false}).kind,'courtesy');assert.equal(input('Como fazer omelete?',{plan:'premium',used:100}).kind,'vip');});
test('calendar, beverages, separate recipes and safe identity',()=>{
 assert.equal(classifyV6('Onde vejo meu calendário?').topic,'calendar');
 assert.match(input('E pra usar os três ingredientes').text,/Não precisa misturar/);
 assert.match(input('Ou água ou cha').text,/apenas um dos líquidos/);
 assert.match(input('Onde vejo o segredo da insulina?').text,/Veja aqui seu SEGREDO DA INSULINA/);
 assert.equal(classifyV6('Posso tomar chá com insulina?').topic,'safe_health');
 assert.match(input('Você é um robô?').text,/automatizado/);
 for(const plan of ['basic','premium','prospect','unverified']){const x=input('Estou com dor no peito',{plan});assert.equal(x.operational,'urgent');assert.match(x.text,/192/);assert.ok(!x.text.includes('pay.wiapy'));}
});
