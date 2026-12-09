import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleRequest,validSchedule,validPhoto} from '../worker/stylist.js';
import {shopRequest,parseSearch} from '../worker/shopping.js';
import {isMusinsaProduct,photoProductId,isPlannerProduct} from '../room/musinsa.js';
import {catalogProducts} from '../room/musinsa-match.js';
import {plannerShoppingNeed,exampleItems} from '../room/style-examples.js';
const item={id:'coat',name:'검정 패딩',cat:'아우터'};
const answer={ids:['coat'],title:'눈 오는 날',reason:'패딩을 겹쳐 입어요.',tip:'눈길을 걸을 신발이 필요해요.',context:'눈 오는 후쿠오카',needs:[{cat:'신발',query:'방한 부츠',term:'부츠',reason:'발을 따뜻하게 보호해요.'}]};
test('trip requests omit local weather, retain conversation, and allow a genuine wardrobe gap',()=>{
 const args={comment:'운동화 대신 부츠로',history:[{user:'눈 오는 후쿠오카',reply:'따뜻한 옷으로 골랐어요.'}],weather:{temp:32},locked:['coat']};
 const {body,rules}=scheduleRequest(args,[item]);assert.equal(JSON.parse(body.input).localWeather,undefined);assert.equal(JSON.parse(body.input).history.length,1);
 assert.equal(validSchedule(answer,rules),true);assert.equal(validSchedule({...answer,ids:[]},rules),false);
 assert.equal(validSchedule({...answer,ids:['bogus']},rules),false);
 assert.equal(validSchedule({...answer,ids:[]},scheduleRequest(args,[]).rules),true);
 assert.ok(JSON.parse(scheduleRequest({...args,useLocal:true},[]).body.input).localWeather.includes('32'));
});
test('photo classifications must include an allowed category and color',()=>{
 assert.ok(validPhoto({cat:'아우터',color:'그레이'}));assert.equal(validPhoto({cat:'아우터',color:'인물'}),false);
});
test('wardrobe gaps resolve to actual merchant products that can be retained in a fitting',()=>{
 const context={gender:'남성',mood:'꾸안꾸',weather:{temp:3,feel:3},date:'2026-12-09',brief:'',thermal:''};
 for(const cat of ['상의','하의','신발','아우터']){
  const need=plannerShoppingNeed(cat,[exampleItems[0]],context);
  const products=catalogProducts(need.query,need.term,cat,context.gender);
  assert.ok(products.length,need.term);
  for(const p of products){
   assert.ok(isPlannerProduct({id:p.id,plannerProduct:p}));
   assert.equal(isPlannerProduct({id:'other',plannerProduct:p}),false);
  }
 }
 assert.ok(catalogProducts('롱스커트','롱스커트','하의','여성').length);
 assert.equal(catalogProducts('롱스커트','롱스커트','하의','남성').length,0);
});
const row={goodsNo:2402819,goodsName:'수피마 베이식 크루 넥 티셔츠 [화이트]',brandName:'무신사 스탠다드',
 goodsLinkUrl:'https://www.musinsa.com/products/2402819',thumbnail:'https://image.msscdn.net/images/goods_img/20220307/2402819/2402819_16865355674948_500.jpg',
 displayGenderText:'남성',displayCategoryDepth1Name:'상의',displayCategoryDepth2Name:'반소매 티셔츠'};
