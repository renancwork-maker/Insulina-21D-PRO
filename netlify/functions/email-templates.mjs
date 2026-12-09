import {materials} from './lib/vip-materials.mjs';
// E-mails de instruções para entrar no aplicativo. Suporte somente por e-mail (sem WhatsApp).
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const C={deep:'#16382a',green:'#196747',cream:'#fbf8f1',page:'#e9e5d7',gold:'#a17b22',goldSoft:'#f3d38b',line:'#d9c293',ink:'#173b31',muted:'#53645b'};
const SANS="Poppins,'Segoe UI',Arial,sans-serif",SERIF="Georgia,'Times New Roman',serif";
const SUPPORT='suporte@digitalco.site';
export function buildAccessInstructionsEmail({email,name='',appUrl,reason='manual',tier='basic'}) {
 const origin=new URL(appUrl).origin;
 if(!origin.startsWith('https://'))throw Error('invalid_app_url');
 const app=origin+'/';
 // Os links destes e-mails abrem o fluxo de confirmação com o endereço já preenchido.
 const loginLink=app+'?privado=1&email='+encodeURIComponent(email);
 const first=String(name||'').trim().split(/\s+/)[0]||'cliente';
 const intro=reason==='corrected'?'Seu acesso foi corrigido.':reason==='purchase'?'Pagamento aprovado! Seu acesso está liberado.':reason==='reminder'?'Sua rotina de 21 dias já está disponível.':'Seu acesso está liberado.';
 const subject=reason==='corrected'?'Seu acesso ao Segredo da Insulina foi corrigido':reason==='purchase'?'Compra confirmada — como acessar Segredo da Insulina':reason==='reminder'?'Seu acesso ao Segredo da Insulina está disponível':'Instruções de acesso — Segredo da Insulina';
 const steps=[['📲','Abra o app'],['✉️','Peça o código'],['✅','Confirme o código']];
 const instructions='Confira o e-mail de acesso no app e solicite o código. Ele chegará em uma mensagem separada. Volte ao app, digite o código recebido e toque em Confirmar código.';
 const missingCode='Se o código demorar, confira a pasta Spam ou Lixo Eletrônico.';
 const vip=tier==='premium';
 const library=app+'?privado=1&vip=materials';
 const vipText=vip?'\n\nPlano VIP: seus PDFs exclusivos (confirme o e-mail da compra para abrir):\n'+materials.map(m=>m.title+': '+library+'&material='+m.id).join('\n'):'';
 const vipHtml=vip?`<tr><td style="padding:0 28px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${C.line};border-radius:14px"><tr><td style="padding:16px 18px"><p style="margin:0 0 4px;font-size:11px;letter-spacing:.11em;font-weight:bold;color:${C.gold};text-transform:uppercase">Plano VIP</p><h2 style="margin:0 0 8px;font:bold 18px ${SERIF};color:${C.deep}">📚 Seus PDFs exclusivos</h2><ul style="margin:0 0 12px;padding-left:20px;line-height:1.8;font-size:14px">${materials.map(m=>'<li><a style="color:'+C.green+'" href="'+esc(library+'&material='+m.id)+'">'+esc(m.title)+'</a></li>').join('')}</ul><a href="${esc(library)}" style="display:inline-block;background:${C.deep};color:#fff;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 16px;border-radius:10px">Abrir biblioteca VIP</a></td></tr></table></td></tr>`:'';
 const stepCells=steps.map(([icon,label],i)=>`<td width="33%" align="center" valign="top" style="padding:0 4px"><div style="width:50px;height:50px;line-height:50px;margin:0 auto 8px;background:#fff;border:1px solid ${C.line};border-radius:25px;font-size:22px">${icon}</div><p style="margin:0;font-size:13px;font-weight:bold;color:${C.deep}">${i+1}. ${esc(label)}</p></td>`).join('');
 const text=`Olá, ${first}!\n\n${intro}\n\nSeu e-mail de acesso: ${email}\n\nEntrar no aplicativo:\n${loginLink}\n\n${instructions}\n${missingCode}\n\nAplicativo: ${app}${vipText}\n\nDúvidas? ${SUPPORT}\nEquipe Clube do Segredo`;
 const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:${C.page};font-family:${SANS};color:${C.ink}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${C.cream};border-radius:22px;overflow:hidden;border:1px solid ${C.line}">`
  +`<tr><td align="center" style="background:${C.deep};padding:28px 28px 26px"><img src="${esc(app)}images/icon-192.png" width="64" height="64" alt="Segredo da Insulina" style="display:block;margin:0 auto 14px;border-radius:16px;border:0"><p style="margin:0 0 8px;font-size:11px;letter-spacing:.11em;font-weight:bold;color:${C.goldSoft};text-transform:uppercase">Segredo da Insulina • 21 dias</p><h1 style="margin:0;font:bold 26px/1.25 ${SERIF};color:#fff">Entre no seu aplicativo</h1></td></tr>`
  +`<tr><td align="center" style="padding:24px 28px 4px"><p style="margin:0;font-size:17px;font-weight:bold">Olá, ${esc(first)}!</p><p style="margin:6px 0 0;font-size:15px;color:${C.muted}">${esc(intro)}</p></td></tr>`
  +`<tr><td style="padding:16px 28px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${C.line};border-radius:14px"><tr><td align="center" style="padding:14px 16px"><p style="margin:0 0 4px;font-size:11px;letter-spacing:.11em;font-weight:bold;color:${C.gold};text-transform:uppercase">Seu e-mail de acesso</p><p style="margin:0;font-size:18px;font-weight:bold;color:${C.deep};word-break:break-all">${esc(email)}</p></td></tr></table></td></tr>`
  +`<tr><td style="padding:18px 28px 6px"><a href="${esc(loginLink)}" style="display:block;background:${C.green};color:#fff;text-decoration:none;text-align:center;font-weight:bold;font-size:18px;padding:18px 20px;border-radius:14px">Entrar no aplicativo</a></td></tr>`
  +`<tr><td style="padding:20px 20px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${stepCells}</tr></table></td></tr>`
  +`<tr><td align="center" style="padding:10px 28px 22px"><p style="margin:0;font-size:14px;line-height:1.5;color:${C.ink}">${esc(instructions)}</p><p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:${C.muted}">${esc(missingCode)}</p></td></tr>`
  +vipHtml
  +`<tr><td align="center" style="background:#fff;border-top:1px solid ${C.line};padding:16px 28px"><p style="margin:0;font-size:13px;color:${C.muted}">Dúvidas? Escreva para <a href="mailto:${SUPPORT}" style="color:${C.green};font-weight:bold">${SUPPORT}</a></p><p style="margin:6px 0 0;font-size:12px;color:${C.muted}">Ou acesse: <a href="${esc(app)}" style="color:${C.green}">${esc(app)}</a></p></td></tr>`
  +`</table></td></tr></table></body></html>`;
 return {subject:vip&&reason==='purchase'?'Compra VIP confirmada — seus materiais exclusivos':subject,text,html};
}
export function buildEmail({name,email,appUrl,tier}){return buildAccessInstructionsEmail({name,email,appUrl,reason:'purchase',tier});}
export function buildNoLoginReminderEmail({name,email,appUrl}){return buildAccessInstructionsEmail({name,email,appUrl,reason:'reminder'});}
