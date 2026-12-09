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
const shopHosts=['www.wvproject.co.kr','hotping.co.kr','mardimercredi.com','rockfish-weatherwear.co.kr'];
function isProduct(p){
 try{const url=new URL(p.shop);return shopHosts.includes(url.host)&&url.protocol==='https:'&&!url.username&&!url.password&&url.pathname==='/product/detail.html'&&/^\d+$/.test(url.searchParams.get('product_no'))&&typeof p.photo==='string'&&typeof p.name==='string';}
 catch{return false;}
}
export function shoppingPanel(chat,candidates){
 if(!chat?.needs?.length)return '';
 return '<aside class="shopping-panel" aria-label="부족한 옷 추천"><h2>이 일정에 부족한 옷</h2>'+chat.needs.map((need,i)=>{
  const rows=(need.products||[]).map((p,j)=>{
   if(!isProduct(p))return '';
   const saved=candidates.some(c=>c.shop===p.shop),busy=pendingProducts.has(p.shop);
   return '<li><img loading="lazy" src="/api/shop-photo?src='+encodeURIComponent(p.photo)+'" alt=""><div><small>'+esc(p.store)+'</small><a href="'+esc(p.shop)+'" target="_blank" rel="noopener noreferrer">'+esc(p.name)+'</a></div><button type="button" class="btn" data-action="shop-add" data-need="'+i+'" data-position="'+j+'" '+(saved||busy?'disabled':'')+'>'+(saved?'추가됨':busy?'분석 중':'추가')+'</button></li>';
  }).join('');
  const loading=pendingSearches.has(need);
  const fallback=loading?'상품을 찾는 중…':need.status==='error'?'쇼핑몰에 연결하지 못했어요.':'일치하는 상품을 찾지 못했어요.';
  return '<section><strong>'+esc(need.query)+'</strong><p>'+esc(need.reason)+'</p>'+(rows?'<ul>'+rows+'</ul>'+(need.products.some(p=>p.related)?'<small>소재와 기능은 상품 상세에서 확인해 주세요.</small>':''):'<div class="shop-status">'+fallback+(loading?'':' <button class="btn" data-action="shop-retry" data-need="'+i+'">다시 검색</button>')+'</div>')+'</section>';
 }).join('')+'</aside>';
}
export async function searchNeed(need,gender){
 const url=new URL('/api/shop-search',location.origin);
 url.search=new URLSearchParams({q:need.query,term:need.term||need.query,cat:need.cat,gender});
 const res=await fetch(url,{signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error('쇼핑몰 연결을 확인해 주세요.');
 const {products}=await res.json();
 return products.filter(p=>typeof p.name==='string'&&/^https:\/\//.test(p.shop)&&/^https:\/\//.test(p.photo)).slice(0,3);
}
export async function candidateFromProduct(product){
 const resp=await fetch('/api/shop-photo?src='+encodeURIComponent(product.photo));
 if(!resp.ok)throw Error('쇼핑몰 상품 사진을 가져오지 못했어요. 다시 시도해 주세요.');
 const img=await imageUpload(await resp.blob()),name=product.name.slice(0,80);
 const traits=await classifyPhoto({name,img},{detectPhoto:true});
 const photo={id:crypto.randomUUID(),role:'정면',src:img};
 return {id:'u'+crypto.randomUUID(),name,img,brand:product.store,shop:product.shop,photos:[photo],coverId:photo.id,
  ...traits,swatch:colorSwatches[traits.color],gender:'공용',pattern:'무지',gptTraits:true,slotReviewed:true,revision:crypto.randomUUID()};
}
export async function addProduct(product,candidates,refresh,commit){
 if(!isProduct(product)||candidates().some(c=>c.shop===product.shop)||pendingProducts.has(product.shop))return;
 pendingProducts.add(product.shop);refresh();
 try{const item=await candidateFromProduct(product);if(!candidates().some(c=>c.shop===product.shop))await commit(item);}
 finally{pendingProducts.delete(product.shop);refresh();}
}
