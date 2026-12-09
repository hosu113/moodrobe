import {listingProduct,searchKeywords,matchProducts,recommendations} from '../room/musinsa-match.js';
import {productLink,photoProductId,minRecommendations} from '../room/musinsa.js';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export function parseSearch(html){
 const script=/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
 if(!script)throw Error('listing-format');
 const queries=JSON.parse(script[1]).props?.pageProps?.dehydratedState?.queries;
 const pages=queries?.flatMap(q=>q.state?.data?.pages||[]).filter(p=>Array.isArray(p.items));
 if(!pages?.length)throw Error('listing-format');
 const items=pages.flatMap(p=>p.items).filter(x=>x&&!x.isSoldOut&&!x.isAd&&!x.usedConditionGrade&&x.goodsLinkUrl===productLink(x.goodsNo));
 return items.map(p=>listingProduct([p.goodsNo,p.goodsName,p.brandName,p.thumbnail,p.displayCategoryDepth1Name,p.displayCategoryDepth2Name,p.displayGenderText])).filter(Boolean);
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
 let listed=false;
 const live=[];
 for(const keyword of searchKeywords(q,term,cat)){
  try{
   const list=await search(keyword);listed=true;
   live.push(...list);
   const products=matchProducts(live,q,term,cat,gender);
   if(products.length>=minRecommendations)return json({products,source:'live'});
  }catch{continue;}
 }
 const result=recommendations(live,q,term,cat,gender);
 if(!result.products.length&&listed)result.source='live';
 return json(result);
}
