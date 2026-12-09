import test from 'node:test';
import assert from 'node:assert/strict';
import {shoppingPanel,shoppingTryOn,searchNeed,needsShoppingSearch,shoppingSearchVersion} from '../room/schedule-chat.js';
import {photoKey} from '../room/fitting.js';
import {defaultProfile} from '../room/common.js';

const product={name:'면 반팔 티셔츠',brand:'무신사 스탠다드',shop:'https://www.musinsa.com/products/2402819',photo:'https://image.msscdn.net/images/goods_img/20220307/2402819/2402819_16865355674948_500.jpg'};
const worn=[{id:'top',cat:'상의'},{id:'pants',cat:'하의'}];
test('try on one recommendation replaces the matching slot and keeps the original outfit and candidate shelf intact',()=>{
 const shelf=[],pick=shoppingTryOn(product,'상의',worn,shelf);
 assert.deepEqual(pick.items.map(i=>i.id),[pick.focusId,'pants']);
 assert.deepEqual(worn.map(i=>i.id),['top','pants']);assert.deepEqual(shelf,[]);
 const again=shoppingTryOn(product,'상의',worn,[]);
 assert.equal(photoKey(pick.items,defaultProfile),photoKey(again.items,defaultProfile));
 assert.notEqual(photoKey(pick.items,defaultProfile),photoKey(pick.items,{...defaultProfile,modelId:'another'}));
 const owned={...pick.items[0],id:'legacy-candidate',revision:'edited',cat:'아우터'};
 const existing=shoppingTryOn(product,'상의',worn,[owned]);
 assert.equal(existing.items[0],owned);assert.equal(existing.focusId,owned.id);
 assert.equal(shoppingTryOn({...product,shop:'https://example.com/'},'상의',worn,[]),null);
});
test('the recommendation panel handles loading, retry, ready and a schedule without gaps',()=>{
 const need={query:'면 반팔',cat:'상의',reason:'더운 날에 어울려요.'};
 assert.equal(shoppingPanel({needs:[]},[]),'');
 assert.match(shoppingPanel({needs:[need]},[]),/찾는 중/);
 assert.match(shoppingPanel({needs:[{...need,provider:'musinsa',status:'error'}]},[]),/shop-retry/);
 const markup=shoppingPanel({needs:[{...need,provider:'musinsa',products:[product]}]},[{shop:product.shop}]);
 assert.match(markup,/shop-try/);assert.match(markup,/shop-add[^>]+disabled/);assert.match(markup,/https:\/\/www.musinsa.com\/products\/2402819/);
});
test('previously failed searches are retried on open, without continuously retrying the new result',()=>{
 for(const need of [{status:'error'},{status:'ready',products:[]}]){
  assert.ok(needsShoppingSearch({...need,provider:'musinsa'}));
  assert.equal(needsShoppingSearch({...need,provider:'musinsa',searchVersion:shoppingSearchVersion}),false);
 }
 assert.equal(needsShoppingSearch({provider:'musinsa',status:'ready',products:[{}]}),false);
});
test('a failed search service can use verified product cards, but an authorization refusal stays a refusal',async t=>{
 const previous=globalThis.location;
 globalThis.location={origin:'https://site.test'};
 t.after(()=>{if(previous)globalThis.location=previous;else delete globalThis.location;});
 let status=502;
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status}));
 const need={query:'스트랩 샌들',cat:'신발',term:'신발'};
 const out=await searchNeed(need,'남성');
 assert.equal(out.source,'catalog');assert.equal(out.products.length,3);
 status=403;await assert.rejects(searchNeed(need,'남성'));
});
