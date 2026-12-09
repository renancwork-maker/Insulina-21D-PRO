/* Validacao do formulario de dados (#p-profile: "Vamos personalizar seus 21 dias" / "Editar meu perfil").
   Troca o balao nativo do navegador por um aviso claro dizendo QUAL campo falta preencher.
   Nao altera o envio: se tudo estiver valido, o submit original do protocol-main.js segue normalmente. */
(()=>{
  'use strict';
  const FORM_SELECTOR='#p-profile';
  const NAMES={age:'Idade',weight:'Peso',height:'Altura',activity:'Atividade habitual',review:'Questões de saúde',consent:'Autorização dos dados',backup:'Cópia privada do perfil'};
  const UNITS={age:'anos',weight:'kg',height:'cm'};

  const css=`
  #pv-toast{position:fixed;left:50%;top:max(16px,env(safe-area-inset-top));transform:translate(-50%,-150%);z-index:2147483647;display:flex;align-items:flex-start;gap:10px;width:min(calc(100% - 28px),440px);box-sizing:border-box;background:#fff4f2;border:2px solid #c4473a;border-left-width:7px;border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.28);padding:14px 12px 14px 14px;color:#5b1d16;font-family:Poppins,system-ui,-apple-system,sans-serif;opacity:0;pointer-events:none;transition:transform .28s ease,opacity .28s ease}
  #pv-toast.pv-show{transform:translate(-50%,0);opacity:1;pointer-events:auto}
  #pv-toast .pv-icon{font-size:22px;line-height:1.1}
  #pv-toast .pv-body{flex:1;min-width:0}
  #pv-toast strong{display:block;font-size:16px;font-weight:700;color:#8f2a20;margin:0 0 2px}
  #pv-toast p{margin:0;font-size:15px;line-height:1.4;color:#5b1d16}
  #pv-toast .pv-close{all:unset;cursor:pointer;font-size:24px;line-height:1;color:#8f2a20;padding:0 4px}
  #p-profile .pv-invalid{border-color:#c4473a!important;box-shadow:0 0 0 3px rgba(196,71,58,.22)!important;background-color:#fff8f7!important}
  #p-profile label.pv-invalid-label{color:#a3342a}
  #p-profile label.p-check.pv-invalid-label{outline:2px solid #c4473a;outline-offset:4px;border-radius:8px}
  #p-profile .pv-msg{display:block;color:#b0352b;font-size:13px;font-weight:600;line-height:1.35;margin-top:6px}
  @media (prefers-reduced-motion:reduce){#pv-toast{transition:none}}
  `;
  const sty=document.createElement('style');sty.textContent=css;document.head.append(sty);

  const inForm=f=>{const form=f&&(f.form||f.closest?.('form'));return form&&form.matches(FORM_SELECTOR)?form:null};

  function fieldName(f){
    if(NAMES[f.name])return NAMES[f.name];
    const l=f.closest('label');
    const t=l?[...l.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim():'';
    return t.split(/[(?]/)[0].trim()||'Campo obrigatório';
  }

  function message(f){
    const v=f.validity;
    if(v.valueMissing){
      if(f.type==='checkbox')return 'Você precisa marcar esta opção para avançar.';
      if(f.tagName==='SELECT')return 'Você precisa selecionar uma opção nesse campo para avançar.';
      return 'Você precisa preencher esse campo para avançar.';
    }
    if(v.badInput)return 'Digite apenas números nesse campo para avançar.';
    if(v.rangeUnderflow||v.rangeOverflow){const u=UNITS[f.name]?' '+UNITS[f.name]:'';return `Informe um valor entre ${f.min} e ${f.max}${u} para avançar.`}
    if(v.stepMismatch)return 'Use no máximo uma casa decimal (ex.: 65,5).';
    return 'Confira esse campo para avançar.';
  }

  let toast=null,timer=null,current=null,batch=false;
  function hide(){clearTimeout(timer);current=null;if(toast)toast.classList.remove('pv-show')}
  function notify(f){
    if(!toast){
      toast=document.createElement('div');toast.id='pv-toast';
      toast.setAttribute('role','alert');toast.setAttribute('aria-live','assertive');
      toast.innerHTML='<span class="pv-icon" aria-hidden="true">⚠️</span><div class="pv-body"><strong></strong><p></p></div><button type="button" class="pv-close" aria-label="Fechar aviso">×</button>';
      toast.querySelector('.pv-close').addEventListener('click',hide);
      document.body.append(toast);
    }
    current=f;
    toast.querySelector('strong').textContent=fieldName(f);
    toast.querySelector('p').textContent=message(f);
    toast.classList.remove('pv-show');void toast.offsetWidth;toast.classList.add('pv-show');
    clearTimeout(timer);timer=setTimeout(hide,6000);
  }

  function mark(f){
    f.classList.add('pv-invalid');f.setAttribute('aria-invalid','true');
    const l=f.closest('label');if(!l)return;
    l.classList.add('pv-invalid-label');
    let s=l.querySelector('.pv-msg');
    if(!s){s=document.createElement('small');s.className='pv-msg';l.append(s)}
    s.textContent=message(f);
  }
  function unmark(f){
    f.classList.remove('pv-invalid');f.removeAttribute('aria-invalid');
    const l=f.closest('label');
    if(l){l.classList.remove('pv-invalid-label');l.querySelector('.pv-msg')?.remove()}
    if(current===f)hide();
  }

  // Interceptado na captura: "invalid" nao borbulha. preventDefault() esconde o balao nativo.
  document.addEventListener('invalid',e=>{
    const f=e.target,form=inForm(f);if(!form)return;
    e.preventDefault();
    if(!batch){
      batch=true;setTimeout(()=>{batch=false},0);
      form.querySelectorAll('.pv-invalid').forEach(unmark);
      notify(f);
      f.focus({preventScroll:true});
      (f.closest('label')||f).scrollIntoView({block:'center',behavior:'smooth'});
    }
    mark(f);
  },true);

  // Assim que o campo fica valido, some o destaque (usa validity, sem disparar novo "invalid").
  const revalidate=e=>{const f=e.target;if(!f?.classList?.contains('pv-invalid')||!inForm(f))return;if(f.validity.valid)unmark(f);else{const s=f.closest('label')?.querySelector('.pv-msg');if(s)s.textContent=message(f)}};
  document.addEventListener('input',revalidate,true);
  document.addEventListener('change',revalidate,true);
})();
