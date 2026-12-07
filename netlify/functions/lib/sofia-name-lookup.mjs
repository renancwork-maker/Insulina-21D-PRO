// Busca de cadastro pelo nome completo (fallback quando o telefone verificado não localiza a cliente).
// Nome NÃO comprova identidade: por isso o e-mail volta sempre mascarado.
export const mask=e=>{const [u='',d='']=String(e||'').split('@');const i=d.indexOf('.');return !u||i<1?null:u.slice(0,2)+'***@'+d.slice(0,2)+'***'+d.slice(i)};
export const cleanName=n=>String(n||'').normalize('NFC').replace(/\s+/g,' ').trim().slice(0,150);
export async function byName(admin,nome){
 const n=cleanName(nome);
 if(n.split(' ').length<2||!/^[\p{L}' .-]+$/u.test(n))return {status:'name_invalid'};
 const {data,error}=await admin.from('profiles').select('email,active').ilike('name',n.replace(/[\\%_]/g,'\\$&')).limit(2);
 if(error)throw error;
 if(!data?.length)return {status:'not_found'};
 if(data.length>1)return {status:'ambiguous'};
 return {status:'found_by_name',email_mascarado:mask(data[0].email),acesso_ativo:data[0].active===true};
}
