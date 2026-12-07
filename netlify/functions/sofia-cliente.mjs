import {context,lookup,stateFor,json,fail} from './lib/sofia.mjs';
import {byName} from './lib/sofia-name-lookup.mjs';
export default async function handler(req){try{
 const c=await context(req);if(c.response)return c.response;
 const {admin,body,sender}=c;
 const match=await lookup(admin,sender,body.email);
 if(match.profile)return json({status:'ok',cliente:{...await stateFor(admin,match.profile,sender),email_acesso:match.profile.email}});
 if(body.nome_completo&&match.status!=='identity_mismatch')return json({...await byName(admin,body.nome_completo),cliente:null});
 return json({status:match.status,cliente:null,pedir_nome_completo:match.status!=='identity_mismatch'});
}catch(e){return fail(e)}}
