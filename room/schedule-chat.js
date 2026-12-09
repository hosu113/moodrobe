import {isMusinsaProduct,photoProductId,thumbnail} from './musinsa.js';
import {escapeHTML as esc} from './common.js';
import {colorSwatches} from './garment-palette.js';
import {classifyPhoto} from './garment.js';
import {imageUpload} from './fitting.js';

export function useLocalWeather(text,history,events){
 // Free-form trips and follow-ups never inherit a forecast for the user's PC.
 return /^(?:지금|오늘|현재|여기|내 위치)(?:의|에서|의 현재)?\s*(?:날씨|기온)(?:에|로|에 맞춰|에 맞게)?[ .!?]*(?:코디|추천|입을 옷|옷|해\s*줘|해줘|알려줘|\s)*$/.test(text)||
  (!history.length&&(events.includes(text)||/^(?:오늘|내일|오전|오후|아침|저녁|점심|[0-9]{1,2}시|\s)*(?:면접|발표|출근|퇴근|회의|데이트|결혼식|상견례)(?:\s*(?:일정|코디|추천|예정|있어|해줘|가요|야|에요|이야|이 있어요|해 줘|[.!?]))*$/.test(text)));
}
export function threadMarkup(chat){
 if(!chat?.turns?.length)return '';
 return '<div class="schedule-log" role="log" aria-label="일정 코디 대화">'+chat.turns.map(t=>'<div class="schedule-turn"><p class="schedule-question">'+esc(t.user)+'</p><p>'+esc(t.reply)+'</p></div>').join('')+'</div>';
}
const pendingProducts=new Set();
export const pendingSearches=new WeakSet();
function mallSearch(query){
 return 'https://www.musinsa.com/search/goods?'+new URLSearchParams({keyword:query,gf:'A'});
}
export function shoppingPanel(chat,candidates){
 if(!chat?.needs?.length)return '';
 return '<aside class="shopping-panel" aria-label="부족한 옷 추천"><h2>이 일정에 부족한 옷</h2>'+chat.needs.map((need,i)=>{
  const rows=(need.products||[]).map((p,j)=>{
   if(!isMusinsaProduct(p))return '';
   const saved=candidates.some(c=>c.shop===p.shop),busy=pendingProducts.has(p.shop);
   return '<li><a class="shop-product" href="'+esc(p.shop)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(p.name+' · 무신사 상품 보기 (새 창)')+'"><img src="'+esc(thumbnail(p.photo))+'" referrerpolicy="no-referrer" data-shop-photo="'+esc(p.photo)+'" alt=""><span><small>'+esc(p.brand||'무신사')+'</small><strong>'+esc(p.name)+'</strong></span></a><button type="button" class="btn" data-action="shop-add" data-need="'+i+'" data-position="'+j+'" '+(saved||busy?'disabled':'')+'>'+(saved?'추가됨':busy?'분석 중':'구매 후보에 추가')+'</button></li>';
  }).join('');
  const loading=pendingSearches.has(need)||!need.provider;
  const status=loading?'무신사 상품을 찾는 중…':need.status==='error'?'무신사 검색에 연결하지 못했어요.':'조건에 맞는 무신사 상품을 찾지 못했어요.';
  const fallback='<div class="shop-status">'+status+(loading?'':' <button class="btn" data-action="shop-retry" data-need="'+i+'">다시 검색</button>')+'</div>';
  const stockHint=need.source==='catalog'?'최근 확인한 상품이에요. 현재 재고는 무신사에서 확인해 주세요.':need.products?.some(p=>p.related)?'소재와 세부 사양은 상품 페이지에서 확인해 주세요.':'';
  return '<section><div class="shop-heading"><strong>'+esc(need.query)+'</strong><a href="'+esc(mallSearch(need.query))+'" target="_blank" rel="noopener noreferrer">무신사에서 더 보기 ↗</a></div><p>'+esc(need.reason)+'</p>'+(rows?'<ul>'+rows+'</ul>'+(stockHint?'<small>'+stockHint+'</small>':''):fallback)+'</section>';
 }).join('')+'</aside>';
}
export function retryProductImage(event){
 const image=event.target,src=image?.dataset?.shopPhoto;
 if(!photoProductId(src))return;
 delete image.dataset.shopPhoto;
 image.src='/api/shop-photo?src='+encodeURIComponent(src);
}
export async function searchNeed(need,gender){
 const url=new URL('/api/shop-search',location.origin);
 url.search=new URLSearchParams({q:need.query,term:need.term||need.query,cat:need.cat,gender});
 const res=await fetch(url,{signal:AbortSignal.timeout(18000)});
 if(!res.ok)throw Error('무신사 검색을 다시 시도해 주세요.');
 const {products,source}=await res.json();
 if(source==='unavailable'&&!products.length)throw Error('무신사 검색을 다시 시도해 주세요.');
 return {products:products.filter(isMusinsaProduct).slice(0,3),source};
}
export async function candidateFromProduct(product){
 if(!isMusinsaProduct(product))throw Error('무신사 상품 주소를 확인해 주세요.');
 let resp=await fetch('/api/shop-photo?src='+encodeURIComponent(product.photo)).catch(()=>null);
 if(!resp?.ok)resp=await fetch(product.photo,{credentials:'omit',referrerPolicy:'no-referrer'});
 if(!resp.ok)throw Error('상품 사진을 가져오지 못했어요. 다시 시도해 주세요.');
 const img=await imageUpload(await resp.blob()),name=product.name.slice(0,80);
 const traits=await classifyPhoto({name,img},{detectPhoto:true});
 const photo={id:crypto.randomUUID(),role:'정면',src:img};
 return {id:'u'+crypto.randomUUID(),name,img,brand:product.brand||product.store,shop:product.shop,photos:[photo],coverId:photo.id,
  ...traits,swatch:colorSwatches[traits.color],gender:'공용',pattern:'무지',gptTraits:true,slotReviewed:true,revision:crypto.randomUUID()};
}
export async function addProduct(product,candidates,refresh,commit){
 if(!isMusinsaProduct(product)||candidates().some(c=>c.shop===product.shop)||pendingProducts.has(product.shop))return;
 pendingProducts.add(product.shop);refresh();
 try{const item=await candidateFromProduct(product);if(!candidates().some(c=>c.shop===product.shop))await commit(item);}
 finally{pendingProducts.delete(product.shop);refresh();}
}
