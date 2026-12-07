import test from 'node:test';
import assert from 'node:assert/strict';
import {mask,cleanName,byName} from '../netlify/functions/lib/sofia-name-lookup.mjs';

const db=(rows,calls=[],error=null)=>({from(t){assert.equal(t,'profiles');const q={select(cols){calls.push(['select',cols]);return q},ilike(col,val){calls.push(['ilike',col,val]);return q},limit:async n=>{calls.push(['limit',n]);return {data:rows,error}}};return q}});

test('mask hides most of the e-mail and rejects malformed values',()=>{
 assert.equal(mask('renata.silva@gmail.com'),'re***@gm***.com');
 assert.equal(mask('ab@hotmail.com.br'),'ab***@ho***.com.br');
 for(const v of ['', null, 'semarroba', '@gmail.com', 'a@b', 'a@.com'])assert.equal(mask(v),null,String(v));
});

test('cleanName normalizes spaces and limits size',()=>{
 assert.equal(cleanName('  Maria   da\tSilva  '),'Maria da Silva');
 assert.equal(cleanName('a'.repeat(300)).length,150);
});

test('byName requires a full name with letters only and never queries otherwise',async()=>{
 for(const n of ['Maria','','   ','Maria 123','maria@gmail.com','Ana_% Silva','<script> x'])assert.deepEqual(await byName({from(){assert.fail('must not query: '+n)}},n),{status:'name_invalid'});
});

test('byName finds a unique profile and returns only the masked e-mail',async()=>{
 const calls=[];const r=await byName(db([{email:'joana.souza@gmail.com',active:true}],calls),'  Joana   Souza ');
 assert.deepEqual(r,{status:'found_by_name',email_mascarado:'jo***@gm***.com',acesso_ativo:true});
 assert.ok(!JSON.stringify(r).includes('joana.souza@gmail.com'));
 assert.deepEqual(calls,[['select','email,active'],['ilike','name','Joana Souza'],['limit',2]]);
});

test('byName accepts accents, apostrophes and hyphens',async()=>{
 const calls=[];const r=await byName(db([{email:'jose@uol.com.br',active:false}],calls),"José D'Ávila-Ramos");
 assert.equal(r.status,'found_by_name');assert.equal(r.acesso_ativo,false);
 assert.equal(calls[1][2],"José D'Ávila-Ramos");
});

test('byName reports not_found and ambiguous without leaking e-mails',async()=>{
 assert.deepEqual(await byName(db([]),'Maria Silva'),{status:'not_found'});
 assert.deepEqual(await byName(db(null),'Maria Silva'),{status:'not_found'});
 const r=await byName(db([{email:'a1@x.com',active:true},{email:'a2@y.com',active:true}]),'Maria Silva');
 assert.deepEqual(r,{status:'ambiguous'});
});

test('byName propagates database errors',async()=>{
 await assert.rejects(()=>byName(db(null,[],{code:'42501'}),'Maria Silva'));
});
