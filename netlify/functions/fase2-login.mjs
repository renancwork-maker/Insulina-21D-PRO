import {createClient} from '@supabase/supabase-js';
import {admin,checked,json} from './lib/fase2.mjs';
export default async function(req){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 let b;try{b=await req.json();}catch{return json({error:'invalid_json'},400)}
 const email=String(b.email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!['send','verify'].includes(b.action))return json({error:'invalid_input'},400);
 const key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY;if(!key)return json({error:'not_configured'},503);
 try{const db=admin(),p=checked(await db.from('profiles').select('id,active').eq('email',email).maybeSingle());
  if(!p||p.active!==true)return b.action==='send'?json({ok:true}):json({error:'invalid_code'},401);
  const auth=createClient(process.env.SUPABASE_URL,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  if(b.action==='send'){const {error}=await auth.auth.signInWithOtp({email,options:{shouldCreateUser:false}});if(error&&![400,429].includes(error.status))throw error;return json({ok:true});}
  if(!/^\d{6,10}$/.test(String(b.code||'')))return json({error:'invalid_code'},401);
  const {data,error}=await auth.auth.verifyOtp({email,token:String(b.code),type:'email'});
  if(error||!data?.session||data.user?.id!==p.id)return json({error:'invalid_code'},401);
  // Registra a mesma prova de propriedade do e-mail usada pela aplicação original.
  const sid=JSON.parse(Buffer.from(data.session.access_token.split('.')[1],'base64url')).session_id;
  if(!/^[0-9a-f-]{36}$/i.test(sid||''))throw Error('missing_session_id');
  const v=await db.from('clube_verified_sessions').upsert({session_id:sid,user_id:p.id},{onConflict:'session_id'});if(v.error)throw v.error;
  return json({access_token:data.session.access_token});
 }catch(e){console.error('[fase2-login]',String(e?.code||'error'));return json({error:'service_unavailable'},503);}
}
export const config={path:'/api/fase2-login'};
