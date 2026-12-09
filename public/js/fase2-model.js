(function(root){'use strict';
 const rotation=[[0,1,2,3],[1,2,3,0],[2,3,0,1],[3,0,1,2],[1,3,2,0],[2,0,3,1],[3,2,1,0]];
 const dishes=[
  ['Ovos mexidos com pão e fruta','Iogurte natural com aveia e fruta','Tapioca com ovo e fruta','Mingau de aveia com leite e fruta'],
  ['Frango grelhado, arroz, feijão e salada','Peixe assado, batata e legumes','Carne magra, arroz, feijão e legumes','Frango desfiado, mandioca e salada'],
  ['Iogurte natural com fruta','Pão com queijo e fruta','Aveia, leite e fruta','Fruta com iogurte e aveia'],
  ['Omelete com arroz e legumes','Frango, batata e salada','Peixe, arroz e feijão','Sopa de frango, mandioca e legumes']
 ];
 // Quantidades indicativas, reutiliza alimentos/tabela energética da fase 1; publicação condicionada à validação profissional.
 const bases=[
  [{ovo:100,pao:50,maca:130},{iogurte:170,aveia:35,mamao:150},{ovo:100,tapioca:55,laranja:130},{aveia:40,leite:200,banana:90}],
  [{frango:120,arroz:120,feijao:100,salada:100,azeite:5},{peixe:150,batata:220,legumes:150,azeite:5},{carne:120,arroz:120,feijao:100,legumes:150,azeite:5},{frango:120,mandioca:180,salada:100,azeite:5}],
  [{iogurte:170,maca:130,aveia:20},{pao:50,queijo:40,pera:130},{aveia:30,leite:200,banana:80},{iogurte:170,mamao:150,aveia:20}],
  [{ovo:150,arroz:100,legumes:150,azeite:5},{frango:120,batata:180,salada:100,azeite:5},{peixe:150,arroz:100,feijao:100,salada:80,azeite:5},{frango:120,mandioca:150,legumes:150,azeite:5}]
 ];
 const avg=p=>Math.round((p.diet_pct+p.water_pct+p.exercise_pct)/3);
 const days=(today,start)=>Math.floor((Date.parse(today+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000);
 const calendar=(today,start)=>{const d=days(today,start);return {day:Math.min(42,Math.max(22,22+d)),done:d>=21};};
 function targets(p,approved=false){const w=+p.weight_kg,h=+p.height_cm,a=+p.age,bmi=w/(h/100)**2;const factor={low:1.2,light:1.35,moderate:1.55}[p.activity];const tdee=Math.round((10*w+6.25*h-5*a+(p.sex==='male'?5:-161))*factor);const target=tdee-200;const review=p.needs_review||p.sex==='unspecified'||!Number.isFinite(tdee)||bmi<(a>=60?22:18.5)||bmi>=40||target<1500||target>3000||!approved;
 return {review,tdee:review?null:tdee,kcal:review?null:target,water:review?null:Math.min(3000,Math.round(w*30/50)*50),activity:p.needs_review?null:30};}
 function meals(p,day,approved,foods){const t=targets(p,approved),r=rotation[(day-22)%7];let selected=r.map((n,m)=>({name:dishes[m][n],items:{...bases[m][n]}}));if(t.review||!foods)return selected.map(x=>({name:x.name,items:null}));
 const energy=items=>Object.entries(items).reduce((s,[k,g])=>s+(foods[k]?.[1]||0)*g/100,0);
 // Reserve protein, vegetables, fruit, and dairy; adjust starch/fat quantities. Reject infeasible templates.
 const adjustable=new Set(['pao','aveia','tapioca','arroz','batata','mandioca','azeite']);const shares=[.25,.35,.15,.25];
 selected=selected.map((meal,i)=>{const fixed=Object.fromEntries(Object.entries(meal.items).filter(([k])=>!adjustable.has(k))),varies=Object.fromEntries(Object.entries(meal.items).filter(([k])=>adjustable.has(k)));const target=t.kcal*shares[i],den=energy(varies),ratio=den?(target-energy(fixed))/den:NaN;if(!Number.isFinite(ratio)||ratio<.35||ratio>2.5)return {...meal,items:null};const items={...fixed};for(const [k,v] of Object.entries(varies))items[k]=Math.max(1,Math.round(v*ratio));return {...meal,items,kcal:Math.round(energy(items))};});
 return selected.some(x=>!x.items)?selected.map(x=>({name:x.name,items:null})):selected;
 }
 root.Fase2Model={avg,days,calendar,targets,meals};
})(typeof window!=='undefined'?window:globalThis);
