// Approved culinary instructions extracted from the 14 local HTML recipe cards.
export const recipes=[
 {
  "topic": "receita_01",
  "name": "Água de Berinjela com Limão",
  "ingredients": [
   "500 ml de água filtrada",
   "3 rodelas finas de berinjela bem lavada",
   "2 rodelas de limão com casca bem higienizada"
  ],
  "prep": "Coloque tudo em jarra limpa, mantenha refrigerado por cerca de 1 hora e sirva. Descarte o restante após 24 horas; lave bem os vegetais."
 },
 {
  "topic": "receita_02",
  "name": "Smoothie de Cenoura e Gengibre",
  "ingredients": [
   "1 cenoura pequena lavada e picada",
   "1/2 banana madura",
   "150 ml de iogurte natural ou bebida vegetal sem açúcar",
   "1 pedacinho pequeno de gengibre fresco",
   "Gelo opcional"
  ],
  "prep": "Bata tudo no liquidificador até ficar homogêneo. Ajuste a consistência com água, sem coar."
 },
 {
  "topic": "receita_03",
  "name": "Smoothie de Banana Verde e Canela",
  "ingredients": [
   "2 colheres de sopa de biomassa de banana verde já cozida",
   "1/2 banana madura",
   "180 ml de leite ou bebida vegetal sem açúcar",
   "1 pitada de canela"
  ],
  "prep": "Use biomassa pronta ou preparada com banana verde cozida corretamente. Bata com os demais ingredientes até ficar cremoso."
 },
 {
  "topic": "receita_04",
  "name": "Suco de Beterraba e Laranja",
  "ingredients": [
   "1/4 de beterraba pequena bem lavada",
   "1 laranja pequena descascada, sem sementes",
   "100 ml de água gelada",
   "Gelo opcional"
  ],
  "prep": "Bata a beterraba, a laranja inteira e a água. Evite coar para preservar parte das fibras."
 },
 {
  "topic": "receita_05",
  "name": "Suco de Melancia e Hortelã",
  "ingredients": [
   "1 xícara de melancia picada e sem sementes",
   "5 folhas de hortelã higienizadas",
   "100 ml de água",
   "Gelo a gosto"
  ],
  "prep": "Bata rapidamente no liquidificador e beba sem coar. Não precisa adicionar açúcar."
 },
 {
  "topic": "receita_06",
  "name": "Água de Pepino e Hortelã",
  "ingredients": [
   "500 ml de água filtrada",
   "5 rodelas de pepino com casca bem lavada",
   "4 folhas de hortelã bem higienizadas",
   "Gelo opcional"
  ],
  "prep": "Misture na jarra, leve à geladeira por 30 minutos e consuma no dia."
 },
 {
  "topic": "receita_07",
  "name": "Suco de Abacaxi e Cúrcuma",
  "ingredients": [
   "2 fatias pequenas de abacaxi",
   "150 ml de água gelada",
   "1 pitada de cúrcuma em pó",
   "Gelo opcional"
  ],
  "prep": "Bata o abacaxi com a água e a cúrcuma. Sirva sem coar e sem adoçar."
 },
 {
  "topic": "receita_08",
  "name": "Suco de Uva e Canela",
  "ingredients": [
   "10 uvas sem sementes lavadas",
   "150 ml de água gelada",
   "1 pitada de canela em pó",
   "Gelo opcional"
  ],
  "prep": "Bata as uvas inteiras com água e canela. Não coe; sirva uma porção pequena."
 },
 {
  "topic": "receita_09",
  "name": "Suco de Morango e Chia",
  "ingredients": [
   "5 morangos grandes bem lavados",
   "150 ml de água ou iogurte natural sem açúcar",
   "1 colher de chá de chia",
   "Gelo opcional"
  ],
  "prep": "Bata os morangos com o líquido, misture a chia e aguarde cerca de 10 minutos antes de beber."
 },
 {
  "topic": "receita_10",
  "name": "Limonada de Gengibre e Hortelã",
  "ingredients": [
   "Suco de 1/2 limão",
   "250 ml de água fria",
   "2 folhas de hortelã higienizadas",
   "1 lasca muito fina de gengibre",
   "Gelo"
  ],
  "prep": "Misture ou bata brevemente todos os ingredientes. Sirva sem açúcar; retire a lasca de gengibre se o sabor ficar forte."
 },
 {
  "topic": "receita_11",
  "name": "Vitamina de Mamão e Linhaça",
  "ingredients": [
   "1/2 xícara de mamão maduro",
   "170 g de iogurte natural sem açúcar",
   "1 colher de chá de linhaça moída",
   "Água para ajustar a textura"
  ],
  "prep": "Bata o mamão e o iogurte, misture a linhaça e sirva. Não precisa coar."
 },
 {
  "topic": "receita_12",
  "name": "Vitamina de Beterraba e Maçã",
  "ingredients": [
   "1/4 de beterraba pequena lavada",
   "1/2 maçã com casca sem sementes",
   "150 ml de iogurte natural ou água",
   "Gelo opcional"
  ],
  "prep": "Corte em pedaços pequenos e bata com o líquido até ficar cremoso. Sirva sem coar."
 },
 {
  "topic": "receita_13",
  "name": "Smoothie de Maracujá e Aveia",
  "ingredients": [
   "Polpa de 1 maracujá pequeno",
   "160 g de iogurte natural sem açúcar",
   "1 colher de sopa de aveia",
   "Água ou gelo para ajustar"
  ],
  "prep": "Bata a polpa com o iogurte e a aveia. Se preferir menos sementes, retire parte antes de bater."
 },
 {
  "topic": "receita_14",
  "name": "Suco de Cenoura e Laranja",
  "ingredients": [
   "1 cenoura pequena picada",
   "1 laranja pequena descascada",
   "120 ml de água gelada",
   "Gelo opcional"
  ],
  "prep": "Bata a cenoura com a laranja e a água. Evite coar e sirva na hora."
 }
];
const norm=s=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim().replace(/[?! .]+$/,"");
export function recipeTopic(text){const t=norm(text).replace(/^(?:como (?:faco|fazer|preparo|preparar) (?:a |o |uma |um )?|receita (?:de |do |da )?)/,"");return recipes.find(r=>norm(r.name)===t)?.topic||null;}
export function recipeReply(topic){const r=recipes.find(x=>x.topic===topic);return r?`${r.name}\nIngredientes: ${r.ingredients.join("; ")}.\nModo de preparo: ${r.prep}${r.topic==="receita_09"?" Deixe a chia hidratar completamente; não consuma sementes secas.":""}\nInformação culinária; não substitui orientação de saúde.`:null;}
