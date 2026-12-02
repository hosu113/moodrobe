import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultProfile} from '../room/common.js';
import {createCombinationFitting} from '../room/combination-fitting.js';
import {fitRefs,photoKey} from '../room/fitting.js';
import {portraitSource} from '../room/portrait.js';
import worker from '../worker/index.js';

const profile={...defaultProfile,modelId:'registered'};
const model={id:'registered',img:'/room/models/male-default.webp'};
const shirt={id:'new-shirt',name:'데님 셔츠',cat:'상의',img:'/room/closet/g07.webp'};
const trousers={id:'trousers',name:'바지',cat:'하의',img:'/room/closet/g16.webp'};
const state=()=>({profile,models:[model],photos:{}});

test('an upload uses the registered model photo and prioritizes the selected garment',async()=>{
 const detail={role:'디테일',src:'/room/closet/g07-detail.webp'};
 const front={role:'정면',src:shirt.img};
 const refs=await fitRefs([trousers,{...shirt,photos:[detail,front]}],state(),shirt.id);
 assert.deepEqual(refs.map(r=>r.src),[model.img,shirt.img,trousers.img,detail.src]);
 assert.deepEqual(refs.slice(1).map(r=>r.focus),[true,false,true]);
});

test('a model reference permits generation and an archived outfit reopens all three photos',async()=>{
 const session=state(),items=[shirt,trousers],key=photoKey(items,profile);
 const fitting=createCombinationFitting({state:session,addedGarment:i=>i.id===shirt.id});
 assert.equal(fitting.actionFor(items,profile.gender).generate,true);
 const photos={};
 for(const angle of ['front','side','back']){
  photos[angle]='data:image/webp;base64,'+btoa(angle);
  await assert.rejects(
   portraitSource(photos[angle],profile,angle,{...session,models:[]},[],false,true,{fittedView:true}),
   /전신 사진을 등록/
  );
 }
 session.photos[key]=photos;
 assert.equal(fitting.actionFor(items,profile.gender).label,'착장 사진 보기');
 assert.equal(fitting.actionFor([{...shirt,revision:'edited'},trousers],profile.gender).generate,true);
});

test('three model reference photos do not display an ungenerated outfit in the fitting dialog',()=>{
 const session=state();
 session.models=[{...model,views:{front:model.img,side:model.img,back:model.img}}];
 let body;
 const fitting=createCombinationFitting({state:session,addedGarment:i=>i.id===shirt.id,dialog:(_id,_title,content)=>{body=content;}});
 const items=[shirt,trousers];
 fitting.open(items,profile.gender,false);
 assert.match(body,/data-action="combo-fit-ai"/);
 assert.doesNotMatch(body,/combo-fit-photo|data-action="combo-fit-angle"/);
 session.photos[photoKey(items,profile)]={side:'data:image/webp;base64,c2lkZQ==',aiFit:true};
 fitting.open(items,profile.gender,false);
 assert.match(body,/combo-fit-photo/);
 assert.doesNotMatch(body,/data-action="combo-fit-angle"/);
 assert.match(body,/data-action="combo-fit-ai"/);
});

test('only a registered garment with missing outfit photos offers paid generation',()=>{
 const session=state(),pieces=[shirt,trousers],key=photoKey(pieces,profile);
 let html;
 const dialog=(_id,_title,body)=>{html=body;};
 const stock=createCombinationFitting({state:session,addedGarment:()=>false,dialog});
 stock.open(pieces,profile.gender,true);
 assert.doesNotMatch(html,/combo-fit-ai|크레딧 사용/);
 const uploaded=createCombinationFitting({state:session,addedGarment:i=>i.id===shirt.id,dialog});
 const photo='/room/models/male-default.webp';
 session.photos[key]={front:photo,back:photo};
 uploaded.open(pieces,profile.gender,false);
 assert.match(html,/combo-fit-ai/);
 session.photos[key].side=photo;
 uploaded.open(pieces,profile.gender,true);
 assert.doesNotMatch(html,/combo-fit-ai|크레딧 사용/);
});

test('the authenticated fitting route forwards the model, pose and garment bytes in order',async t=>{
 const pieces=['model','pose','denim','cap'];
 const form=new FormData();
 form.set('views','triptych');
 form.set('identity','personal');
 form.set('references',JSON.stringify([{kind:'model'},{kind:'pose'},{kind:'item',cat:shirt.cat,name:shirt.name,role:'정면',focus:true},{kind:'item',cat:'모자',name:'흰 볼캡',role:'정면'}]));
 for(const data of pieces)form.append('photo',new Blob([data],{type:'image/jpeg'}),'ref.jpg');
 const upstream=t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/images/edits');
  assert.equal(options.headers.Authorization,'Bearer test-only');
  assert.deepEqual(await Promise.all(options.body.getAll('image[]').map(f=>f.text())),pieces);
  assert.equal(options.body.get('n'),'1');
  assert.ok(options.body.get('prompt').includes(shirt.name));
  assert.match(options.body.get('prompt'),/Preserve any face mask or glasses/);
  assert.match(options.body.get('prompt'),/visible neck length and width/);
  assert.match(options.body.get('prompt'),/Seat the supplied hat/);
  return Response.json({data:[{b64_json:'dGVzdA=='}]});
 });
 const req=new Request('https://studio.test/api/try-on',{method:'POST',headers:{origin:'https://studio.test','oai-authenticated-user-id':'test-user'},body:form});
 const res=await worker.fetch(req,{OPENAI_API_KEY:'test-only'});
 assert.equal(res.status,200);
 assert.deepEqual(await res.json(),{photo:'data:image/webp;base64,dGVzdA=='});
 assert.equal(upstream.mock.callCount(),1);
});
