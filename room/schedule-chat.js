import {isMusinsaProduct,photoProductId,thumbnail} from './musinsa.js';
import {escapeHTML as esc,icon,categories} from './common.js';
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
function productCard(p,cat,needIndex,index,candidates,picks){
 if(!isMusinsaProduct(p))return '';
 const saved=candidates.find(c=>c.shop===p.shop),busy=pendingProducts.has(p.shop);
 const current=picks.find(pick=>pick.cat===(saved?.cat||cat)),selected=current?.product.shop===p.shop;
 const pickLabel=selected?'담음':current?(saved?.cat||cat)+' 교체':'피팅에 담기';
 const data=' data-need="'+needIndex+'" data-position="'+index+'"';
 return '<li class="shop-card'+(selected?' is-picked':'')+'"><a class="shop-product" href="'+esc(p.shop)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(p.name+' · 무신사 상품 보기 (새 창)')+'">'+
  '<img src="'+esc(thumbnail(p.photo))+'" referrerpolicy="no-referrer" data-shop-photo="'+esc(p.photo)+'" alt="">'+
  '<span class="shop-caption"><small>'+esc(p.brand||'무신사')+'</small><strong>'+esc(p.name)+'</strong></span></a>'+
  '<div class="shop-actions"><button type="button" class="btn shop-pick" data-action="shop-pick"'+data+' aria-pressed="'+selected+'" aria-label="'+esc(p.name+' '+(selected?'피팅 목록에서 빼기':pickLabel))+'">'+(selected?icon('check',15)+' ':'')+pickLabel+'</button>'+
  '<button type="button" class="btn shop-save" data-action="shop-add"'+data+' aria-label="'+esc(p.name+' 구매 후보에 추가')+'" '+(saved||busy?'disabled':'')+'>'+icon(saved?'check':'plus',14)+(saved?'추가됨':busy?'저장 중':'구매 후보')+'</button></div></li>';
}
export function shoppingPanel(chat,candidates){
 if(!chat?.needs?.length)return '';
 const context=chat.context||chat.turns?.at(-1)?.user||'';
 const picks=shoppingPicks(chat,candidates);
 const sections=chat.needs.map((need,i)=>{
  const rows=(need.products||[]).map((p,j)=>productCard(p,need.cat,i,j,candidates,picks)).join('');
  const loading=pendingSearches.has(need)||!need.provider;
  const status=loading?'무신사 상품을 찾는 중…':need.status==='error'?'무신사 검색에 연결하지 못했어요.':'조건에 맞는 무신사 상품을 찾지 못했어요.';
  const fallback='<div class="shop-status" role="status">'+status+(loading?'':' <button class="btn" data-action="shop-retry" data-need="'+i+'">다시 검색</button>')+'</div>';
  const hint=need.source==='catalog'?'최근 확인한 상품 · 재고는 상품 페이지에서 확인해 주세요.':need.products?.some(p=>p.related)?'소재와 세부 사양은 상품 페이지에서 확인해 주세요.':'';
  return '<section class="shop-need"><div class="shop-heading"><div><h3>'+esc(need.query)+'</h3><p>'+esc(need.reason)+'</p></div>'+
   '<a href="'+esc(mallSearch(need.query))+'" target="_blank" rel="noopener noreferrer">무신사 더 보기</a></div>'+
   (rows?'<ul>'+rows+'</ul>'+(hint?'<p class="shop-hint">'+hint+'</p>':''):fallback)+'</section>';
 }).join('');
 return '<section class="shopping-panel" aria-labelledby="shop-title"><header class="shop-intro"><h2 id="shop-title">이 일정에 부족한 옷</h2>'+
  (context?'<p>'+icon('calendar',16)+esc(context)+'</p>':'')+'</header>'+sections+'</section>'+selectionTray(picks);
}
function selectionTray(picks){
 if(!picks.length)return '';
 const chips=picks.map(({cat,product})=>'<button type="button" class="shop-chip" data-action="shop-remove" data-value="'+photoProductId(product.photo)+'" aria-label="'+esc(product.name+' 목록에서 빼기')+'"><small>'+esc(cat)+'</small><span>'+esc(product.name)+'</span><span aria-hidden="true">×</span></button>');
 return '<section class="shop-tray" aria-label="피팅 목록"><div class="shop-tray-head"><strong>피팅 목록 <span>'+picks.length+'</span></strong>'+
  '<button type="button" class="btn primary" data-action="shop-fit">선택한 상품 입어보기</button></div><div class="shop-chips">'+chips.join('')+'</div></section>';
}
export function retryProductImage(event){
 const image=event.target,src=image?.dataset?.shopPhoto;
 if(!photoProductId(src))return;
 delete image.dataset.shopPhoto;
 image.src='/api/shop-photo?src='+encodeURIComponent(src);
}
export const shoppingSearchVersion=2;
export function needsShoppingSearch(need){
 return need.provider!=='musinsa'||need.status==='loading'||
  (need.searchVersion!==shoppingSearchVersion&&(need.status==='error'||!need.products?.length));
}
export async function searchNeed(need,gender){
 const term=need.term||need.query;
 const url=new URL('/api/shop-search',location.origin);
 url.search=new URLSearchParams({q:need.query,term,cat:need.cat,gender});
 const response=await fetch(url,{signal:AbortSignal.timeout(14000)}).catch(()=>null);
 if(response&&response.status>=400&&response.status<500&&![408,429].includes(response.status))
  throw Error('상품 검색 요청을 확인해 주세요.');
 if(response?.ok){
  const data=await response.json().catch(()=>null);
  if(Array.isArray(data?.products)){
   const products=data.products.filter(isMusinsaProduct).slice(0,3);
   if(products.length||data.source==='live'&&!data.products.length)return {products,source:data.source};
  }
 }
 const {catalogProducts}=await import('./musinsa-match.js');
 const products=catalogProducts(need.query,term,need.cat,gender);
 if(products.length)return {products,source:'catalog'};
 throw Error('무신사 검색을 다시 시도해 주세요.');
}
function catalogPiece(product,cat){
 return {id:'musinsa-'+photoProductId(product.photo),name:product.name.slice(0,80),cat,brand:product.brand||product.store,shop:product.shop,
  revision:cat+'-'+product.photo.split('/').at(-1),gender:'공용'};
}
export function shoppingPicks(chat,wardrobe){
 const byCategory=new Map();
 for(const pick of Array.isArray(chat?.picks)?chat.picks:[]){
  if(!isMusinsaProduct(pick?.product))continue;
  const item=wardrobe.find(i=>i.shop===pick.product.shop)||catalogPiece(pick.product,pick.cat);
  if(categories.includes(item.cat))byCategory.set(item.cat,{product:pick.product,cat:item.cat,item});
 }
 return [...byCategory.values()].sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat));
}
export function toggleShoppingPick(chat,product,cat,wardrobe){
 if(!chat||!isMusinsaProduct(product)||!categories.includes(cat))return;
 const picks=shoppingPicks(chat,wardrobe),slot=wardrobe.find(i=>i.shop===product.shop)?.cat||cat;
 const selected=picks.some(p=>p.product.shop===product.shop);
 chat.picks=picks.filter(p=>p.cat!==slot&&p.product.shop!==product.shop).map(({cat,product})=>({cat,product}));
 if(!selected)chat.picks.push({cat:slot,product});
}
export function shoppingTryOn(picks,worn){
 if(!picks.length)return null;
 const selected=picks.map(p=>p.item);
 const items=[...worn.filter(i=>!selected.some(p=>p.cat===i.cat||p.id===i.id)),...selected];
 return {items:items.sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat)),picks};
}
export async function loadProductPhoto(product){
 if(!isMusinsaProduct(product))throw Error('무신사 상품 주소를 확인해 주세요.');
 let resp=await fetch('/api/shop-photo?src='+encodeURIComponent(product.photo)).catch(()=>null);
 if(!resp?.ok)resp=await fetch(product.photo,{credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>null);
 if(!resp?.ok)throw Error('상품 사진을 가져오지 못했어요. 다시 시도해 주세요.');
 return imageUpload(await resp.blob());
}
export async function candidateFromProduct(product){
 const img=await loadProductPhoto(product),name=product.name.slice(0,80);
 const traits=await classifyPhoto({name,img},{detectPhoto:true});
 const photo={id:crypto.randomUUID(),role:'정면',src:img};
 return {...catalogPiece(product,traits.cat),img,photos:[photo],coverId:photo.id,
  ...traits,swatch:colorSwatches[traits.color],pattern:'무지',gptTraits:true,slotReviewed:true};
}
export async function addProduct(product,candidates,refresh,commit){
 if(!isMusinsaProduct(product)||candidates().some(c=>c.shop===product.shop)||pendingProducts.has(product.shop))return;
 pendingProducts.add(product.shop);refresh();
 try{const item=await candidateFromProduct(product);if(!candidates().some(c=>c.shop===product.shop))await commit(item);}
 finally{pendingProducts.delete(product.shop);refresh();}
}
