import {admin,access,checked,enabled,json,onboarding,checkin,today,elapsed,CHECKOUT,referralDestination} from './lib/fase2.mjs';
export default async function handler(req){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 const bearer=/^Bearer (\S+)$/i.exec(req.headers.get('authorization')||'');if(!bearer)return json({error:'authentication_required'},401);
 let b;try{b=await req.json();}catch{return json({error:'invalid_json'},400);}
 try{const db=admin(),{data,error}=await db.auth.getUser(bearer[1]);if(error||!data?.user?.id)return json({error:'invalid_session'},401);const u=data.user,id=u.id;let sid;try{sid=JSON.parse(Buffer.from(bearer[1].split('.')[1],'base64url')).session_id;}catch{return json({error:'invalid_session'},401);}if(!/^[0-9a-f-]{36}$/i.test(sid||''))return json({error:'invalid_session'},401);const verified=checked(await db.from('clube_verified_sessions').select('session_id').eq('user_id',id).eq('session_id',sid).maybeSingle());if(!verified)return json({error:'verification_required'},401);
 if(b.action==='erase'||b.action==='leave_mural'){for(const t of b.action==='erase'?['fase2_mural','fase2_checkins','fase2_journeys','fase2_referrals']:['fase2_mural'])checked(await db.from(t).delete().eq('user_id',id));return json({ok:true});}
 const a=await access(db,u);
 if(b.action==='status'&&!(a.paid||a.test))return json({access:false,vip:a.vip,active:a.active,checkout:a.active&&enabled()?CHECKOUT:null});
 if(!(a.paid||a.test))return json({error:'extension_required'},403);
 let j=checked(await db.from('fase2_journeys').select('*').eq('user_id',id).maybeSingle());
 if(b.action==='status'){
  let p1=null; if(!j){p1=checked(await db.from('clube_protocol_profiles').select('weight_kg,height_cm,age,activity,needs_review').eq('user_id',id).maybeSingle());}
  const [records,mural,mine]=await Promise.all([db.from('fase2_checkins').select('day,diet,water_ml,activity_min').eq('user_id',id).order('day'),db.from('fase2_mural').select('user_id,nickname').limit(100),db.from('fase2_mural').select('nickname').eq('user_id',id).maybeSingle()]);
  const wall=checked(mural); // only opt-in, active paid participants; no weights or internal ids returned
  let entries=[];if(wall.length){const ids=wall.map(x=>x.user_id),[payments,checks]=await Promise.all([db.from('fase2_payments').select('user_id').eq('status','paid').in('user_id',ids),db.from('fase2_checkins').select('user_id,day').eq('diet',true).in('user_id',ids).limit(2100)]);const valid=new Set(checked(payments).map(x=>x.user_id));const counts=new Map();for(const c of checked(checks))counts.set(c.user_id,(counts.get(c.user_id)||0)+1);entries=wall.filter(x=>valid.has(x.user_id)).map(x=>({nickname:x.nickname,days:counts.get(x.user_id)||0})).sort((x,y)=>y.days-x.days).slice(0,20);}
  let referralUrl='',referralClicks=0;if(j&&a.paid&&referralDestination()){const r=await db.from('fase2_referrals').upsert({user_id:id},{onConflict:'user_id',ignoreDuplicates:true});if(!r.error){const ref=await db.from('fase2_referrals').select('code,clicks').eq('user_id',id).maybeSingle();if(!ref.error&&ref.data){referralUrl='https://digitalco.site/api/fase2-referral?ref='+ref.data.code;referralClicks=ref.data.clicks;}}}
  return json({access:true,test:a.test,vip:a.vip,journey:j,profile:p1,records:checked(records),mural:entries,mine:checked(mine),today:today(),nutritionApproved:process.env.FASE2_NUTRITION_APPROVED==='true',referralUrl,referralClicks});
 }
 if(b.action==='start'){
  if(j)return json({ok:true,already_started:true});let row;try{row=onboarding(b);}catch{return json({error:'invalid_profile'},400);}
  const p1=checked(await db.from('clube_protocol_profiles').select('weight_kg').eq('user_id',id).maybeSingle());
  const initial=Number(p1?.weight_kg);const startWeight=initial>=30&&initial<=350?initial:typeof b.initial_weight==='number'&&Number.isFinite(b.initial_weight)&&b.initial_weight>=30&&b.initial_weight<=350?b.initial_weight:null;
  const r=await db.from('fase2_journeys').insert({user_id:id,start_date:today(),initial_weight:startWeight,...row});if(r.error&&r.error.code!=='23505')throw r.error;return json({ok:true});
 }
 if(b.action==='checkin'){if(!j)return json({error:'start_required'},409);let row;try{row=checkin(b,j.start_date);}catch{return json({error:'invalid_checkin'},400);}checked(await db.from('fase2_checkins').upsert({user_id:id,...row,updated_at:new Date().toISOString()},{onConflict:'user_id,day'}));return json({ok:true});}
 if(b.action==='mural'){if(!j||!a.paid||a.test&&!a.paid)return json({error:'paid_access_required'},403);if(b.consent!==true||typeof b.nickname!=='string'||! /^[\p{L}\p{N} ._-]{2,25}$/u.test(b.nickname.trim()))return json({error:'invalid_nickname'},400);checked(await db.from('fase2_mural').upsert({user_id:id,nickname:b.nickname.trim(),consent_at:new Date().toISOString()}));return json({ok:true});}
 return json({error:'invalid_action'},400);
 }catch(e){console.error('[fase2]',String(e?.code||'error'));return json({error:'service_unavailable'},503);}
}
export const config={path:'/api/fase2'};
