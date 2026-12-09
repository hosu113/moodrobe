import {catalog} from './musinsa-catalog.js';
import {productLink,photoProductId,minRecommendations,maxRecommendations} from './musinsa.js';

const garmentFamilies=[
 ['반팔 티셔츠','반소매 티셔츠','반팔티','반팔티셔츠','반소매티','숏슬리브','short sleeve','t-shirt'],
 ['긴팔 티셔츠','긴소매 티셔츠','긴팔티','롱슬리브','long sleeve'],
 ['티셔츠','티셔트','t-shirt','tshirt'],['셔츠','남방','블라우스','shirt'],
 ['샌들','샌달','sandal','sandals'],['부츠','부트','boots'],['트레킹화','등산화','하이킹 슈즈'],['운동화','스니커즈','sneakers'],
 ['반바지','쇼츠','숏 팬츠','shorts'],['바지','팬츠','pants'],['재킷','자켓','jacket'],
 ['바람막이','윈드브레이커','windbreaker'],['레인코트','우비','우의','rain coat','raincoat'],
 ['래시가드','래쉬가드','rashguard'],['볼캡','야구모자','ball cap'],['버킷햇','버킷 햇','버킷/사파리햇'],
 ['후드티','후드 티셔츠','후디','hoodie','hooded sweatshirt'],['와이드 데님','데님 팬츠','데님','jeans'],
 ['슬랙스','slacks'],['치노 팬츠','치노','chino'],['롱스커트','롱 스커트','long skirt'],
 ['로퍼','loafer'],['러닝화','런닝화','running shoes'],['더비 슈즈','더비','derby'],['블레이저','blazer'],
 ['숏 패딩','숏패딩','쇼트 다운'],['가디건','카디건','cardigan'],
 ['백팩','배낭','backpack'],['토트백','토트 백','에코백','tote bag'],['크로스백','크로스 백','crossbody'],['가방','bag'],
 ['머플러','목도리','스카프','muffler'],['비니','beanie'],['모자','햇','캡','hat'],['니트','스웨터','knit']
];
const groups=[...garmentFamilies,
 ['방수','워터프루프','waterproof'],['방한','패딩','윈터','퍼안감','winter'],
 ['미끄럼방지','논슬립','non-slip'],['린넨','리넨','linen'],['코튼','면','수피마','cotton','supima'],
 ['가벼운','얇은','경량','라이트웨이트','lightweight','초경량'],['시원한','쿨','냉감','cool'],
 ['나일론','nylon'],['울','wool'],['스트랩','스트랩형','strap']
];
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s_-]/g,'');
const words=s=>groups.find(g=>g.some(v=>norm(v)===norm(s)))||[s];
export function listingProduct(row){
 const [id,name,brand,photo,category,kind,gender]=row,shop=productLink(id);
 if(!shop||String(id)!==photoProductId(photo)||typeof name!=='string'||!name.trim())return null;
 return {id:'musinsa-'+id,name:name.slice(0,120),store:'무신사',brand:typeof brand==='string'?brand:'',photo,shop,category,kind,gender};
}
const categories={'상의':['상의'],'하의':['바지','스커트'],'아우터':['아우터'],'신발':['신발'],'모자':['모자'],'가방':['가방']};
function garmentType(q,term,cat){
 const query=norm(q);
 if(/반팔|반소매/.test(query)&&/티셔츠|반팔티/.test(query))return groups[0];
 if(/긴팔|긴소매/.test(query)&&/티셔츠|긴팔티/.test(query))return groups[1];
 const named=words(term);
 if(groups.includes(named)&&term!==cat)return named;
 // The stylist can supply the whole phrase or a broad slot such as "신발".
 return garmentFamilies.find(group=>group.some(alias=>query.includes(norm(alias))))||named;
}
export function searchKeywords(q,term,cat){
 const type=garmentType(q,term,cat);
 const broader=norm(term)===norm(q)||term===cat?type[0]:term;
 return [...new Set([q,broader])];
}
function rank(list,q,term,cat,gender){
 const query=norm(q),type=garmentType(q,term,cat);
 const aliases=type.map(norm).sort((a,b)=>b.length-a.length);
 const typeWords=new Set(type.flatMap(alias=>alias.split(/\s+/).map(norm)));
 const modifiers=q.split(/[\s,/]+/).map(norm).map(word=>{
  const suffix=aliases.find(alias=>word.endsWith(alias));
  return suffix?word.slice(0,-suffix.length):word;
 }).filter(word=>word&&word!==norm(cat)&&!typeWords.has(word)&&!type.some(t=>words(word).includes(t)));
 const materials=[['면','코튼','수피마','cotton','supima'],['린넨','리넨','linen'],['나일론','nylon']];
 const required=materials.filter(group=>group.some(v=>q.split(/\s+/).includes(v)));
 const results=[];
 for(const p of list){
  if(!p||p.gender&&(gender==='남성'&&p.gender==='여성'||gender==='여성'&&p.gender==='남성'))continue;
  const shelf=p.category==='원피스/스커트'&&p.kind?.includes('스커트')?'스커트':p.category;
  if(categories[cat]&&shelf&&shelf!=='스포츠/레저'&&!categories[cat].includes(shelf))continue;
  const name=norm(p.name),label=norm(p.name+' '+(p.kind||''));
  if(!type.some(t=>label.includes(norm(t))))continue;
  if(/스트랩|strap/.test(query)){
   if(!/스트랩|strap/.test(name))continue;
   if(type.includes('샌들')&&!type.some(t=>name.includes(t))&&p.kind?.includes('/'))continue;
  }
  if(required.some(group=>!group.some(v=>name.includes(norm(v)))))continue;
  if(type===groups[3]&&/티셔츠|스웨트셔츠|tshirt|sweatshirt/.test(label))continue;
  if(/얇은|가벼운|경량/.test(query)&&/헤비|해비|고중량|기모|heavyweight/.test(name))continue;
  const matched=modifiers.filter(w=>words(w).some(v=>label.includes(norm(v)))).length;
  if(modifiers.length&&!matched)continue;
  const {category,kind,gender:audience,...card}=p;
  results.push({card,score:matched,related:matched<modifiers.length});
 }
 results.sort((a,b)=>b.score-a.score);
 return results;
}
export function matchProducts(list,q,term,cat,gender){
 const unique=new Map();
 for(const {card,related} of rank(list,q,term,cat,gender)){
  if(!unique.has(card.id))unique.set(card.id,{...card,related});
  if(unique.size===maxRecommendations)break;
 }
 return [...unique.values()];
}
// Fill a short live listing from verified inventory, keeping exact matches first.
export function recommendations(live,q,term,cat,gender){
 const products=matchProducts(live,q,term,cat,gender);
 const liveCount=products.length;
 if(liveCount>=minRecommendations)return {products,source:'live'};
 const inventory=catalog.map(listingProduct).filter(Boolean);
 const ids=new Set(products.map(p=>p.id));
 function append(cards,alternative=false){
  for(const card of cards){
   if(ids.has(card.id))continue;
   products.push(alternative?{...card,alternative:true}:card);
   ids.add(card.id);
   if(products.length===maxRecommendations)break;
  }
 }
 append(matchProducts(inventory,q,term,cat,gender));
 if(products.length<minRecommendations){
  const family=garmentType(q,term,cat);
  if(garmentFamilies.includes(family)){
   append(matchProducts([...live,...inventory],family[0],family[0],cat,gender),true);
  }
 }
 // When a specialist style is scarce, label other garments from the same slot explicitly.
 if(products.length&&products.length<minRecommendations&&categories[cat]){
  const eligible=inventory.filter(p=>categories[cat].includes(p.category)&&
   (!gender||gender==='공용'||!p.gender||p.gender==='공용'||p.gender===gender));
  for(const item of eligible){
   if(products.length>=minRecommendations)break;
   append([item],true);
  }
 }
 const source=liveCount?(liveCount===products.length?'live':'mixed'):products.length?'catalog':'unavailable';
 return {products,source};
}
export function catalogProducts(q,term,cat,gender){
 return recommendations([],q,term,cat,gender).products;
}
