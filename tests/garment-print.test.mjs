import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {printReferences} from '../room/garment-print.js';

const image='data:image/jpeg;base64,YQ==';
const owner={MOODROBE_OWNER_EMAIL:'owner@example.test',OPENAI_API_KEY:'test-only'};
function review(payload,email='owner@example.test'){
 const request=new Request('https://studio.test/api/fit-print',{method:'POST',headers:{
  origin:'https://studio.test','oai-authenticated-user-id':'user','oai-authenticated-user-email':email
 },body:JSON.stringify(payload)});
 return worker.fetch(request,owner);
}
test('only uploaded upper garments supply a print reference and a separate product detail',()=>{
 const garment={id:'hoodie',cat:'상의',img:image};
 const items=[{...garment,id:'stock',img:'/room/closet/g12.webp'},garment,{...garment,cat:'하의'},
  {...garment,id:'coat',cat:'아우터',photos:[{role:'정면',src:image},{role:'디테일',src:'/room/detail.webp'}]}];
 assert.deepEqual(printReferences(items,{userItems:[garment]}),[{slot:'상의',src:image,detail:undefined},{slot:'아우터',src:image,detail:'/room/detail.webp'}]);
});
test('hosted photo review uses manual inspection and makes no paid API call',async t=>{
 const call=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected paid call')});
 const payload={worn:image,garments:[{slot:'상의',front:image,detail:image}]};
 assert.equal((await review(payload)).status,409);
 assert.equal((await review(payload,'member@example.test')).status,403);
 assert.equal(call.mock.callCount(),0);
});

