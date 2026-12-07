// V4: production traffic is isolated from both existing pilots. Never persist or forward raw message text.
import {recipeTopic} from './sofia-recipe-catalog.mjs';
import {signals,contextMessage,trigger,poll,commercialError} from './sofia-commercial.mjs';
export {contextMessage,trigger,poll,commercialError};
export const OFFICIAL_PHONE_ID='1271696816028411', OFFICIAL_WABA='920470497439128';
export const ADMIN_TEST_PHONES=['5535988832083','553588832083'];
export const ADMIN_TEST_USER='6ccb76f3-7b9d-41de-b5bc-b0fd6f6c8309';
export const SUPPORT='https://wa.me/5511932383351';
export const phoneOk=p=>typeof p==='string'&&/^\d{10,15}$/.test(p);
export const localPhone=p=>phoneOk(p)&&/^55[1-9]\d{9,10}$/.test(p)?p.slice(2):null;
export function productionConfig(e){
 const enabled=e.SOFIA_PRODUCTION_ENABLED==='true';
 const ids=e.SOFIA_PRODUCTION_PHONE_NUMBER_ID===OFFICIAL_PHONE_ID&&e.SOFIA_PRODUCTION_WABA_ID===OFFICIAL_WABA;
 const agent=!!e.SOFIA_COMMERCIAL_AGENT_ID&&!!e.RELEVANCE_AGENT_ID&&e.SOFIA_COMMERCIAL_AGENT_ID!==e.RELEVANCE_AGENT_ID;
 const credentials=!!e.SOFIA_PRODUCTION_ACCESS_TOKEN&&!!e.RELEVANCE_API_KEY&&!!e.RELEVANCE_API_URL&&!!e.SUPABASE_URL&&!!e.SUPABASE_SERVICE_ROLE_KEY&&/^v\d+\.\d+$/.test(e.WHATSAPP_GRAPH_API_VERSION||'');
 const allowlist=(e.SOFIA_PRODUCTION_ALLOWED_PHONES||'').split(',').map(x=>x.trim()).filter(phoneOk);
 const all=e.SOFIA_PRODUCTION_ROLLOUT==='all';
 return {enabled,ids,agent,credentials,all,allowlist,ready:enabled&&ids&&agent&&credentials&&(all||allowlist.length>0)};
}
export function allowedPhone(e,p){const c=productionConfig(e);return c.ready&&!!localPhone(p)&&(c.all||c.allowlist.includes(p));}
export function adminTestPhone(e,p){return e.SOFIA_PRODUCTION_ADMIN_TEST_ENABLED==='true'&&e.SOFIA_PRODUCTION_ROLLOUT!=='all'&&e.SOFIA_COMMERCIAL_TEST_USER_ID===ADMIN_TEST_USER&&ADMIN_TEST_PHONES.includes(p)&&allowedPhone(e,p);}
export async function productionIdentity(db,e,p){
 if(!adminTestPhone(e,p))return identify(db,p);
 const {data,error}=await db.auth.admin.getUserById(ADMIN_TEST_USER);if(error)throw error;
 const u=data?.user;if(!u||u.id!==ADMIN_TEST_USER||u.email!=='sofia-teste@digitalco.site'||!u.email_confirmed_at||u.deleted_at||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))return null;
 return {id:u.id,plan:'basic',test:true};
}
const norm=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
// Approved support topics only; raw text stays in WhatsApp. No medical or personal data to the model.
export const approved={
 greeting:'Oi! Aqui é a Sofia, do atendimento automatizado da DigitalCo 💚 Como posso ajudar?',
 access:'Para acessar, abra app.digitalco.site e use o mesmo e-mail da compra. Se o problema continuar, nossa equipe pode ajudar por aqui.',
 install:'Abra app.digitalco.site no navegador do celular e procure a opção de adicionar o aplicativo à tela inicial.',
 meals:'O aplicativo reúne o cardápio, opções de substituição e receitas. Abra sua rotina de 21 dias para consultar o conteúdo.',
 shopping:'Você pode consultar a lista de compras dentro da rotina do aplicativo.',
 start:'No aplicativo, confirme quando estiver pronta para começar sua rotina de 21 dias.',
 thanks:'Disponha! 💚 Se precisar de ajuda com o aplicativo, estou por aqui.',
 vip_info:'Nossa equipe pode esclarecer os detalhes dos planos por aqui. Não é necessário adquirir outro plano para receber suporte geral.',
 opt_out:'Tudo bem! Sua preferência por não receber ofertas será respeitada.',
 declined:'Tudo bem, sem problema! 💚',
};
export function classify(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>1000)return {topic:'other',category:'other'};
 const rawNorm=norm(raw);
 if(/^(pare de me enviar mensagens|nao me mande mais mensagens|nao quero mais receber mensagens|stop|sair)[!. ]*$/.test(rawNorm))return {topic:'opt_out',event:'stop_contact'};
 if(/^(quero receber ofertas|aceito receber ofertas)[!. ]*$/.test(rawNorm))return {topic:'vip_info',event:'opt_in',category:'commercial'};
 const t=rawNorm.replace(/[,!?]+(?=\s)/g,'').replace(/^(oi|ola|bom dia|boa tarde|boa noite)\s+(?=como |onde |qual )/,'');
 // Always prioritize handoff over commercial intent. Never forward text or infer medical interest.
 if(/\b(reembolso|estorno|cancelar|cancelamento|devolver|arrependimento)\b/.test(t))return {topic:'refund',category:'refund'};
 if(/\b(diabetes|diabetico|diabetica|insulina|glicemia|medicamento|remedio|doenca|gravida|gestante|amament|hipoglicemia|hipertensao|pressao|dor|sintoma|peso|emagrecer|dose|alergia|medico|nutricionista|saude|tratamento|vomito|tontura)\w*/.test(t))return {topic:'other',category:'other'};
 if(/\b(codigo|senha|email|e-mail|cpf|cartao|pix|pagamento|cobranca|paguei|compra)\b/.test(t)&&!/^(quero comprar o vip|quero o link de pagamento do vip)[!. ]*$/.test(t))return {topic:'payment',category:'payment'};
 if(/\b(voces? disseram|me disseram|prometeram|mandaria|mandariam|enviariam|enviar no whatsapp|mandar no whatsapp|nao recebi (o )?(link|acesso|material|conteudo))\b/.test(t))return {topic:'delivery_question',category:'technical'};
 if(/\b(nao da pra entrar|nao da para entrar|nao consigo entrar|nao consigo acessar|nao estou conseguindo (entrar|acessar)|nao entra|nao entra em nada|nao consigo abrir|nao abre|esta bloqueado|ta bloqueado|conteudo bloqueado|material bloqueado|bloqueou|bloqueada|bloqueado|erro ao entrar|erro no acesso|problema no acesso|problema para acessar)\b/.test(t))return {topic:'access_problem',category:'technical'};
 if(/\b(humano|humana|atendente|equipe|pessoa|reclamacao|golpe|erro|nao funciona|nao consigo|nao abre|nao recebi|problema)\b/.test(t))return {topic:'technical',category:'technical'};
 if(/\b(ja comprei|ja sou vip|sou vip|vip nao liberado|comprei o vip)\b/.test(t))return {topic:'other',category:'payment'};
 if(/^(sim|quero|pode mandar|manda|pode enviar|por favor)[?! .]*$/.test(t))return {topic:'funnel_yes'};
 if(/^(quero saber mais sobre o plano vip|quero conhecer o vip|quero saber mais sobre o vip|me fale sobre o vip|quero saber mais sobre o plano|como funciona o vip|como funciona o plano vip|quero saber como funciona o vip|quero informacoes sobre o vip)[?! .]*$/.test(t))return {topic:'vip_info',event:'human_interest',category:'commercial'};
 if(/^(quais (sao )?os bonus( do vip)?|quero saber sobre os bonus|quero saber sobre as receitas extras)[?! .]*$/.test(t))return {topic:'vip_info',event:'extra_recipes',category:'commercial'};
 const ev=signals(t)[0]||(/^(manda (o )?link (do vip|de pagamento do vip)|me (manda|envia) (o )?link do vip|quero assinar o vip|quero adquirir o vip)[?! .]*$/.test(t)?'checkout_requested':null);if(ev==='opt_out')return {topic:'opt_out',event:ev};if(ev==='offer_declined')return {topic:'declined',event:ev};
 if(ev)return {topic:'vip_info',event:ev,category:'commercial'};
 if(/^(oi|ola|bom dia|boa tarde|boa noite|oi tudo bem|ola tudo bem)[!?,. ]*$/.test(t))return {topic:'greeting'};
 if(/^(obrigada|obrigado|muito obrigada|muito obrigado|valeu|agradeco)[!,. ]*$/.test(t))return {topic:'thanks'};
 if(/^(como (acesso|acessar|entro|entrar|abro|abrir) (o )?(app|aplicativo)|onde (acesso|entro) (o |no )?(app|aplicativo)|qual (e )?o link (do app|do aplicativo))[?! .]*$/.test(t))return {topic:'access'};
 if(/^(como (instalo|instalar|baixo|baixar) (o )?(app|aplicativo)( no celular)?)[?! .]*$/.test(t))return {topic:'install'};
 if(/^(onde (vejo|encontro|esta|fica) (o |as |a )?(cardapio|receitas|substituicoes)|como (vejo|acesso) (o |as )?(cardapio|receitas))[?! .]*$/.test(t))return {topic:'meals'};
 if(/^(onde (vejo|encontro|esta|fica) (a )?lista de compras|lista de compras)[?! .]*$/.test(t))return {topic:'shopping'};
 if(/^(como (inicio|iniciar|comeco|comecar) (os )?21 dias|como (inicio|iniciar|comeco|comecar) (a )?rotina)[?! .]*$/.test(t))return {topic:'start'};
 const recipe=recipeTopic(t);if(recipe)return {topic:recipe};
 if(/^(onde (vejo|encontro|acesso) (os )?(pdfs|materiais|bonus) vip|meus pdfs vip)[?! .]*$/.test(t))return {topic:'vip_materials'};
 if(/^(como (faco|fazer|preparo|preparar) (a |o |uma )?(omelete|tapioca|salada))[?! .]*$/.test(t))return {topic:'recipe_'+(/omelete/.test(t)?'omelete':/tapioca/.test(t)?'tapioca':'salad')};
 if(/^(como (faco|fazer|preparo|preparar) (a |as )?receitas?|quero ajuda com (as )?receitas|tenho duvidas sobre (as )?receitas)[?! .]*$/.test(t))return {topic:'recipe_help'};
 if(/^(vip|premium|upgrade|plano vip|quero o vip)[?! .]*$/.test(t))return {topic:'vip_info',event:'human_interest',category:'commercial'};
 return {topic:'other',category:'other'};
}
// V6: tolerant local intent routing. Never store raw text, email, or medical details.
export function classifyV6(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>1000)return {topic:'clarify'};
 const t=norm(raw).replace(/[!?.,;:]+/g,' ').replace(/\s+/g,' ').trim();
 const old=classify(raw);
 if(['stop_contact','opt_out','offer_declined','opt_in'].includes(old.event))return old;
 // Emergencies must be checked first: 'nao consigo respirar' must never fall into access_problem.
 if(/\b(falta de ar intensa|nao consigo respirar|dificuldade para respirar|dor (forte )?no peito|desmaiei|desmaiou|inconsciente|convulsao|suspeita de avc|reacao alergica grave|overdose|vou me matar|quero me matar|emergencia medica)\b/.test(t))return {topic:'urgent_health'};
 // Support phrases ('ja disse', 'me disseram', 'nao consigo entrar') must never hide a refund or a health question; the product name 'segredo da insulina' is not a health term.
 const healthText=t.replace(/\b(o )?segredo da insulina\b/g,'produto').replace(/\bingredientes? (de|da) insulina\b/g,'ingredientes da receita').replace(/\bachocolatado da insulina\b/g,'receita');
 const supportOnly=old.category!=='refund'&&!/\b(diabet\w*|insulina|glicemia|medicamento\w*|remedio\w*|gravida|gestante|hipoglicemia|pressao|dor|sintoma\w*|dose\w*|alerg\w*|tratamento)\b/.test(healthText);
 if(supportOnly&&/\b(estao de brincadeira|ta de brincadeira|estao brincando|que absurdo|isso e um absurdo|ninguem responde|nao resolveu|ja falei|ja disse|continua igual|mesma resposta|nao adiantou|estou esperando|estou aguardando)\b/.test(t))return {topic:'frustration',category:'technical'};
 if(supportOnly&&/\b(voces? disseram|me disseram|prometeram|mandaria|mandariam|enviariam|enviar no whatsapp|mandar no whatsapp|nao recebi (o )?(link|acesso|material|conteudo))\b/.test(t))return {topic:'delivery_question',category:'technical'};
 // Bare 'nao consigo'/'nao sei' are too generic (e.g. 'nao sei se posso tomar com diabetes', 'nao consigo cancelar'); only explicit access phrases, and never over refund/health.
 if(supportOnly&&/\b(nao da pra entrar|nao da para entrar|nao consigo entrar|nao consigo acessar|nao estou conseguindo (entrar|acessar)|nao entra|nao entra em nada|nao consigo abrir|nao abre|esta bloqueado|ta bloqueado|conteudo bloqueado|material bloqueado|bloqueou|bloqueada|bloqueado|erro ao entrar|erro no acesso|problema no acesso|problema para acessar)\b/.test(t))return {topic:'access_problem',category:'technical'};
 if(/\b(voce e (um |uma )?(robo|bot|ia|humana|pessoa real|inteligencia artificial)|estou falando com (um |uma )?(robo|bot|ia|humana|pessoa real))\b/.test(t))return {topic:'bot_identity'};
 if(old.category==='refund'){if(/^(qual|como funciona|quanto tempo|qual e o prazo|qual o prazo)\b/.test(t)&&!/\b(quero|solicito|pedi|ja pedi)\b/.test(t))return {topic:'refund_info'};return old;}
 if(/\b(excluir|apagar|deletar|eliminar)\b.*\b(conta|dados|cadastro)\b/.test(t))return {topic:'privacy',category:'other'};
 // A product title is not a medical question. Genuine medical content takes precedence over sales.
 const medical=t.replace(/\b(o )?segredo da insulina\b/g,'produto').replace(/\bingredientes? (de|da) insulina\b/g,'ingredientes da receita').replace(/\bachocolatado da insulina\b/g,'receita');
 if(/\b(diabet\w*|insulina|glicemia|medicamento\w*|remedio\w*|doenca\w*|gravida|gestante|amament\w*|hipoglicemia|hipertensao|pressao|dor|sintoma\w*|dose\w*|alerg\w*|medico|nutricionista|saude|tratamento|vomito|tontura|emagrecer|peso)\b/.test(medical))return {topic:'safe_health',category:'other'};
 if(/\b(tres ingredientes|escolher um|misturar tudo|usar os tres|bater tudo)\b/.test(t))return {topic:'secret_mix'};
 if(/\b(bate com leite|bater com leite|agua ou cha|leite ou agua|qual liquido|qual leite)\b/.test(t))return {topic:'secret_liquid'};
 if(/\b(segredo da insulina|gel grego|achocolatado da insulina|ativador hormonal|cha|chas|shot|shots)\b/.test(t)&&/\b(tomar|preparo|preparar|ingredientes|escolher|onde|receita|funciona|todos os dias|so o cha|so cha|leite|agua)\b/.test(t)&&!/\b(diabet\w*|medicamento\w*|remedio\w*|glicemia|hipoglicemia|gestante|gravida|pressao|alergia|dor|sintoma|dose|tratamento)\b/.test(t)&&!(/\b(paguei|pagamento|comprei|recebi|cobranca)\b/.test(t)))return {topic:'secret_recipes'};
 if(/\b(calendario|dia atual|dia de hoje|qual dia|meu dia|dia [0-9]+)\b/.test(t)&&!/\b(paguei|pagamento|comprei|reembolso)\b/.test(t))return {topic:'calendar'};
 if(/\b(nao recebi|nao chegou|vip nao liberado|cobraram|cobrado|paguei e|fiz o pagamento mas|comprei mas|pagamento nao|pagamento duplicado)\b/.test(t))return {topic:'purchase_claim',category:'payment'};
 if(/\b(ja comprei|ja sou vip|sou vip|comprei|paguei|fiz o pagamento|pagamento (aprovado|feito))\b/.test(t))return {topic:'purchase_access'};
 if(/\b(esqueci|recuperar|redefinir|trocar|criar)\b.*\b(senha|codigo)\b|\b(senha|codigo)\b.*\b(nao|errad\w*|invalid\w*)\b/.test(t))return {topic:'password'};
 if(/\b(nao consigo|nao sei|nao estou conseguindo|nao abre|nao entra|erro)\b.*\b(acessar|entrar|app|aplicativo|login|acesso)\b/.test(t)||/\b(app|aplicativo|login|acesso)\b.*\b(nao abre|nao funciona|erro)\b/.test(t))return {topic:'access_problem',category:'technical'};
 if(/\b(humano|humana|atendente|pessoa real)\b/.test(t))return {topic:'human_request'};
 if(/^(eu )?(quero (saber|entender) (mais|mas)|quero saber|me explique|me explica|nao entendi|como assim|e isso|isso|pode explicar)$/.test(t))return {topic:'clarify'};
 if(/\bsegredo da insulina\b/.test(t)&&/\b(saber|conhecer|sobre|funciona|produto|explic\w*)\b/.test(t))return {topic:'product_info'};
 if(old.topic.startsWith('receita_')||old.topic.startsWith('recipe_')||old.topic==='vip_materials')return old;
 if(/\b(ingrediente\w*|preparo|preparar|receita\w*|bater|bate|mistur\w*|tres ingredientes|escolher um|leite|agua|cha)\b/.test(t)&&!old.event)return {topic:'recipe_help'};
 if(/\b(nao funciona|problema|erro|reclamacao|golpe)\b/.test(t)&&!old.event)return {topic:'access_problem',category:'technical'};
 if(old.category==='payment')return {topic:'payment_question'};
 if(old.category==='other')return {topic:'clarify'};
 return old;
}
export function collectProduction(payload,e,now=Date.now(),diagnostic=()=>{}){
 const rows=[],echoes=[],cfg=productionConfig(e);
 const object_match=payload?.object==='whatsapp_business_account';
 diagnostic({stage:'production_config',object_match,ready:cfg.ready,enabled:cfg.enabled,ids:cfg.ids,agent:cfg.agent,credentials:cfg.credentials,all:cfg.all,allowlist_count:cfg.allowlist.length,admin_test_enabled:e.SOFIA_PRODUCTION_ADMIN_TEST_ENABLED==='true'});
 if(!object_match||!cfg.ids)return {rows,echoes};
 for(const entry of payload.entry||[]){const waba_match=String(entry.id)===OFFICIAL_WABA;
 diagnostic({stage:'production_waba',waba_match});if(!waba_match)continue;
 for(const change of entry.changes||[]){const v=change.value,phone_id_match=String(v?.metadata?.phone_number_id)===OFFICIAL_PHONE_ID;
 const message_field=change.field==='messages',echo_field=change.field==='smb_message_echoes';
 diagnostic({stage:'production_channel',phone_id_match,message_field,echo_field,message_count:Array.isArray(v?.messages)?v.messages.length:0,status_count:Array.isArray(v?.statuses)?v.statuses.length:0});if(!phone_id_match)continue;
 if(echo_field){for(const m of v.message_echoes||[]){const ts=Number(m.timestamp)*1000;const sender_allowed=allowedPhone(e,m.to),id_valid=typeof m.id==='string'&&m.id.length>0&&m.id.length<=512,timestamp_valid=Number.isFinite(ts)&&ts<=now+60000&&ts>=now-86400000;diagnostic({stage:'production_echo_filter',sender_allowed,id_valid,timestamp_valid});if(sender_allowed&&id_valid&&timestamp_valid)echoes.push({phone:m.to,message_id:m.id,at:new Date(ts).toISOString()});}continue;}
 if(!message_field)continue;
 for(const m of v.messages||[]){const ts=Number(m.timestamp)*1000,sender_allowed=allowedPhone(e,m.from),id_valid=typeof m.id==='string'&&m.id.length>0&&m.id.length<=512,timestamp_valid=Number.isFinite(ts)&&ts<=now+60000&&ts>=now-600000;
 const eligible=sender_allowed&&id_valid&&timestamp_valid;
 diagnostic({stage:'production_message_filter',sender_allowed,id_valid,timestamp_valid,eligible,admin_test:adminTestPhone(e,m.from),text_message:m.type==='text',alternate_format_listed:ADMIN_TEST_PHONES.includes(m.from)&&ADMIN_TEST_PHONES.some(p=>p!==m.from&&cfg.allowlist.includes(p))});
 if(!eligible)continue;
 const t=(e.SOFIA_PRODUCTION_FUNNEL_ENABLED==='true'?classifyV6:classify)(m.type==='text'?m.text?.body:null);rows.push({message_id:m.id,phone:m.from,topic:t.topic,category:t.category||null,commercial_event:adminTestPhone(e,m.from)&&e.SOFIA_PRODUCTION_FUNNEL_ENABLED!=='true'?null:t.event||null,received_at:new Date(ts).toISOString()});
 }
 }}diagnostic({stage:'production_collect_complete',candidates:rows.length,echoes:echoes.length});return {rows,echoes};
}
// Strict exact matching, never guess the ninth digit for account authorization.
export async function identify(admin,phone){const local=localPhone(phone);if(!local)return null;
 const c=await admin.from('wiapy_purchase_contacts').select('user_id,payment_id').eq('phone_digits',local).limit(101);if(c.error)throw c.error;if(!c.data?.length||c.data.length>100)return null;
 const allOwners=new Set(c.data.map(x=>x.user_id));if(allOwners.size!==1)return null;const id=[...allOwners][0];
 const p=await admin.from('profiles').select('id,plan,active').eq('id',id).maybeSingle();if(p.error)throw p.error;if(!p.data||p.data.active!==true||!['basic','premium'].includes(p.data.plan))return null;
 const pay=await admin.from('wiapy_transactions').select('payment_id,user_id,status,tier,amount_cents').eq('user_id',id).limit(101);if(pay.error)throw pay.error;if(pay.data.length>100)return null;
 const paid=pay.data.filter(x=>x.status==='paid'&&x.amount_cents>0&&c.data.some(y=>y.payment_id===x.payment_id&&y.user_id===id));
 if(p.data.plan==='basic'&&!paid.some(x=>x.tier==='basic'))return null;
 if(p.data.plan==='premium'&&!paid.some(x=>x.tier==='premium'))return null;
 return {id,plan:p.data.plan};
}
// Never log raw Graph responses: they may contain tokens, recipients or message content.
const graphHints={100:'Invalid parameter or unsupported request',190:'Access token rejected',10:'Permission denied',200:'Permission denied',131005:'Access denied',131008:'Required parameter missing',131009:'Invalid parameter value',131021:'Sender and recipient are the same',131026:'Message undeliverable',131030:'Recipient not in allowed list',131031:'Account locked',131042:'Business payment or eligibility issue',131047:'Customer service window expired',131048:'Spam rate limit',131049:'Delivery restricted by Meta',131056:'Pair rate limit',133010:'Phone number not registered',4:'Rate limit',80007:'Rate limit'};
const graphTypes=new Set(['OAuthException','GraphMethodException','GraphAPIException','WhatsAppApiException','Exception','APIException']);
const graphNumber=v=>Number.isSafeInteger(v)&&v>=0&&v<=999999999?v:null;
export function productionSendDiagnostics(env,phone,text){
 const token=env.SOFIA_PRODUCTION_ACCESS_TOKEN||'';
 return {graph_api_version:/^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_API_VERSION||'')?env.WHATSAPP_GRAPH_API_VERSION:null,official_phone_match:env.SOFIA_PRODUCTION_PHONE_NUMBER_ID===OFFICIAL_PHONE_ID,token_present:!!token,token_has_whitespace:/\s/.test(token),token_has_bearer_prefix:/^Bearer\s/i.test(token),token_has_outer_quotes:/^["']|["']$/.test(token),recipient_digits:phoneOk(phone)?phone.length:null,admin_test:adminTestPhone(env,phone),body_length:typeof text==='string'?text.length:null};
}
// Fixed labels only, even if Meta echoes arbitrary text in message/details.
function graphDetailHint(err){
 const text=[err?.message,err?.error_data?.details].filter(x=>typeof x==='string').join(' ').slice(0,8192);
 const patterns=[[/appsecret_proof|app secret proof/i,'appsecret_proof'],[/access token|oauth token/i,'access_token'],[/payment|billing|credit line/i,'billing'],[/recipient|\bto\b.*(parameter|invalid)|phone number format/i,'recipient'],[/24.hour|customer service window|re.engagement/i,'service_window'],[/permission|not authorized/i,'permission'],[/phone number.*regist/i,'registration'],[/unsupported.*(version|request)|version.*unsupported/i,'unsupported_request'],[/messaging_product/i,'messaging_product'],[/parameter|invalid value/i,'parameter']];
 return patterns.find(([re])=>re.test(text))?.[1]||null;
}
export function graphSendError(status,payload){
 const err=payload?.error;const code=graphNumber(err?.code),subcode=graphNumber(err?.error_subcode);
 const e=Error('upstream_'+status);
 e.graph={graph_http_status:status,graph_error_code:code,graph_error_subcode:subcode,graph_error_type:graphTypes.has(err?.type)?err.type:null,graph_error_message:graphHints[code]||'Unclassified Graph error; raw response omitted for privacy',graph_error_present:!!err,graph_detail_hint:graphDetailHint(err)};
 return e;
}
export function productionError(e){return {...commercialError(e),...(e?.graph||{})};}
export async function sendProduction(env,phone,text,fetcher=fetch,diagnostic=()=>{}){
 if(!allowedPhone(env,phone))throw Error('production_not_allowed');
 diagnostic({stage:'graph_send_request',...productionSendDiagnostics(env,phone,text)});
 const r=await fetcher('https://graph.facebook.com/'+env.WHATSAPP_GRAPH_API_VERSION+'/'+OFFICIAL_PHONE_ID+'/messages',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.SOFIA_PRODUCTION_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:phone,type:'text',text:{body:text,preview_url:false}})});
 if(!r.ok){let d=null;try{d=await r.json();}catch{}throw graphSendError(r.status,d);}
 const d=await r.json();if(typeof d.messages?.[0]?.id!=='string'||!d.messages[0].id)throw Error('unknown_send_response');return d.messages[0].id;
}
// Model can propose actions, but V4 sends only approved support copy; no invented links or medical advice.
export function finalReply(topic,d){if(!approved[topic])return null;if(!d||d.encaminhar_equipe||d.solicitar_checkout_vip||d.solicitar_oferta_vip)return null;return approved[topic];}
