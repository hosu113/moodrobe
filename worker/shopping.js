const stores={
 wv:{name:'더블유브이프로젝트',host:'www.wvproject.co.kr'},
 hotping:{name:'핫핑',host:'hotping.co.kr'},
 mardi:{name:'마르디 메크르디',host:'mardimercredi.com'},
 rockfish:{name:'락피쉬웨더웨어',host:'rockfish-weatherwear.co.kr'}
};
const imageHosts=new Set([...Object.values(stores).map(s=>s.host),'wvproject.co.kr','www.hotping.co.kr','www.mardimercredi.com','www.rockfish-weatherwear.co.kr','ecimg.cafe24img.com']);
const privateJSON=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const attr=(tag,key)=>new RegExp('\\s'+key+'\\s*=\\s*["\\x27]([^"\\x27]+)["\\x27]','i').exec(tag)?.[1]||'';
const unescapeText=s=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ').trim();
function productImage(raw,base){
 try{const url=new URL(unescapeText(raw),base);
  if(url.protocol!=='https:'||url.port||url.username||url.password||!imageHosts.has(url.hostname)||
   !/\/web\/product\/(?:tiny|small|medium|big|extra|t?large)\//i.test(url.pathname)||!/\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname))return '';
  url.search='';url.hash='';return url.href;
 }catch{return '';}
}
export function parseCards(html,storeKey){
 const store=stores[storeKey];if(!store)return [];
 const base='https://'+store.host;
 const chunks=html.split(/\bid=["']anchorBoxId_(\d+)["']/i),products=[];
 for(let i=1;i<chunks.length&&products.length<32;i+=2){
  const id=chunks[i],card=chunks[i+1].slice(0,10000).split(/<\/li>/i)[0];
  if(/icon[_-]soldout|품절\s*<\/span>|alt=["'](?:품절|sold out)["']/i.test(card))continue;
  const links=card.match(/<a\b[^>]+>/gi)||[];
  const href=links.map(tag=>attr(tag,'href')).find(s=>s.startsWith('/product/')&&(s.includes('/'+id+'/')||s.includes('product_no='+id)));
  if(!href)continue;
  const tags=card.match(/<img\b[^>]+>/gi)||[];
  let photo='',alt='';
  for(const tag of tags){photo=productImage(attr(tag,'data-src')||attr(tag,'src'),base);if(photo){alt=attr(tag,'alt');break;}}
  if(!photo)continue;
  const titleBlock=card.match(/class=["'][^"']*\bname\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)?.[1];
  let name=titleBlock?unescapeText(titleBlock.replace(/<strong\b[^>]*class=["']title[^>]*>[\s\S]*?<\/strong>/gi,'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ')):'';
  if(!name){try{name=unescapeText(alt)||decodeURIComponent(href.split('/')[2]).replace(/-/g,' ');}catch{continue;}}
  name=name.replace(/^상품명\s*:\s*/,'').trim();if(!name)continue;
  products.push({id:storeKey+'-'+id,name:name.slice(0,100),store:store.name,shop:base+'/product/detail.html?product_no='+id,photo});
 }
 return products;
}
async function bytes(response,limit){
 if(!response.ok||Number(response.headers.get('Content-Length'))>limit)throw Error('unavailable');
 const reader=response.body.getReader(),parts=[];let size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;
  if(size>limit){await reader.cancel();throw Error('oversize');}parts.push(value);}
 }finally{reader.releaseLock();}
 return new Blob(parts);
}
const keywords=[
 ['린넨','리넨','linen'],['부츠','부트','boots','boot'],['방한','패딩','윈터','winter','snow','퍼안감'],
 ['방수','waterproof','레인','rain'],['논슬립','미끄럼','트레드','non-slip','vibram'],
 ['셔츠','shirt'],['반팔','쇼트슬리브','short sleeve'],['샌들','sandal'],['바람막이','윈드','windbreaker'],
 ['반바지','쇼츠','shorts'],['팬츠','바지','pants'],['재킷','자켓','jacket'],['스니커즈','운동화','sneaker'],
 ['레인코트','우비','raincoat'],['니트','스웨터','knit','sweater'],['모자','캡','hat','cap']
];
const aliases=word=>keywords.find(group=>group.includes(word))||[word];
async function suitableProducts(store,query,term){
 const exact=await searchStore(store,query);
 if(exact.length||query===term)return exact;
 const tokens=query.toLowerCase().replace(term,' ').trim().split(/\s+/).filter(Boolean);
 const rank=options=>options.map(p=>{
  const name=p.name.toLowerCase(),score=tokens.filter(token=>aliases(token).some(word=>name.includes(word))).length;
  return {...p,score,related:true};
 }).filter(p=>{
  const name=p.name.toLowerCase();
  return (!tokens.length||p.score>0)&&aliases(term).some(t=>name.includes(t))&&
   !(term==='셔츠'&&/티셔츠|티셔트|t-?shirt|스웨트셔츠/i.test(name));
 }).sort((a,b)=>b.score-a.score);
 const byType=rank(await searchStore(store,term));
 if(byType.length||!tokens.length)return byType;
 // Retailers may index a fabric under its Korean spelling and list the type in English.
 const terms=[...new Set(aliases(tokens[0]).slice(0,2))].filter(t=>t!==query&&t!==term);
 const more=await Promise.allSettled(terms.map(t=>searchStore(store,t)));
 return [...new Map(rank(more.flatMap(r=>r.status==='fulfilled'?r.value:[])).map(p=>[p.id,p])).values()];
}
async function searchStore(storeKey,query){
 const url=new URL('/product/search.html','https://'+stores[storeKey].host);url.searchParams.set('keyword',query);
 const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(9000)});
 return parseCards(await (await bytes(res,4*1024*1024)).text(),storeKey);
}
export async function shopRequest(req){
 if(req.method!=='GET')return privateJSON({error:'잘못된 요청이에요.'},405);
 const url=new URL(req.url);
 if(url.pathname==='/api/shop-photo'){
  const raw=url.searchParams.get('src')||'',source=productImage(raw,'https://invalid.invalid');
  if(!source||raw!==source)return privateJSON({error:'상품 사진 주소를 확인해 주세요.'},400);
  try{const response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(10000)});
   const type=(response.headers.get('content-type')||'').split(';')[0].toLowerCase();
   if(!['image/jpeg','image/webp','image/png'].includes(type))throw Error('type');
   return new Response(await bytes(response,5*1024*1024),{headers:{'Content-Type':type,'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'}});
  }catch{return privateJSON({error:'상품 사진을 불러올 수 없어요.'},502);}
 }
 const q=(url.searchParams.get('q')||'').trim(),cat=url.searchParams.get('cat');
 const term=(url.searchParams.get('term')||q).trim();
 if(!q||q.length>38||!term||term.length>38)return privateJSON({error:'검색어를 확인해 주세요.'},400);
 const female=url.searchParams.get('gender')==='여성';
 const mallIds=cat==='신발'?['rockfish',female?'hotping':'wv']:female?['hotping','mardi','wv']:['wv','mardi'];
 const results=await Promise.allSettled(mallIds.map(id=>suitableProducts(id,q,term)));
 const lists=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
 if(!lists.length)return privateJSON({error:'쇼핑몰에 연결할 수 없어요.'},503);
 const products=lists.flatMap(list=>list.map((p,rank)=>({...p,rank}))).sort((a,b)=>Number(!!a.related)-Number(!!b.related)||(b.score||0)-(a.score||0)||a.rank-b.rank).slice(0,3).map(({rank,score,...p})=>p);
 return privateJSON({products});
}
