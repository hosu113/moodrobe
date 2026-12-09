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
test('print review compares the garment and worn crop and passes bounded repair instructions through',async t=>{
 const fix={index:0,ink:'light',source:[.1,.2,.9,.6],target:[.22,.2,.78,.7],visible:[[.44,.2],[.56,.2],[.57,.7],[.43,.7]]};
 let matches=false;
 const call=t.mock.method(globalThis,'fetch',async(url,req)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');
  const body=JSON.parse(req.body);
  assert.equal(body.store,false);
  assert.deepEqual(body.input[0].content.filter(i=>i.type==='input_image').map(i=>i.image_url),[image,image,image]);
  assert.match(body.instructions,/open jacket/i);assert.match(body.instructions,/whole front product photo/i);
  return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({matches,repair:fix})}]}]});
 });
 const payload={worn:image,garments:[{slot:'상의',front:image,detail:image}]};
 assert.deepEqual(await (await review(payload)).json(),{matches:false,repair:fix});
 matches=true;
 assert.deepEqual(await (await review(payload)).json(),{matches:true,repair:null});
 assert.equal((await review(payload,'member@example.test')).status,403);
 assert.equal((await review({...payload,worn:'broken'})).status,400);
 assert.equal(call.mock.callCount(),2);
});

