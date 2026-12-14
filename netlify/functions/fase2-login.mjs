import {json} from './lib/fase2.mjs';
import {loginClients,normalizePhone,profileByPhone,sendWhatsAppCode,verifyWhatsAppCode} from './lib/whatsapp-login.mjs';
export default async function(req){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 let b;try{b=await req.json();}catch{return json({error:'invalid_json'},400)}
 if (!['send','verify'].includes(b?.action)) return json({error:'invalid_action'},400);
 const phone=normalizePhone(b.phone);if(!phone)return json({error:'invalid_phone'},400);
 const code=typeof b.code==='string'?b.code.trim():'';
 if(b.action==='verify'&&!/^\d{6,10}$/.test(code))return json({error:'invalid_code'},401);
 const clients=loginClients();if(!clients)return json({error:'not_configured'},503);
 const {db,auth}=clients;
 try{const p=await profileByPhone(db,phone);
  if(!p||p.active!==true)return b.action==='send'?json({ok:true}):json({error:'invalid_code'},401);
  if(b.action==='send'){await sendWhatsAppCode(auth,phone);return json({ok:true});}
  const session=await verifyWhatsAppCode(auth,db,p.id,phone,code);
  if(!session)return json({error:'invalid_code'},401);
  return json({access_token:session.access_token});
 }catch(e){console.error('[fase2-login]',String(e?.code||'error'));return json({error:'service_unavailable'},503);}
}
export const config={path:'/api/fase2-login'};
