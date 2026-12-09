import {randomBytes,createHmac} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {accountFromCookie,actorKey} from './lib/vip-sessions.mjs';
const COOKIE='clube_profile_device_v1';
const reply=(body,status=200,cookie)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(cookie?{'Set-Cookie':`${COOKIE}=${cookie}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000`}:{})}});
const deviceFrom=r=>(r.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v));
const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// Store only the existing protocol fields, never a name, email, password, photo or payment details.
export function cleanSnapshot(s){
 if(!plain(s)||s.backupConsent!==true)throw Error('consent_required');
 let profile=null,journey=null;
 if(s.profile!==null){const p=s.profile;if(!plain(p)||!Number.isInteger(p.age)||!number(p.age,18,110)||!number(p.weight_kg,35,220)||!number(p.height_cm,120,210)||!['low','light','moderate'].includes(p.activity)||typeof p.needs_review!=='boolean')throw Error('invalid_profile');
 const choices={};for(const [k,v] of Object.entries(p.weekly_choices||{})){if(!/^(?:fruit-)?[1-7]-[0-3]$/.test(k)||!(number(v,0,3)||typeof v==='string'&&v.length<=30))continue;choices[k]=v;}
 profile={age:p.age,weight_kg:p.weight_kg,height_cm:p.height_cm,activity:p.activity,needs_review:p.needs_review,weekly_choices:choices,photos_decision:'skipped',consent_at:typeof p.consent_at==='string'?p.consent_at.slice(0,40):null};}
 if(s.journey!==null){if(!plain(s.journey)||!date(s.journey.start_date)||typeof s.journey.ingredients_confirmed!=='boolean')throw Error('invalid_journey');journey={start_date:s.journey.start_date,ingredients_confirmed:s.journey.ingredients_confirmed};}
 const checkins=[];if(!Array.isArray(s.checkins)||s.checkins.length>400)throw Error('invalid_checkins');for(const c of s.checkins){if(!plain(c)||!date(c.reference_date)||!plain(c.answers))throw Error('invalid_checkin');const answers={};for(const [k,v] of Object.entries(c.answers)){if(/^[a-z_]{1,30}$/.test(k)&&typeof v==='string'&&v.length<=80)answers[k]=v;}checkins.push({reference_date:c.reference_date,answers});}
 return {profile,journey,checkins,backupConsent:true};
}
export default async function handler(request){
 if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
 const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY:key}=process.env;if(!SUPABASE_URL||!key)return reply({error:'unavailable'},503);
 const id=accountFromCookie(request,key,'account');if(!id)return reply({error:'access_required'},401);
 let body;try{const text=await request.text();if(text.length>100000)return reply({error:'too_large'},413);body=JSON.parse(text);}catch{return reply({error:'invalid_request'},400);}
 if(body?.actor!==actorKey(key,id))return reply({error:'identity_mismatch'},403);
 if(!['load','save','delete'].includes(body?.action))return reply({error:'invalid_request'},400);
 let device=deviceFrom(request);const fresh=!/^[a-f0-9]{64}$/.test(device);if(fresh){if(body.action!=='load')return reply({error:'device_required'},409);device=randomBytes(32).toString('hex');}
 const deviceHash=createHmac('sha256',key).update('clube-profile-device-v1:'+device).digest('hex');
 const db=createClient(SUPABASE_URL,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
 const {data:p,error:pe}=await db.from('profiles').select('active').eq('id',id).maybeSingle();if(pe)throw pe;if(!p||p.active!==true)return reply({error:'access_required'},403);
 const {data:paid,error:payErr}=await db.from('wiapy_transactions').select('payment_id').eq('user_id',id).eq('status','paid').in('tier',['basic','premium']).limit(1);if(payErr)throw payErr;if(!paid?.length)return reply({error:'access_required'},403);
 const {data:legacy,error:le}=await db.from('clube_legacy_access').select('user_id').eq('user_id',id).maybeSingle();if(le)throw le;if(!legacy)return reply({error:'verification_required'},403);
 const table='clube_simple_device_backups';
 if(body.action==='load'){const {data,error}=await db.from(table).select('snapshot,revision').eq('user_id',id).eq('device_hash',deviceHash).maybeSingle();if(error)throw error;return reply({ok:true,snapshot:data?.snapshot??null,revision:data?.revision??0},200,device);}
 if(body.action==='delete'){const {error}=await db.from(table).delete().eq('user_id',id).eq('device_hash',deviceHash);if(error)throw error;return reply({ok:true});}
 let snapshot;try{snapshot=cleanSnapshot(body.snapshot);}catch{return reply({error:'invalid_snapshot'},400);}
 if(!Number.isSafeInteger(body.revision)||body.revision<0)return reply({error:'invalid_revision'},400);
 // Optimistic locking: a stale tab cannot overwrite a newer profile or journey.
 const revision=body.revision+1;
 const values={snapshot,revision,updated_at:new Date().toISOString()};
 let result;if(body.revision===0)result=await db.from(table).insert({user_id:id,device_hash:deviceHash,...values}).select('revision').single();else result=await db.from(table).update(values).eq('user_id',id).eq('device_hash',deviceHash).eq('revision',body.revision).select('revision').maybeSingle();
 if(result.error?.code==='23505'||(!result.error&&!result.data))return reply({error:'conflict'},409);if(result.error)throw result.error;
 return reply({ok:true,revision:result.data.revision});
 }catch{return reply({error:'unavailable'},503);}
}
export const config={path:'/api/simple-profile-backup'};
