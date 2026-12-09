import {admin,referralDestination} from './lib/fase2.mjs';
export default async function(req){
 if(req.method!=='GET')return new Response(null,{status:405});
 const code=new URL(req.url).searchParams.get('ref')||'',dest=referralDestination();
 if(!dest)return Response.redirect('https://app.digitalco.site/',302);
 if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)){try{await admin().rpc('fase2_referral_click',{p_code:code});}catch{}}
 return new Response(null,{status:302,headers:{Location:dest,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}
export const config={path:'/api/fase2-referral'};
