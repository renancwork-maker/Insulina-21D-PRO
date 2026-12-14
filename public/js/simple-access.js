(()=>{'use strict';
const root=document.getElementById('simple-root');
const request=(url,body)=>fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const api=action=>request('/api/purchase-direct-login',{action});
const marker='clube-simple-current';
const empty=()=>({journey:null,profile:null,checkins:[],backupConsent:false});
function fail(message){root.replaceChildren();const p=document.createElement('p');p.textContent=message;const b=document.createElement('button');b.textContent='Tentar novamente';b.onclick=()=>location.reload();root.append(p,b);}
async function init(){let status;try{const res=await api('simple-status');if(!res.ok){if(res.status===403){location.replace('/?privado=1');return;}if(res.status===401){try{localStorage.removeItem(marker)}catch{}location.replace('/?novo=1');return;}throw Error('status');}status=await res.json();}catch{fail('Não foi possível confirmar o acesso.');return;}
if(!/^[a-f0-9]{48}$/.test(status.local_id||'')){fail('Atualize a página e entre novamente.');return;}
const storageKey='clube-simple-device-'+status.local_id;let local=null,revision=0,remoteReady=false;
try{const saved=JSON.parse(localStorage.getItem(storageKey)||'null');if(saved&&typeof saved==='object'&&Array.isArray(saved.checkins))local={...empty(),...saved};}catch{}
const cache=()=>{try{localStorage.setItem(storageKey,JSON.stringify(local));localStorage.setItem(marker,storageKey);return true;}catch{return false;}};
const backup=async(action,extra={})=>{const r=await request('/api/simple-profile-backup',{action,actor:status.local_id,...extra});if(!r.ok)throw Object.assign(Error('backup_'+r.status),{status:r.status});return r.json();};
if(status.private_plan===true){
 if(local&&local.reset_version!==status.reset_version){local.journey=null;local.reset_version=status.reset_version;cache();}
 root.replaceChildren();const h=document.createElement('h1');h.textContent='Seu acesso personalizado';const t=document.createElement('p');t.textContent='Confirme seu celular para abrir sua rotina individual.';const a=document.createElement('a');a.className='p-btn';a.href='/?privado=1';a.textContent='Entrar com WhatsApp';const b=document.createElement('button');b.className='secondary';b.textContent='Entrar com outro celular';b.onclick=async()=>{try{await api('simple-logout')}finally{try{localStorage.removeItem(marker)}catch{}location.replace('/?novo=1')}};root.append(h,t,a,b);return;
}
try{const data=await backup('load');remoteReady=true;revision=data.revision||0;if(data.snapshot){if(local?.backupPending&&local.backupRevision!==revision){fail('Existe uma versão mais recente do perfil neste aparelho. Feche as outras abas e entre novamente pela área protegida ou procure o suporte antes de alterar seus dados.');return;}if(!local||!local.profile||!local.backupPending){local={...empty(),...data.snapshot,backupRevision:revision,backupPending:false};} }else if(local){local.backupRevision=0;}}catch{if(!local){fail('Não foi possível verificar se você já possui um perfil salvo. Tente novamente antes de preencher seus dados.');return;}}
local=local||empty();cache();
let saving=Promise.resolve();
function persist(){const snapshot=JSON.parse(JSON.stringify(local));const saved=cache();if(!snapshot.backupConsent){if(!saved)throw Error('Não foi possível guardar os dados neste navegador.');return Promise.resolve();}
 local.backupPending=true;cache();
 const work=async()=>{try{if(!remoteReady){const data=await backup('load');revision=data.revision||0;remoteReady=true;if(data.snapshot&&revision!==local.backupRevision)throw Error('conflict');}const r=await backup('save',{snapshot,revision});revision=r.revision;local.backupRevision=revision;local.backupPending=false;cache();}catch(e){remoteReady=false;local.backupPending=true;cache();if(!saved||e.status===409||e.message==='conflict')throw Object.assign(Error('backup_failed'),{userMessage:'Não foi possível sincronizar seus dados. Atualize a página antes de continuar.'});}};
 saving=saving.catch(()=>{}).then(work);return saving;
}
if(local.backupConsent&&(local.backupPending||revision===0)&&remoteReady){try{await persist();}catch{}}
window.__clubeSimpleMode=true;
window.__clubeSimpleBackupEnabled=()=>local.backupConsent===true&&!local.backupPending;
window.__clubeSimpleEnableBackup=async()=>{local.backupConsent=true;await persist();if(local.backupPending)throw Object.assign(Error('backup_pending'),{userMessage:'Dados mantidos neste navegador. Não conseguimos concluir a cópia de segurança agora.'});};
window.__clubeSimpleClear=async()=>{await saving.catch(()=>{});if(local.backupConsent||revision>0)await backup('delete');local={...empty(),journey:local.journey};revision=0;cache();};
window.__clubeSimpleExit=async()=>{await saving.catch(()=>{});try{localStorage.removeItem(marker)}catch{}try{await api('simple-logout')}finally{location.replace('/?novo=1')}};
const user={id:'local-tab-only',startDate:local.journey?.start_date||null};window.__clubeUsuarioStore={getState:()=>({ready:true,user}),subscribe:()=>()=>{}};
window.__clubeSupabase={rpc:async()=>({data:null,error:null}),from(table){let op='select',value=null,filters={},single=false,orderKey=null;const q={select(){return q},eq(k,v){filters[k]=v;return q},upsert(v){op='upsert';value=v;return q},update(v){op='update';value=v;return q},order(k){orderKey=k;return q},single(){single=true;return q},maybeSingle(){single=true;return q},then(resolve,reject){return Promise.resolve().then(async()=>{if(table==='journey_starts'){if(op==='upsert'){local.journey={start_date:value.start_date,ingredients_confirmed:value.ingredients_confirmed};user.startDate=value.start_date;await persist()}return {data:local.journey,error:null}}if(table==='clube_protocol_profiles'){if(op==='upsert'||op==='update'){const {backup_consent,...fields}=value;local.profile={weekly_choices:{},...local.profile,...fields,photos_decision:'skipped'};if(backup_consent===true)local.backupConsent=true;await persist()}return {data:local.profile,error:null}}if(table==='clube_protocol_checkins'){if(op==='upsert'){local.checkins=local.checkins.filter(x=>x.reference_date!==value.reference_date);local.checkins.push(value);await persist()}let rows=local.checkins.filter(x=>!filters.reference_date||x.reference_date===filters.reference_date);if(orderKey)rows=rows.slice().sort((a,b)=>b.reference_date.localeCompare(a.reference_date));return {data:single?(rows[0]||null):rows,error:null}}throw Error('Operação não disponível neste acesso.');}).then(resolve,reject)}};return q}};
root.innerHTML='<h1>Carregando seu plano…</h1><p>Estamos organizando sua rotina.</p>';
const cover=document.createElement('div');cover.id='cs-direct-cover';cover.hidden=true;document.body.append(cover);const script=document.createElement('script');script.src='/js/protocol-main.js?v=sync-v72-three-recipes';document.body.append(script);window.dispatchEvent(new Event('clube:protocolo-seguro'));}
init();})();
