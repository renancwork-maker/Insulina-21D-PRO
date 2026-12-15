import {json} from './lib/fase2.mjs';
import {loginClients,normalizeEmail,profileByEmail,sendEmailCode,verifyEmailCode} from './lib/email-login.mjs';
export default async function(req){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 let b;try{b=await req.json();}catch{return json({error:'invalid_json'},400)}
 if (!['send','verify'].includes(b?.action)) return json({error:'invalid_action'},400);
 const email=normalizeEmail(b.email);if(!email)return json({error:'invalid_email'},400);
 const code=typeof b.code==='string'?b.code.trim():'';
 if(b.action==='verify'&&!/^\d{6,10}$/.test(code))return json({error:'invalid_code'},401);
 const clients=loginClients();if(!clients)return json({error:'not_configured'},503);
 const {db,auth}=clients;
 try{const p=await profileByEmail(db,email);
  if(!p||p.active!==true)return b.action==='send'?json({ok:true}):json({error:'invalid_code'},401);
  if(b.action==='send'){await sendEmailCode(auth,email);return json({ok:true});}
  const session=await verifyEmailCode(auth,db,p.id,email,code);
  if(!session)return json({error:'invalid_code'},401);
  return json({access_token:session.access_token});
 }catch(e){console.error('[fase2-login]',String(e?.code||'error'));return json({error:'service_unavailable'},503);}
}
export const config={path:'/api/fase2-login'};
