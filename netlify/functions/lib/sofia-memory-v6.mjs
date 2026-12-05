import {trigger,poll} from './sofia-commercial.mjs';
// Only fixed, non-sensitive labels. No raw conversations, phone, email, medical topics or user IDs.
const safeTopics=new Set(['access','install','password','access_problem','product_info','calendar','secret_recipes','secret_mix','secret_liquid','recipe_help','shopping','start','meals','clarify','thanks','greeting']);
const safeKinds=new Set(['essential','vip','courtesy']);
export function memoryContext(history=[],stats=[]){return {recent:history.filter(x=>safeTopics.has(x.topic)&&safeKinds.has(x.reply_kind)).slice(0,6).map(x=>x.topic),frequent:stats.filter(x=>safeTopics.has(x.topic)&&Number(x.total)>=5).slice(0,8).map(x=>({topic:x.topic,total:Math.min(1000000,Number(x.total))}))};}
export function allowedMemoryRoutes(context){const topics=new Set(context.recent);const out=['clarify'];if(['access','install','password','access_problem'].some(t=>topics.has(t)))out.push('access');if(topics.has('calendar')||topics.has('start'))out.push('calendar');if(['secret_recipes','secret_mix','secret_liquid'].some(t=>topics.has(t)))out.push('secret_recipes');if(topics.has('recipe_help'))out.push('recipe_help');if(topics.has('product_info'))out.push('product_info');return out;}
export function selectMemoryRoute(candidate,allowed){return allowed.includes(candidate)?candidate:'clarify';}
// Advisory only: backend remains the sole author of responses and decides entitlements.
// A hard deadline ensures outages/slow agents never block a WhatsApp response.
export async function relevanceRoute(env,context,{fetcher=fetch,budget=2300}={}){
 const allowed=allowedMemoryRoutes(context);if(allowed.length<2||env.SOFIA_RELEVANCE_MEMORY_ENABLED==='false')return 'clarify';
 const deadline=Date.now()+budget;
 const bounded=(url,options)=>fetcher(url,{...options,signal:AbortSignal.timeout(Math.max(1,deadline-Date.now()))});
 const text='[ROTEAMENTO V6 — sem texto do cliente]\n'+JSON.stringify({contexto:context,opcoes:allowed})+'\nEscolha apenas uma das opções de intencao. Use clarify se houver dúvida. Responda no esquema JSON comercial habitual; resposta pode ser vazia de conteúdo, use "rota". Não acione ferramentas, não envie mensagens, não ofereça produto, não use informações médicas, não crie dados. A resposta final será escrita pelo backend.';
 try{const job=await trigger(env,text,null,bounded);while(Date.now()<deadline){const result=await poll(env,job,bounded);if(result)return selectMemoryRoute(result.intencao,allowed);if(deadline-Date.now()<250)break;await new Promise(r=>setTimeout(r,200));}}catch{}return 'clarify';
}
