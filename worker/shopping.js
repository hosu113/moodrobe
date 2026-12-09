import {catalog} from './musinsa-catalog.js';
import {productLink,photoProductId} from '../room/musinsa.js';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const groups=[
 ['반팔 티셔츠','반소매 티셔츠','반팔티','반팔티셔츠','반소매티','숏슬리브','short sleeve','t-shirt'],
 ['긴팔 티셔츠','긴소매 티셔츠','긴팔티','롱슬리브','long sleeve'],
 ['티셔츠','티셔트','t-shirt','tshirt'],['셔츠','남방','블라우스','shirt'],
 ['샌들','sandal'],['부츠','부트','boots'],['트레킹화','등산화','하이킹 슈즈'],['운동화','스니커즈','sneakers'],
 ['반바지','쇼츠','숏 팬츠','shorts'],['바지','팬츠','pants'],['재킷','자켓','jacket'],
 ['바람막이','윈드브레이커','windbreaker'],['레인코트','우비','우의','rain coat','raincoat'],
 ['래시가드','래쉬가드','rashguard'],['볼캡','야구모자','ball cap'],['버킷햇','버킷 햇','버킷/사파리햇'],
 ['방수','워터프루프','waterproof'],['방한','패딩','윈터','퍼안감','winter'],
 ['미끄럼방지','논슬립','non-slip'],['린넨','리넨','linen'],['코튼','면','수피마','cotton','supima'],
 ['가벼운','얇은','경량','라이트웨이트','lightweight','초경량'],['시원한','쿨','냉감','cool'],
 ['머플러','목도리','스카프','muffler'],['비니','beanie'],['모자','햇','캡','hat'],
 ['니트','스웨터','knit'],['나일론','nylon'],['울','wool']
];
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s_-]/g,'');
const words=s=>groups.find(g=>g.some(v=>norm(v)===norm(s)))||[s];
function product(row){
 const [id,name,brand,photo,category,kind,gender]=row,shop=productLink(id);
 if(!shop||String(id)!==photoProductId(photo)||typeof name!=='string'||!name.trim())return null;
 return {id:'musinsa-'+id,name:name.slice(0,120),store:'무신사',brand:typeof brand==='string'?brand:'',photo,shop,category,kind,gender};
}
export function parseSearch(html){
 const script=/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
 if(!script)throw Error('listing-format');
 const queries=JSON.parse(script[1]).props?.pageProps?.dehydratedState?.queries;
 const pages=queries?.flatMap(q=>q.state?.data?.pages||[]).filter(p=>Array.isArray(p.items));
 if(!pages?.length)throw Error('listing-format');
 const items=pages.flatMap(p=>p.items).filter(x=>x&&!x.isSoldOut&&!x.isAd&&!x.usedConditionGrade&&x.goodsLinkUrl===productLink(x.goodsNo));
 return items.map(p=>product([p.goodsNo,p.goodsName,p.brandName,p.thumbnail,p.displayCategoryDepth1Name,p.displayCategoryDepth2Name,p.displayGenderText])).filter(Boolean);
}
const categories={'상의':['상의'],'하의':['바지','스커트'],'아우터':['아우터'],'신발':['신발'],'모자':['모자']};
function rank(list,q,term,cat,gender){
 const query=norm(q);
 const type=/반팔|반소매/.test(query)&&/티셔츠|반팔티/.test(query)?groups[0]:
  /긴팔|긴소매/.test(query)&&/티셔츠|긴팔티/.test(query)?groups[1]:words(term);
 const modifiers=q.split(/[\s,/]+/).filter(w=>w&&!words(w).some(v=>type.some(t=>norm(v)===norm(t)))&&norm(w)!==norm(term));
 const materials=[['면','코튼','수피마','cotton','supima'],['린넨','리넨','linen'],['나일론','nylon']];
 const required=materials.filter(group=>group.some(v=>q.split(/\s+/).includes(v)));
 const results=[];
 for(const p of list){
  if(!p||p.gender&&(gender==='남성'&&p.gender==='여성'||gender==='여성'&&p.gender==='남성'))continue;
  if(categories[cat]&&p.category&&p.category!=='스포츠/레저'&&!categories[cat].includes(p.category))continue;
  const name=norm(p.name),label=norm(p.name+' '+(p.kind||''));
  if(!type.some(t=>label.includes(norm(t))))continue;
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
async function getPublic(url,limit,ms,accept){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
 try{
  const response=await fetch(url,{redirect:'error',signal:controller.signal,headers:{Accept:accept}});
  if(!response.ok||!response.body)throw Error('upstream-'+response.status);
  if(Number(response.headers.get('content-length'))>limit)throw Error('size');
  const reader=response.body.getReader(),parts=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('size');}parts.push(value);}
  }finally{reader.releaseLock();}
  return new Blob(parts,{type:(response.headers.get('content-type')||'').split(';')[0]});
 }finally{clearTimeout(timer);}
}
async function search(query){
 const url=new URL('https://www.musinsa.com/search/goods');url.searchParams.set('keyword',query);url.searchParams.set('gf','A');
 const page=await getPublic(url,4*1024*1024,5000,'text/html');
 return parseSearch(await page.text());
}
export async function shopRequest(req){
 if(req.method!=='GET')return json({error:'잘못된 요청이에요.'},405);
 const url=new URL(req.url);
 if(url.pathname==='/api/shop-photo'){
  const src=url.searchParams.get('src')||'';
  if(!photoProductId(src))return json({error:'무신사 상품 사진 주소를 확인해 주세요.'},400);
  try{const photo=await getPublic(src,5*1024*1024,7000,'image/*');
   if(!['image/jpeg','image/webp','image/png'].includes(photo.type))throw Error('image');
   return new Response(photo,{headers:{'Content-Type':photo.type,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'}});
  }catch{return json({error:'무신사 상품 사진을 불러오지 못했어요.'},502);}
 }
 const q=(url.searchParams.get('q')||'').trim(),term=(url.searchParams.get('term')||q).trim();
 if(!q||q.length>38||!term||term.length>38)return json({error:'검색어를 확인해 주세요.'},400);
 const cat=url.searchParams.get('cat'),gender=url.searchParams.get('gender');
 const from=list=>rank(list,q,term,cat,gender);
 let ranked=[],listed=false;
 for(const keyword of new Set([q,term])){
  try{ranked=from(await search(keyword));listed=true;}catch{break;}
  if(ranked.length)break;
 }
 const cached=!ranked.length;
 if(cached)ranked=from(catalog.map(product));
 const unique=new Map();
 for(const {card,related} of ranked){if(!unique.has(card.id))unique.set(card.id,{...card,related});if(unique.size===3)break;}
 return json({products:[...unique.values()],source:unique.size&&cached?'catalog':listed?'live':'unavailable'});
}
