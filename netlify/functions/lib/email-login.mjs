import {createClient} from '@supabase/supabase-js';

const clientOptions = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};

export function normalizeEmail(input) {
  const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function loginClients() {
  const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:secret,SUPABASE_PUBLISHABLE_KEY,SUPABASE_ANON_KEY} = process.env;
  const publicKey = SUPABASE_PUBLISHABLE_KEY || SUPABASE_ANON_KEY;
  if (!url || !secret || !publicKey) return null;
  return {db:createClient(url,secret,clientOptions),auth:createClient(url,publicKey,clientOptions).auth,secret};
}

export async function profileByEmail(db,email) {
  const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(normalizeEmail);
  if (adminEmails.includes(email)) return null;
  const {data,error} = await db.from('profiles').select('id,email,active').eq('email',email).maybeSingle();
  if (error) throw error;
  return data;
}

export async function sendEmailCode(auth,email) {
  const {error} = await auth.signInWithOtp({email,options:{shouldCreateUser:false}});
  // Match the public response for a missing account and while resends are limited.
  if (error && ![400,429].includes(error.status)) throw error;
}

export async function verifyEmailCode(auth,db,userId,email,token) {
  const {data,error} = await auth.verifyOtp({email,token,type:'email'});
  if (error || !data?.session || data.user?.id !== userId || normalizeEmail(data.user.email) !== email || !data.user.email_confirmed_at) return null;
  const session = data.session;
  const {session_id:id} = JSON.parse(Buffer.from(session.access_token.split('.')[1],'base64url'));
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '')) throw Error('missing_session_id');
  const {error:writeError} = await db.from('clube_verified_sessions').upsert({session_id:id,user_id:userId},{onConflict:'session_id'});
  if (writeError) throw writeError;
  return session;
}
