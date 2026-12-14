import {createClient} from '@supabase/supabase-js';

const clientOptions = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};

export function normalizePhone(input) {
  const value = typeof input === 'string' ? input.trim() : '';
  if (value.length > 32 || !/^\+?[0-9(). -]+$/.test(value)) return null;
  const digits = value.replace(/\D/g,'');
  if (value.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (/^[1-9]\d9\d{8}$/.test(digits)) return `+55${digits}`;
  if (/^55[1-9]\d9\d{8}$/.test(digits)) return `+${digits}`;
  return null;
}

export function loginClients() {
  const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:secret,SUPABASE_PUBLISHABLE_KEY,SUPABASE_ANON_KEY} = process.env;
  const publicKey = SUPABASE_PUBLISHABLE_KEY || SUPABASE_ANON_KEY;
  if (!url || !secret || !publicKey) return null;
  return {db:createClient(url,secret,clientOptions),auth:createClient(url,publicKey,clientOptions).auth,secret};
}

export async function profileByPhone(db,phone) {
  const {data:id,error} = await db.rpc('clube_auth_user_by_phone',{p_phone:phone.slice(1)});
  if (error) throw error;
  if (!id) return null;
  const {data:profile,error:profileError} = await db.from('profiles').select('id,email,active').eq('id',id).maybeSingle();
  if (profileError) throw profileError;
  const adminEmails = (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map(email=>email.trim());
  if (!profile || (profile.email && adminEmails.includes(profile.email.toLowerCase()))) return null;
  return profile;
}

export async function sendWhatsAppCode(auth,phone) {
  const {error} = await auth.signInWithOtp({phone,options:{channel:'whatsapp',shouldCreateUser:false}});
  // Keep the same response during the provider's resend cooldown.
  if (error && error.status !== 429) throw error;
}

export async function verifyWhatsAppCode(auth,db,userId,phone,token) {
  const {data,error} = await auth.verifyOtp({phone,token,type:'sms'});
  if (error || !data?.session || data.user?.id !== userId ||
    String(data.user.phone || '').replace(/^\+/,'') !== phone.slice(1) || !data.user.phone_confirmed_at) return null;
  const session = data.session;
  const {session_id:id} = JSON.parse(Buffer.from(session.access_token.split('.')[1],'base64url'));
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '')) throw Error('missing_session_id');
  const {error:writeError} = await db.from('clube_verified_sessions').upsert({session_id:id,user_id:userId},{onConflict:'session_id'});
  if (writeError) throw writeError;
  return session;
}
