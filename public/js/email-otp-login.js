(()=>{'use strict';
  if (/^\/(admin|ativar|recuperar-senha)(\/|$)/.test(location.pathname)) return;
  const params=new URLSearchParams(location.search);
  const fresh=params.has('novo');
  if(params.has('email')||fresh){
    params.delete('email');params.delete('novo');
    const query=params.size?'?'+params:'';
    history.replaceState(null,'',location.pathname+query+location.hash);
  }
  const style=document.createElement('style');
  style.textContent=`
    #cs-direct-cover{position:fixed;inset:0;z-index:2147483600;overflow-y:auto;background:linear-gradient(155deg,#153e30,#225941);display:flex;align-items:safe center;justify-content:center;padding:24px;font-family:Poppins,system-ui,sans-serif;color:#153e30}
    #cs-direct-cover[hidden]{display:none!important}
    #cs-direct-card{max-width:440px;width:100%;background:#fffdf5;border-radius:24px;padding:28px 24px;box-shadow:0 20px 60px #081b1666}
    #cs-direct-card h1{font-size:25px;font-weight:800;line-height:1.2;margin:0 0 10px}
    #cs-direct-card p{font-size:14px;line-height:1.55;color:#50685c}
    #cs-direct-card label{font-size:14px;font-weight:700;display:block;margin-bottom:8px}
    #cs-direct-card input{box-sizing:border-box;width:100%;border:1px solid #b7c9bf;border-radius:12px;padding:16px;font-size:16px;background:#fff;color:#153e30}
    #cs-direct-card input:focus{outline:2px solid #8fba9e;outline-offset:2px}
    #cs-direct-card button{width:100%;background:#196747;border:0;border-radius:12px;color:#fff;font-weight:750;font-size:16px;padding:15px;margin-top:14px;cursor:pointer}
    #cs-direct-card button.cs-secondary{background:none;color:#196747;border:1px solid #b7c9bf}
    #cs-direct-card button:disabled{opacity:.55;cursor:wait}
    #cs-code-row{margin-top:16px}
    #cs-direct-msg{margin-top:13px;font-size:14px;line-height:1.5;min-height:1.3em}
    #cs-direct-msg.error{color:#a92323}
    #cs-direct-card .cs-eyebrow{letter-spacing:.11em;color:#307753;font-size:11px;font-weight:800;text-transform:uppercase;margin-bottom:12px}
    #cs-direct-card .cs-help{font-size:13px;text-align:center;margin-top:18px}
    #cs-direct-card .cs-help a{color:#196747;font-weight:700}
  `;
  document.head.append(style);
  const cover=document.createElement('div');cover.id='cs-direct-cover';cover.setAttribute('role','main');
  cover.innerHTML=`<section id="cs-direct-card" aria-label="Acesso de compradores">
    <div class="cs-eyebrow">Segredo da Insulina • 21 dias</div>
    <h1>Entre com seu WhatsApp</h1>
    <p>Informe o celular cadastrado na sua compra para receber o código de acesso pelo WhatsApp.</p>
    <form id="cs-direct-form" novalidate>
      <label for="cs-direct-id">Celular com DDD</label>
      <input id="cs-direct-id" type="tel" autocomplete="tel" required placeholder="(11) 91234-5678" maxlength="32">
      <div id="cs-code-row" hidden>
        <label for="cs-code">Código recebido no WhatsApp</label>
        <input id="cs-code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Código de acesso">
      </div>
      <button id="cs-direct-submit" type="submit">Enviar código pelo WhatsApp</button>
      <button id="cs-resend" class="cs-secondary" type="button" hidden>Reenviar código</button>
      <button id="cs-change" class="cs-secondary" type="button" hidden>Alterar celular</button>
    </form>
    <button id="cs-existing-code" class="cs-secondary" type="button">Já tenho um código</button>
    <p id="cs-direct-msg" role="status" aria-live="polite"></p>
    <p class="cs-help">Mudou de número ou o código não chegou? <a href="mailto:suporte@digitalco.site">Fale com o suporte</a>.</p>
    <p class="cs-help"><a href="/empresa/">Identificação da empresa</a></p>
  </section>`;
  document.body.append(cover);

  const el=id=>document.getElementById(id);
  const form=el('cs-direct-form'),field=el('cs-direct-id'),code=el('cs-code'),codeRow=el('cs-code-row');
  const submit=el('cs-direct-submit'),resend=el('cs-resend'),change=el('cs-change'),existing=el('cs-existing-code'),msg=el('cs-direct-msg');
  const pendingKey='clube-pending-whatsapp';
  const resendDelay=60_000,pendingMaxAge=60*60_000;
  const resendAfter=new Map();
  const phoneKey=value=>value.replace(/\D/g,'').replace(/^55(?=\d{11}$)/,'');
  const validPhone=value=>/^\+?[0-9(). -]+$/.test(value)&&/^\d{8,15}$/.test(value.replace(/\D/g,''));
  let busy=false,sent=false,simpleChecked=false,checkedToken=null,syncSeq=0,resendTimer;
  function showMessage(value,error=false){msg.textContent=value;msg.classList.toggle('error',error);}
  function clearPending(){try{localStorage.removeItem(pendingKey)}catch{}}
  function updateResend(){
    clearTimeout(resendTimer);
    const seconds=Math.ceil(((resendAfter.get(phoneKey(field.value))||0)-Date.now())/1000);
    resend.disabled=busy||seconds>0;
    resend.textContent=seconds>0?`Reenviar código em ${seconds} s`:'Reenviar código';
    if(sent&&seconds>0)resendTimer=setTimeout(updateResend,1000);
  }
  function codeStep(phone,{focus=true,lock=true}={}){
    sent=true;
    field.value=phone;field.readOnly=lock;
    code.value='';codeRow.hidden=resend.hidden=change.hidden=false;existing.hidden=true;
    submit.textContent='Confirmar código';
    if(focus)(lock?code:field).focus();
    updateResend();
  }
  function restorePending(){
    if(fresh){clearPending();return;}
    let pending;
    try{pending=JSON.parse(localStorage.getItem(pendingKey))}catch{return;}
    if(!pending)return;
    const age=Date.now()-pending.requestedAt;
    if(typeof pending.phone!=='string'||!validPhone(pending.phone)||!Number.isFinite(age)||age<0||age>=pendingMaxAge){clearPending();return;}
    resendAfter.set(phoneKey(pending.phone),pending.requestedAt+resendDelay);
    codeStep(pending.phone,{focus:false});
    showMessage('Abra o WhatsApp, copie o código mais recente e volte para confirmar.');
  }
  async function request(payload){
    return fetch('/api/purchase-direct-login',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  }
  async function process(action){
    if(busy)return;
    const phone=field.value.trim(),key=phoneKey(phone);
    if(!validPhone(phone)){showMessage('Informe seu celular com DDD. Para números internacionais, inclua o código do país com +.',true);field.focus();return;}
    if(action==='verify'&&!/^\d{6,10}$/.test(code.value.trim())){showMessage('Digite o código recebido no WhatsApp.',true);code.focus();return;}
    if(action==='send'&&Date.now()<(resendAfter.get(key)||0)){showMessage('Aguarde antes de solicitar outro código.',true);return;}
    busy=true;submit.disabled=resend.disabled=existing.disabled=change.disabled=true;
    form.setAttribute('aria-busy','true');submit.textContent=action==='verify'?'Confirmando código…':'Solicitando código…';showMessage('');
    try{
      const res=await request({phone,action,code:action==='verify'?code.value.trim():undefined});
      const body=await res.json();
      if(!res.ok){
        const messages={invalid_phone:'Confira o celular e o DDD. Para números internacionais, inclua o código do país com +.',invalid_code:'Use o código mais recente do WhatsApp. Se ele venceu, toque em Reenviar código.'};
        showMessage(messages[body.error]||'Não foi possível continuar. Tente novamente ou fale com o suporte.',true);return;
      }
      if(action==='send'){
        const requestedAt=Date.now();resendAfter.set(key,requestedAt+resendDelay);
        try{localStorage.setItem(pendingKey,JSON.stringify({phone,requestedAt}));}catch{}
        codeStep(phone);
        showMessage('Se o celular estiver cadastrado, o código chegará pelo WhatsApp. Copie o código e volte para confirmar.');
        return;
      }
      if(body.simple===true){clearPending();location.assign('/acesso-simples.html'+location.search);return;}
      const sb=window.__clubeSupabase;
      if(!sb)throw Error('supabase_unavailable');
      const {error}=await sb.auth.setSession({access_token:body.access_token,refresh_token:body.refresh_token});
      if(error)throw error;
      clearPending();location.replace('/'+location.search);
    }catch{showMessage('Não foi possível concluir o acesso. Tente novamente.',true);}
    finally{
      form.removeAttribute('aria-busy');busy=false;submit.disabled=existing.disabled=change.disabled=false;
      updateResend();submit.textContent=sent?'Confirmar código':'Enviar código pelo WhatsApp';
    }
  }
  form.addEventListener('submit',event=>{event.preventDefault();process(sent?'verify':'send');});
  resend.addEventListener('click',()=>process('send'));
  change.addEventListener('click',()=>{
    clearPending();sent=false;field.readOnly=false;code.value='';
    codeRow.hidden=resend.hidden=change.hidden=true;existing.hidden=false;
    submit.textContent='Enviar código pelo WhatsApp';showMessage('');field.focus();updateResend();
  });
  field.addEventListener('input',updateResend);
  existing.addEventListener('click',()=>{
    const phone=field.value.trim();codeStep(phone,{lock:validPhone(phone)});
    showMessage('Informe o celular e o código mais recente do WhatsApp.');
  });
  try{localStorage.removeItem('clube-pending-login-v1');}catch{}
  restorePending();

  async function sync(){
    const store=window.__clubeUsuarioStore,sb=window.__clubeSupabase;
    if(!store?.getState||!sb)return;
    const state=store.getState();if(!state.ready)return;
    const seq=++syncSeq;
    if(!state.user){
      if(!simpleChecked&&!sent&&!busy&&!fresh){
        simpleChecked=true;
        try{
          const res=await request({action:'simple-status'});
          if(seq!==syncSeq)return;
          if(res.ok&&!sent&&!busy){
            const status=await res.json();
            if(seq!==syncSeq)return;
            if(!status.private_plan&&!sent&&!busy){location.replace('/acesso-simples.html'+location.search);return;}
          }
          if(res.status===401)try{localStorage.removeItem('clube-simple-current');}catch{}
        }catch{}
      }
      document.getElementById('cs-update-banner')?.remove();cover.hidden=false;checkedToken=null;return;
    }
    const {data}=await sb.auth.getSession();const token=data?.session?.access_token;
    if(seq!==syncSeq||(token&&token===checkedToken))return;
    cover.hidden=false;
    const result=await sb.rpc('clube_protocolo_sessao_segura');if(seq!==syncSeq)return;
    if(!result.error&&result.data===true){clearPending();checkedToken=token;cover.hidden=true;window.dispatchEvent(new Event('clube:protocolo-seguro'));}
    else if(result.error&&!sent&&!busy){showMessage('Não foi possível verificar a sessão. Fale com o suporte.',true);}
  }
  let attempts=0;
  const timer=setInterval(()=>{
    const store=window.__clubeUsuarioStore;attempts++;
    if(store?.subscribe){store.subscribe(sync);window.__clubeSupabase?.auth.onAuthStateChange(()=>setTimeout(sync,0));sync();clearInterval(timer);}
    else if(attempts>=150){clearInterval(timer);showMessage('Não foi possível carregar o aplicativo. Atualize a página.',true);}
  },100);
})();
