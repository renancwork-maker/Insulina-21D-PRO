import {materials} from './lib/vip-materials.mjs';
// Somente e-mails de instruções para login sem código ou por código (OTP).
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Cores do aplicativo: verde profundo, creme e dourado.
const C={deep:'#16382a',green:'#196747',cream:'#fbf8f1',page:'#e9e5d7',gold:'#a17b22',goldSoft:'#f3d38b',line:'#d9c293',ink:'#173b31',muted:'#53645b'};
const SANS="Poppins,'Segoe UI',Arial,sans-serif",SERIF="Georgia,'Times New Roman',serif";
export function buildAccessInstructionsEmail({email,name='',appUrl,reason='manual',tier='basic'}) {
 const origin=new URL(appUrl).origin;
 if(!origin.startsWith('https://'))throw Error('invalid_app_url');
 const app=origin+'/';
 // Link que abre o app já com o e-mail da compra preenchido (o app valida o formato antes de usar).
 const loginLink=app+'?email='+encodeURIComponent(email);
 const first=String(name||'').trim().split(/\s+/)[0]||'cliente';
 const intro=reason==='corrected'?'Corrigimos seu acesso ao Segredo da Insulina de 21 Dias. Você já pode entrar no aplicativo usando seu e-mail cadastrado.':reason==='purchase'?'Seu pagamento foi aprovado e seu acesso está disponível.':reason==='reminder'?'Sua rotina de 21 dias já está disponível. Para começar, siga as instruções:':'Seu acesso ao aplicativo está liberado.';
 const subject=reason==='corrected'?'Seu acesso ao Segredo da Insulina foi corrigido':reason==='purchase'?'Compra confirmada — como acessar Segredo da Insulina':reason==='reminder'?'Seu acesso ao Segredo da Insulina está disponível':'Instruções de acesso — Segredo da Insulina';
 const steps=['Abra o aplicativo pelo botão abaixo.','Confira se o e-mail da compra ('+email+') aparece preenchido. Se não aparecer, digite-o.','Toque em Entrar no aplicativo para usar o plano sem código.','Para acessar seus dados e fotos salvos na conta, escolha Acessar meus dados e fotos salvos e confirme o código enviado por e-mail.'];
 const vip=tier==='premium';
 const library=app+'?privado=1&vip=materials';
 const vipText=vip?'\n\nSeu Plano VIP inclui os materiais abaixo. Abra o link e confirme o e-mail da compra com o código para acessar os PDFs:\n'+materials.map(m=>m.title+': '+library+'&material='+m.id).join('\n')+'\n\nO acompanhamento humano individualizado está disponível no espaço VIP.':'';
 const vipHtml=vip?`<tr><td style="padding:0 28px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${C.line};border-radius:14px"><tr><td style="padding:18px"><p style="margin:0 0 4px;font-size:11px;letter-spacing:.11em;font-weight:bold;color:${C.gold};text-transform:uppercase">Plano VIP</p><h2 style="margin:0 0 8px;font:bold 19px ${SERIF};color:${C.deep}">Seus materiais exclusivos</h2><p style="margin:0 0 8px;font-size:14px;color:${C.muted}">Confirme seu e-mail para abrir e baixar os PDFs:</p><ul style="margin:0 0 10px;padding-left:20px;line-height:1.8;font-size:14px">${materials.map(m=>'<li><a style="color:'+C.green+'" href="'+esc(library+'&material='+m.id)+'">'+esc(m.title)+'</a></li>').join('')}</ul><p style="margin:0 0 6px;font-size:14px"><a style="color:${C.green};font-weight:bold" href="${esc(library)}">Abrir biblioteca VIP</a></p><p style="margin:0;font-size:13px;color:${C.muted}">Acompanhamento humano individualizado no espaço VIP do aplicativo.</p></td></tr></table></td></tr>`:'';
 const text=`Olá, ${first}!\n\n${intro}\n\n${steps.map((x,i)=>(i+1)+'. '+x).join('\n')}\n\nSeu e-mail: ${email}\nAplicativo: ${app}\nEntrar já com seu e-mail: ${loginLink}${vipText}\n\nSuporte: (11) 93238-3351\nEquipe Clube do Segredo`;
 const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:${C.page};font-family:${SANS};color:${C.ink}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${C.cream};border-radius:22px;overflow:hidden;border:1px solid ${C.line}">`
  +`<tr><td style="background:${C.deep};padding:28px 28px 24px"><p style="margin:0 0 10px;font-size:11px;letter-spacing:.11em;font-weight:bold;color:${C.goldSoft};text-transform:uppercase">Segredo da Insulina • 21 dias</p><h1 style="margin:0;font:bold 26px/1.2 ${SERIF};color:#fff">Seu acesso ao aplicativo</h1></td></tr>`
  +`<tr><td style="padding:26px 28px 8px"><p style="margin:0 0 8px;font-size:16px;font-weight:bold">Olá, ${esc(first)}!</p><p style="margin:0;font-size:15px;line-height:1.6;color:${C.muted}">${esc(intro)}</p></td></tr>`
  +`<tr><td style="padding:16px 28px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${C.line};border-radius:14px"><tr><td style="padding:14px 16px"><p style="margin:0 0 4px;font-size:11px;letter-spacing:.11em;font-weight:bold;color:${C.gold};text-transform:uppercase">Seu e-mail de acesso</p><p style="margin:0;font-size:17px;font-weight:bold;color:${C.deep};word-break:break-all">${esc(email)}</p></td></tr></table></td></tr>`
  +`<tr><td align="center" style="padding:20px 28px 8px"><a href="${esc(loginLink)}" style="display:block;background:${C.green};color:#fff;text-decoration:none;font-weight:bold;font-size:16px;padding:16px 20px;border-radius:12px">Entrar no aplicativo</a></td></tr>`
  +`<tr><td style="padding:8px 28px 4px"><p style="margin:0;font-size:13px;color:${C.muted};text-align:center">Endereço: <a href="${esc(app)}" style="color:${C.green}">${esc(app)}</a></p></td></tr>`
  +`<tr><td style="padding:18px 28px 8px"><h2 style="margin:0 0 8px;font:bold 18px ${SERIF};color:${C.deep}">Como entrar</h2><ol style="margin:0;padding-left:22px;line-height:1.7;font-size:14px">${steps.map(x=>'<li style="margin-bottom:4px">'+esc(x)+'</li>').join('')}</ol></td></tr>`
  +`<tr><td style="padding:12px 28px 24px"><p style="margin:0;padding:12px 14px;background:#fff3d3;border:1px solid ${C.goldSoft};border-radius:12px;font-size:13px;line-height:1.55"><b>IMPORTANTE: o acesso simples não exige código.</b> Para recuperar dados privados, confira também a pasta Spam/Lixo eletrônico se precisar localizar o código.</p></td></tr>`
  +vipHtml
  +`<tr><td style="background:#fff;border-top:1px solid ${C.line};padding:18px 28px"><p style="margin:0;font-size:13px;line-height:1.6;color:${C.muted}">Precisa de ajuda? <a href="https://wa.me/5511932383351" style="color:${C.green};font-weight:bold">(11) 93238-3351</a><br>Equipe Clube do Segredo</p></td></tr>`
  +`</table></td></tr></table></body></html>`;
 return {subject:vip&&reason==='purchase'?'Compra VIP confirmada — seus materiais exclusivos':subject,text,html};
}
export function buildEmail({name,email,appUrl,tier}){return buildAccessInstructionsEmail({name,email,appUrl,reason:'purchase',tier});}
export function buildNoLoginReminderEmail({name,email,appUrl}){return buildAccessInstructionsEmail({name,email,appUrl,reason:'reminder'});}
