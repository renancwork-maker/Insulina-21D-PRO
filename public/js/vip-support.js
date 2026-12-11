(()=>{'use strict';
const VSL='https://insulina21d.vercel.app/oferta';
let dialog=null,seq=0,known=null,returnFocus=null;
const seen=new Set();
async function track(event){try{const simple=window.__clubeSimpleMode===true;const token=simple?null:(await window.__clubeSupabase?.auth?.getSession?.())?.data?.session?.access_token;await fetch("/api/vip-events",{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify({event}),keepalive:true});}catch{}}
function view(root){const card=root?.querySelector(".p-vip-promo");if(!card||card.hidden||seen.has("offer_view"))return;const record=()=>{if(card.isConnected&&!card.hidden&&!seen.has("offer_view")){seen.add("offer_view");track("offer_view");}};if(window.IntersectionObserver){const io=new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting)){record();io.disconnect();}else if(!card.isConnected)io.disconnect();},{threshold:.2});io.observe(card);setTimeout(()=>io.disconnect(),120000);}else record();}
function close(){
 seq++;
 dialog?.remove();
 dialog=null;
 if(returnFocus?.isConnected)returnFocus.focus();
 returnFocus=null;
}
function focusDialog(panel){
 returnFocus=document.activeElement;
 panel.tabIndex=-1;
 panel.focus();
 panel.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();close();return;}
  if(event.key!=='Tab')return;
  const items=Array.from(panel.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')).filter(item=>item.getClientRects().length);
  if(!items.length){event.preventDefault();return;}
  const first=items[0],last=items[items.length-1];
  if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
 });
}
function button(parent,text,fn,secondary=false){const b=document.createElement('button');b.type='button';b.textContent=text;if(secondary)b.className='secondary';b.onclick=fn;parent.append(b);return b;}
function p(parent,text){const e=document.createElement('p');e.textContent=text;parent.append(e);return e;}
async function status(destination="support"){const simple=window.__clubeSimpleMode===true;const token=simple?null:(await window.__clubeSupabase?.auth?.getSession?.())?.data?.session?.access_token;const res=await fetch('/api/vip-support',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({destination}),cache:'no-store'});if(!res.ok)throw Error('check');return res.json();}
function update(root,data){if(!root?.isConnected)return;const card=root.querySelector('.p-vip-promo');const member=root.querySelector('.p-vip-member');const label=root.querySelector('.p-vip-float-label');const paid=data?.vip===true||data?.vip_pending===true;if(card)card.hidden=!data||paid;if(member)member.hidden=!paid;if(label)label.textContent=paid?'Suporte VIP':'Conheça o VIP';let quick=root.querySelector('.vip-library-quick');if(paid&&!root.querySelector('[data-vip-materials]')&&!quick){quick=document.createElement('button');quick.type='button';quick.className='secondary vip-library-quick';quick.textContent='📚 Meus PDFs VIP';quick.onclick=()=>open('materials');root.querySelector('.p-header')?.after(quick);}else if(!paid)quick?.remove();}
window.clubeMountVip=(root)=>{update(root,null);status().then(d=>{known=d;update(root,d);view(root)}).catch(()=>{});};
function renderMaterials(body,data){
 body.replaceChildren();p(body,'Seus materiais exclusivos. Toque para abrir ou baixar o PDF. Os links são temporários; volte aqui para renová-los.');
 const selected=new URL(location.href).searchParams.get('material');
 for(const m of [...(data.materials||[])].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected))){const row=document.createElement('div');row.className='p-box';row.style.margin='10px 0';const name=document.createElement('strong');name.textContent=m.title;row.append(name);if(m.url&&/^https:\/\//.test(m.url)){const a=document.createElement('a');a.className='p-btn';a.style.display='block';a.style.marginTop='8px';a.href=m.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Abrir PDF';row.append(a);if(m.id===selected)row.style.border='2px solid #b89a4d';}else p(row,'Arquivo temporariamente indisponível.');body.append(row);}
 button(body,'Atualizar links',()=>open('materials'),true);
}
function go(data,destination){if(destination==='materials')return false;if(data?.vip!==true)return false;const url=destination==='community'?data.community_url:data.whatsapp;const valid=destination==='community'?/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,100}$/:/^https:\/\/wa\.me\/\d+$/;if(!valid.test(url||''))return false;close();location.assign(url);return true;}
function verifyVip(body,destination="support"){
 if(window.__clubeSimpleMode!==true){location.assign('/?privado=1&vip='+ (destination==='materials'?'materials':destination==='community'?'community':'1'));return;}
 body.replaceChildren();p(body,'Confirme o e-mail da compra uma vez, sem sair do aplicativo.');
 const form=document.createElement('form');body.append(form);const email=document.createElement('input');email.type='email';email.required=true;email.placeholder='E-mail da compra';email.autocomplete='email';email.setAttribute('aria-label','E-mail da compra');form.append(email);
 form.insertAdjacentHTML('beforeend','<aside hidden class="otp-spam-notice" id="vip-spam-tip"><strong>Confira a pasta de spam!</strong><span>No Gmail, procure em <b>Spam</b>. No Hotmail ou Outlook, abra <b>Lixo Eletrônico</b> e procure pelo e-mail do Clube do Segredo.</span></aside>');
 const spamTip=form.querySelector('#vip-spam-tip');
 const code=document.createElement('input');code.setAttribute('aria-describedby','vip-spam-tip');code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.placeholder='Código recebido por e-mail';code.setAttribute('aria-label','Código recebido por e-mail');code.maxLength=10;code.hidden=true;form.append(code);
 const submit=document.createElement('button');submit.type='submit';submit.textContent='Enviar código';form.append(submit);const note=p(form,'');note.setAttribute('role','status');let sent=false,busy=false;
 const retry=button(form,'Alterar e-mail / reenviar código',()=>{sent=false;spamTip.hidden=true;code.hidden=true;code.required=false;code.value='';email.readOnly=false;submit.textContent='Enviar código';note.textContent='';email.focus();},true);retry.hidden=true;
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;submit.disabled=retry.disabled=true;note.textContent='';try{
 const res=await fetch('/api/purchase-direct-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:sent?'verify':'send',identifier:email.value.trim(),...(sent?{code:code.value.trim()}:{})}),cache:'no-store'});
 if(!res.ok){note.textContent=sent?'Código incorreto, expirado ou indisponível. Confira e tente novamente.':'Não foi possível enviar o código. Tente novamente.';return;}
 if(!sent){
  const delivery=await res.json();
  const whatsapp=delivery.channel==='whatsapp';
  const label=whatsapp?'Código recebido no WhatsApp':'Código recebido por e-mail';
  code.placeholder=label;code.setAttribute('aria-label',label);
  if(whatsapp)code.removeAttribute('aria-describedby');else code.setAttribute('aria-describedby','vip-spam-tip');
  sent=true;spamTip.hidden=whatsapp;code.hidden=false;code.required=true;retry.hidden=false;email.readOnly=true;submit.textContent='Confirmar e continuar';
  note.textContent=whatsapp?'Se a conta tiver um número confirmado, o código chegará no WhatsApp desse número.':'Se a compra for localizada, o código chegará ao e-mail.';
  code.focus();return;
 }
 const d=await status(destination);known=d;update(document.getElementById('protocol-card'),d);if(d.vip===true&&destination==='materials'){renderMaterials(body,d);return;}if(go(d,destination))return;if(d.vip===true&&destination==='community'){note.textContent='O convite da comunidade ainda não está disponível. Fale com o suporte VIP.';return;}
 note.textContent='O VIP não foi confirmado para este acesso. Use o mesmo e-mail com que entrou no app e comprou o VIP.';
 }catch{note.textContent='Não foi possível concluir. Confira a conexão e tente novamente.';}finally{busy=false;submit.disabled=retry.disabled=false;}};email.focus();
}
async function open(destination="support"){close();const current=++seq;const wrap=document.createElement('div');wrap.id='vip-support-overlay';wrap.style.cssText='position:fixed;inset:0;z-index:2147483500;background:#102e24bb;display:grid;place-items:center;padding:14px;overflow:auto';wrap.setAttribute('role','dialog');wrap.setAttribute('aria-modal','true');wrap.setAttribute('aria-label','Acompanhamento VIP');dialog=wrap;
 const panel=document.createElement('section');panel.className='protocol-ui vip-modal';panel.style.cssText='background:#fffdf5;border-radius:20px;padding:24px;width:min(100%,450px);max-height:90vh;overflow:auto;box-sizing:border-box;color:#173d2c';wrap.append(panel);document.body.append(wrap);const title=document.createElement('h1');title.textContent='Acompanhamento VIP';panel.append(title);const body=document.createElement('div');panel.append(body);p(body,'Consultando seu acesso…');button(panel,'Voltar ao aplicativo',close,true);focusDialog(panel);
 try{const data=await status(destination);if(current!==seq)return;known=data;update(document.getElementById('protocol-card'),data);body.replaceChildren();
 if(data.vip===true&&destination==='materials'){title.textContent='Biblioteca VIP';renderMaterials(body,data);return;}
 if(go(data,destination))return;
 if(data.vip===true&&destination==='community'){title.textContent='Comunidade VIP';p(body,'O convite ainda não está disponível. Fale com o suporte VIP para receber ajuda.');button(body,'Acessar suporte VIP',()=>open('support'));return;}
 if(data.vip_pending===true){title.textContent=destination==='materials'?'Biblioteca VIP':destination==='community'?'Sua comunidade VIP':'Seu WhatsApp VIP';p(body,'Sua compra VIP foi localizada. Confirme seu e-mail para liberar o acesso exclusivo.');button(body,'Confirmar e-mail e continuar',()=>verifyVip(body,destination));return;}
 if(destination==='materials'){title.textContent='Biblioteca exclusiva VIP';p(body,'Os materiais são exclusivos do plano VIP. Se já comprou, confirme seu e-mail.');button(body,'Confirmar acesso VIP',()=>verifyVip(body,destination));button(body,'Conhecer o plano VIP',()=>open('support'),true);return;}
 if(destination==='community'){title.textContent='Comunidade exclusiva VIP';p(body,'O grupo é exclusivo para clientes com compra VIP aprovada.');button(body,'Conhecer o plano VIP',()=>open('support'));return;}
 track('offer_click');track('presentation_open');title.textContent='Faça parte da Comunidade VIP';const art=document.createElement('img');art.src='/images/comunidade-vip-oferta.webp';art.alt='Grupo VIP no WhatsApp';art.className='vip-modal-art';body.append(art);p(body,'No VIP, você tem acesso ao suporte e aos materiais exclusivos conforme as condições do plano.');const list=document.createElement('ul');list.className='vip-benefits';for(const text of ['Grupo VIP exclusivo no WhatsApp','Troca de experiências e motivação com outras participantes','Ajuda com dúvidas sobre receitas e alimentação','Dicas para organizar festas, viagens e imprevistos','Atendimento humano individualizado pela equipe DigitalCo','Biblioteca exclusiva com 8 PDFs de receitas e organização','Materiais extras com acesso permanente']){const li=document.createElement('li');li.textContent=text;list.append(li);}body.append(list);
   button(body,'Quero saber mais',()=>{track('video_click');window.open(VSL,'_blank','noopener,noreferrer');});p(body,'7 dias de garantia. O conteúdo educativo não substitui atendimento médico.');
 if(data.verification_required){p(body,'Já comprou o VIP? Confirme seu e-mail uma vez para liberar o WhatsApp exclusivo.');button(body,'Já comprei · acessar meu WhatsApp',()=>verifyVip(body,destination),true);}else{button(body,'Já comprei · conferir pagamento',()=>open(destination),true);}
 }catch{if(current!==seq)return;body.replaceChildren();p(body,'Não foi possível confirmar o acesso VIP agora. Tente novamente.');button(body,'Tentar novamente',()=>open(destination));}}
window.clubeOpenVip=open;
window.addEventListener('clube:protocolo-seguro',()=>{const u=new URL(location.href);const target=u.searchParams.get('vip');if(target==='1'||target==='community'||target==='materials'){u.searchParams.delete('vip');history.replaceState(null,'',u.pathname+u.search+u.hash);open(target==='materials'?'materials':target==='community'?'community':'support');}});
window.addEventListener('pagehide',close);
})();
