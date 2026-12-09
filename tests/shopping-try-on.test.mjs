import test from 'node:test';
import assert from 'node:assert/strict';
import {shoppingPanel,shoppingTryOn,shoppingPicks,toggleShoppingPick,searchNeed,needsShoppingSearch,shoppingSearchVersion} from '../room/schedule-chat.js';
import {photoKey,fitRefs,fittingInputs} from '../room/fitting.js';
import {defaultProfile} from '../room/common.js';

const product={name:'면 반팔 티셔츠',brand:'무신사 스탠다드',shop:'https://www.musinsa.com/products/2402819',photo:'https://image.msscdn.net/images/goods_img/20220307/2402819/2402819_16865355674948_500.jpg'};
const worn=[{id:'top',cat:'상의'},{id:'pants',cat:'하의'}];
const shoe={name:'스트랩 샌들',brand:'레더리',shop:'https://www.musinsa.com/products/3312608',photo:'https://image.msscdn.net/images/goods_img/20230519/3312608/3312608_17152302797257_500.jpg'};
const other={...product,name:'크림 티셔츠',shop:product.shop.replace('2402819','2402820'),photo:product.photo.replaceAll('2402819','2402820')};
test('schedule picks survive a reload, replace only their slot, toggle off, and form one stable outfit',()=>{
 const chat={},shelf=[];
 toggleShoppingPick(chat,product,'상의',shelf);toggleShoppingPick(chat,shoe,'신발',shelf);
 const restored=JSON.parse(JSON.stringify(chat)),both=shoppingTryOn(shoppingPicks(restored,shelf),worn);
 assert.deepEqual(both.items.map(i=>i.id),['musinsa-2402819','pants','musinsa-3312608']);
 assert.deepEqual(worn.map(i=>i.id),['top','pants']);assert.deepEqual(shelf,[]);
 const key=photoKey(both.items,defaultProfile);assert.notEqual(key,photoKey(both.items,{...defaultProfile,modelId:'another'}));
 toggleShoppingPick(restored,other,'상의',shelf);
 assert.deepEqual(shoppingPicks(restored,shelf).map(p=>p.product.name),[other.name,shoe.name]);
 toggleShoppingPick(restored,other,'상의',shelf);toggleShoppingPick(restored,product,'상의',shelf);
 assert.equal(key,photoKey(shoppingTryOn(shoppingPicks(restored,shelf),worn).items,defaultProfile));
 const owned={...both.items[0],id:'legacy-candidate',revision:'edited',cat:'아우터'};
 assert.equal(shoppingTryOn(shoppingPicks(restored,[owned]),worn).items[0],owned);
 toggleShoppingPick(restored,product,'상의',[owned]);toggleShoppingPick(restored,shoe,'신발',shelf);
 toggleShoppingPick(restored,{...product,shop:'https://example.com/'},'상의',shelf);
 assert.equal(shoppingTryOn(shoppingPicks(restored,shelf),worn),null);
});
test('both selected references are prioritized together and the wardrobe trousers remain in the request',()=>{
 const state={profile:defaultProfile,models:[]};
 const items=[{id:'top',cat:'상의',name:'티셔츠',img:'/room/closet/g01.webp'},{id:'bottom',cat:'하의',name:'기본 바지',img:'/room/closet/g02.webp'},{id:'shoes',cat:'신발',name:'샌들',img:'/room/closet/g03.webp'}];
 const refs=fittingInputs(fitRefs(items,state,['top','shoes'])).filter(r=>r.kind==='item');
 assert.deepEqual(refs.map(r=>[r.cat,r.focus]),[['상의',true],['신발',true],['하의',false]]);
});
test('the recommendation panel handles loading, retry, ready and a schedule without gaps',()=>{
 const need={query:'면 반팔',cat:'상의',reason:'더운 날에 어울려요.'};
 assert.equal(shoppingPanel({needs:[]},[]),'');
 assert.match(shoppingPanel({needs:[need]},[]),/찾는 중/);
 assert.match(shoppingPanel({needs:[{...need,provider:'musinsa',status:'error'}]},[]),/shop-retry/);
 const markup=shoppingPanel({needs:[{...need,provider:'musinsa',products:[product]}]},[{shop:product.shop}]);
 assert.match(markup,/<strong><a class="shop-product-name"[^>]+target="_blank"[^>]*>면 반팔 티셔츠<\/a><\/strong>/);
 assert.doesNotMatch(markup,/<a\b[^>]*>\s*<img/);
 assert.match(markup,/shop-pick/);assert.doesNotMatch(markup,/data-action="shop-fit"/);
 const pickedMarkup=shoppingPanel({needs:[{...need,products:[product]}],picks:[{cat:'상의',product}]},[]);
 assert.match(pickedMarkup,/aria-pressed="true"/);assert.match(pickedMarkup,/data-action="shop-fit"/);assert.match(pickedMarkup,/data-action="shop-remove"/);assert.match(markup,/shop-add[^>]+disabled/);assert.match(markup,/https:\/\/www.musinsa.com\/products\/2402819/);
});
test('previously failed searches are retried on open, without continuously retrying the new result',()=>{
 for(const need of [{status:'error'},{status:'ready',products:[]}]){
  assert.ok(needsShoppingSearch({...need,provider:'musinsa'}));
  assert.equal(needsShoppingSearch({...need,provider:'musinsa',searchVersion:shoppingSearchVersion}),false);
 }
 assert.ok(needsShoppingSearch({provider:'musinsa',status:'ready',products:[product]}));
 assert.equal(needsShoppingSearch({provider:'musinsa',searchVersion:shoppingSearchVersion,status:'ready',products:[product]}),false);
});
test('a failed search service can use verified product cards, but an authorization refusal stays a refusal',async t=>{
 const previous=globalThis.location;
 globalThis.location={origin:'https://site.test'};
 t.after(()=>{if(previous)globalThis.location=previous;else delete globalThis.location;});
 let status=502;
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status}));
 const need={query:'스트랩 샌들',cat:'신발',term:'신발'};
 const out=await searchNeed(need,'남성');
 assert.equal(out.source,'catalog');assert.ok(out.products.length>=5&&out.products.length<=10);
 status=403;await assert.rejects(searchNeed(need,'남성'));
});
