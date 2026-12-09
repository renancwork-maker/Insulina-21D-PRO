// Optional only if digitalco.site is a different site. Routes: digitalco.site/fase-2* and digitalco.site/api/fase2*.
// Do not attach this Worker to the entire domain. Verify in staging before activating.
export default {async fetch(request){
 const url=new URL(request.url),p=url.pathname;
 if(url.hostname!=='digitalco.site'||!(p==='/fase-2'||p.startsWith('/fase-2/')||['/api/fase2','/api/fase2-login','/api/fase2-referral'].includes(p)))return new Response('Not found',{status:404});
 if(!['GET','HEAD','POST'].includes(request.method))return new Response('Method not allowed',{status:405});
 const target=new URL(p+url.search,'https://app.digitalco.site');
 const headers=new Headers(request.headers);headers.delete('host');headers.delete('cookie');
 const response=await fetch(new Request(target,{method:request.method,headers,body:['GET','HEAD'].includes(request.method)?undefined:request.body,redirect:'manual'}));
 const out=new Headers(response.headers);out.delete('set-cookie');out.set('Cache-Control','no-store');
 const loc=out.get('location');if(loc){try{const l=new URL(loc,target);if(l.origin===target.origin&&l.pathname.startsWith('/fase-2')){l.hostname='digitalco.site';out.set('location',l.href);}}catch{}}
 return new Response(response.body,{status:response.status,headers:out});
}};
