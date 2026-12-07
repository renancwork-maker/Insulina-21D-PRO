import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyV6} from '../netlify/functions/lib/sofia-production.mjs';
// Frases de suporte (frustracao, envio, acesso) nunca podem esconder um pedido de reembolso ou uma pergunta de saude.
const REFUND={topic:'refund',category:'refund'};
const S=topic=>({topic,category:'technical'});

test('reembolso vence frustracao, envio e acesso',()=>{
 for(const f of ['quero reembolso','estou aguardando meu reembolso','ja falei que quero reembolso','prometeram reembolso e nada','me disseram que eu teria reembolso','quero cancelar, nao consigo acessar'])assert.deepEqual(classifyV6(f),REFUND,f);
});

test('pergunta de saude vence frustracao e envio',()=>{
 for(const f of ['posso tomar com diabetes?','ja disse que tenho diabetes, posso tomar?','voces disseram que era seguro pra diabetico','estou esperando resposta sobre minha dose de insulina'])assert.equal(classifyV6(f).topic,'safe_health',f);
});

test('emergencia continua em primeiro lugar',()=>{
 assert.deepEqual(classifyV6('nao consigo respirar'),{topic:'urgent_health'});
});

test('frases de suporte continuam classificadas, inclusive com o nome do produto',()=>{
 for(const [f,e] of [
  ['nao consigo entrar no app',S('access_problem')],
  ['nao recebi o link no whatsapp',S('delivery_question')],
  ['que absurdo, ninguem responde',S('frustration')],
  ['nao recebi o link do segredo da insulina',S('delivery_question')],
  ['nao consigo entrar no segredo da insulina',S('access_problem')],
 ])assert.deepEqual(classifyV6(f),e,f);
});
