import {admin,checked,enabled,json,paymentEvent,sendDelivery} from './fase2.mjs';
// Only call after authentication of the original Wiapy request.
export async function processPhase2(body){
 if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)return json({error:'not_configured'},503);
 let e;try{e=paymentEvent(body,process.env.WIAPY_FASE2_CHECKOUT_ID);}catch(err){console.warn('[fase2-payment] rejected',String(err.message));return json({error:'invalid_event'},400);}
 if(e.ignored)return json({ok:true,ignored:e.ignored});
 // Never route a mixed/basic/VIP checkout into the extension-only payment path.
 const legacy=[process.env.WIAPY_BASIC_CHECKOUT_ID,process.env.WIAPY_PREMIUM_CHECKOUT_ID].flatMap(x=>String(x||'').split(',').map(v=>v.trim()).filter(Boolean));
 if(legacy.includes(e.p_checkout))return json({error:'checkout_configuration_conflict'},503);
 if(!enabled()&&e.p_status==='paid')return json({error:'sales_disabled'},503);
 try{const db=admin(),status=checked(await db.rpc('fase2_apply_payment',e));let delivery='not_applicable';if(status==='paid'){try{delivery=await sendDelivery(db,e.p_id);}catch(err){console.warn('[fase2-payment] delivery pending',String(err?.code||err?.message||'error').slice(0,80));delivery='queued';}}return json({ok:true,action:'fase2_payment_processed',status,delivery});}catch(err){console.error('[fase2-payment]',String(err?.code||'error'));return json({error:'processing_failed'},500);}
}