const page=items=>'<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{dehydratedState:{queries:[{state:{data:{pages:[{items}]}}}]}}}})+'</script>';
const request=(q,term,cat='상의',gender='남성')=>new Request('https://site.test/api/shop-search?'+new URLSearchParams({q,term,cat,gender}));
test('only public Musinsa listings whose photo matches the detail page become recommendation cards',()=>{
 const items=[row,{...row,isSoldOut:true},{...row,isAd:true},{...row,goodsLinkUrl:'https://example.org/2402819'},{...row,thumbnail:row.thumbnail.replace('/2402819/','/19/')}];
 const parsed=parseSearch(page(items));assert.equal(parsed.length,1);assert.equal(parsed[0].shop,row.goodsLinkUrl);assert.equal(parsed[0].photo,row.thumbnail);
 assert.throws(()=>parseSearch('<html>temporarily unavailable</html>'));assert.deepEqual(parseSearch(page([])),[]);
});
test('specific material and garment type are retained when searching for a basic term',async t=>{
 t.mock.method(globalThis,'fetch',async url=>new Response(page(new URL(url).searchParams.get('keyword')==='티셔츠'?[row]:[])));
 const out=await(await shopRequest(request('얇은 면 반팔 티셔츠','티셔츠'))).json();
 assert.equal(out.source,'mixed');assert.equal(out.products[0].shop,row.goodsLinkUrl);assert.equal(out.products[0].related,true);
 assert.ok(out.products.length>=5&&out.products.length<=10);
 const unavailable=await(await shopRequest(request('린넨 셔츠','셔츠','신발'))).json();
 assert.deepEqual(unavailable.products,[]);
});
test('an upstream block still returns previously verified cotton tees, with no fabricated matches for unrelated needs',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:403}));
 const out=await(await shopRequest(request('얇은 면 반팔 티셔츠','티셔츠'))).json();assert.equal(out.source,'catalog');
 assert.ok(out.products.length);assert.ok(out.products.every(p=>photoProductId(p.photo)&&isMusinsaProduct(p)));
 const snow=await(await shopRequest(request('방한 부츠','부츠','신발'))).json();assert.ok(snow.products.some(p=>/부츠|boots/i.test(p.name)));
 const nothing=await(await shopRequest(request('우주복','우주복'))).json();assert.equal(nothing.source,'unavailable');assert.deepEqual(nothing.products,[]);
});
test('a full deck caps unique live products at ten before looking for alternatives',async t=>{
 const rows=Array.from({length:14},(_,i)=>{
  const id=2402819+i;
  return {...row,goodsNo:id,goodsLinkUrl:row.goodsLinkUrl.replace('2402819',String(id)),thumbnail:row.thumbnail.replaceAll('2402819',String(id))};
 });
 t.mock.method(globalThis,'fetch',async()=>new Response(page([rows[0],...rows])));
 const out=await(await shopRequest(request('반팔 티셔츠','티셔츠'))).json();
 assert.equal(out.source,'live');assert.equal(out.products.length,10);assert.equal(new Set(out.products.map(p=>p.shop)).size,10);
});
test('photo fetch only accepts official image URLs and image content',async t=>{
 let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('not an image',{headers:{'content-type':'text/html'}});});
 const photo=src=>shopRequest(new Request('https://site.test/api/shop-photo?'+new URLSearchParams({src})));
 for(const invalid of ['https://example.org/foo.jpg',row.thumbnail+'?url=https://example.org','https://image.msscdn.net/static/other.jpg']){
  assert.equal((await photo(invalid)).status,400);
 }
 assert.equal(calls,0);assert.equal((await photo(row.thumbnail)).status,502);
});
test('strap sandals recover from blocked listings with valid audience, item photos and detail links',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
 for(const [q,term] of [['스트랩 샌들','샌들'],['스트랩 샌들','신발'],['스트랩 샌들','스트랩 샌들'],['스트랩샌달','스트랩샌달'],['strap sandals','신발']]){
  const out=await(await shopRequest(request(q,term,'신발'))).json();
  assert.equal(out.source,'catalog');assert.ok(out.products.length>=5&&out.products.length<=10);
  assert.equal(new Set(out.products.map(p=>p.shop)).size,out.products.length);
  assert.ok(['musinsa-3312608','musinsa-6433538','musinsa-6668669'].every(id=>out.products.some(p=>p.id===id)));
  assert.ok(out.products.every(isMusinsaProduct));
 }
 const women=await(await shopRequest(request('스트랩 샌들','샌들','신발','여성'))).json();
 assert.ok(women.products.length>=5&&women.products.length<=10);
 assert.ok(women.products.some(p=>p.id==='musinsa-5151982'));
 assert.ok(!women.products.some(p=>p.id==='musinsa-3312608'));
});
test('a failed specific search still tries the basic garment term for live results',async t=>{
 const keys=[];
 t.mock.method(globalThis,'fetch',async url=>{
  keys.push(new URL(url).searchParams.get('keyword'));
  return keys.length===1?new Response(null,{status:503}):new Response(page([row]));
 });
 const out=await(await shopRequest(request('얇은 면 반팔 티셔츠','티셔츠'))).json();
 assert.deepEqual(keys,['얇은 면 반팔 티셔츠','티셔츠']);assert.equal(out.source,'mixed');assert.equal(out.products[0].shop,row.goodsLinkUrl);
});
