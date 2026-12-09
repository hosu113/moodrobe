import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleRequest,validSchedule,validPhoto} from '../worker/stylist.js';
import {shopRequest,parseCards} from '../worker/shopping.js';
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
const html='<li id="anchorBoxId_15"><a href="/product/윈터-부츠/15/category/1/display/1/"><img src="//rockfish-weatherwear.co.kr/web/product/medium/winter.jpg"></a><strong class="name"><a href="/product/윈터-부츠/15/category/1/display/1/"><span>상품명 : WINTER BOOTS - BLACK</span></a></strong></li>';
test('shop cards use real product pages and approved product images; sold-out listings are skipped',()=>{
 const [p]=parseCards(html,'rockfish');assert.equal(p.name,'WINTER BOOTS - BLACK');assert.equal(p.shop,'https://rockfish-weatherwear.co.kr/product/detail.html?product_no=15');
 assert.deepEqual(parseCards(html.replace('</li>','<img alt="품절"></li>'),'rockfish'),[]);
 assert.deepEqual(parseCards(html.replace('src="//rockfish-weatherwear.co.kr','src="//example.org'),'rockfish'),[]);
});
test('failed exact style searches can show clearly identified related product pages without inventing specifications',async t=>{
 const f=t.mock.method(globalThis,'fetch',async url=>new Response(String(url).includes('rockfish')&&new URL(url).searchParams.get('keyword')==='부츠'?html:''));
 const result=await shopRequest(new Request('https://site.test/api/shop-search?'+new URLSearchParams({q:'논슬립 방수 방한 부츠',term:'부츠',cat:'신발'})));
 const {products}=await result.json();assert.equal(products.length,1);assert.equal(products[0].related,true);
 assert.equal((await shopRequest(new Request('https://site.test/api/shop-photo?src=http://localhost/test.jpg'))).status,400);
 assert.ok(f.mock.callCount()>0);
});
test('unrelated catalog products do not fill a specific material request',async t=>{
 const shirt=html.replaceAll('부츠','티셔츠').replace('WINTER BOOTS - BLACK','코튼 반팔 티셔츠');
 t.mock.method(globalThis,'fetch',async url=>new Response(new URL(url).searchParams.get('keyword')==='셔츠'?shirt:''));
 const r=await shopRequest(new Request('https://site.test/api/shop-search?'+new URLSearchParams({q:'린넨 셔츠',term:'셔츠',cat:'상의'})));
 assert.deepEqual((await r.json()).products,[]);
});
