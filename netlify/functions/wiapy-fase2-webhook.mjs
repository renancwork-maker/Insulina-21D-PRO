import {authorized,json} from './lib/fase2.mjs';
import {processPhase2} from './lib/fase2-payment.mjs';
// Compatibility alias; new integrations should use /api/wiapy-webhook only.
export default async function handler(req){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 if(!authorized(req.headers.get('authorization'),process.env.WIAPY_WEBHOOK_TOKEN))return json({error:'not_authorized'},401);
 let b;try{b=await req.json();}catch{return json({error:'invalid_json'},400);}
 return processPhase2(b);
}
export const config={path:'/api/wiapy-fase2-webhook'};
