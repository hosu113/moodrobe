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

test('an archived outfit reopens all three photos after generation is retired',async()=>{
 const session=state(),items=[shirt,trousers],key=photoKey(items,profile);
 const fitting=createCombinationFitting({state:session,addedGarment:i=>i.id===shirt.id});
 assert.equal(fitting.actionFor(items,profile.gender).generate,undefined);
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
 assert.equal(fitting.actionFor([{...shirt,revision:'edited'},trousers],profile.gender).generate,undefined);
});

test('three model reference photos do not display an ungenerated outfit in the fitting dialog',()=>{
 const session=state();
 session.models=[{...model,views:{front:model.img,side:model.img,back:model.img}}];
 let body;
 const fitting=createCombinationFitting({state:session,addedGarment:i=>i.id===shirt.id,dialog:(_id,_title,content)=>{body=content;}});
 const items=[shirt,trousers];
 fitting.open(items,profile.gender,false);
 assert.doesNotMatch(body,/data-action="combo-fit-ai"/);
 assert.doesNotMatch(body,/combo-fit-photo|data-action="combo-fit-angle"/);
 session.photos[photoKey(items,profile)]={side:'data:image/webp;base64,c2lkZQ==',aiFit:true};
 fitting.open(items,profile.gender,false);
 assert.match(body,/combo-fit-photo/);
 assert.doesNotMatch(body,/data-action="combo-fit-angle"/);
 assert.doesNotMatch(body,/data-action="combo-fit-ai"/);
});

test('registered garments with missing views keep their saved photos',()=>{
 const session=state(),pieces=[shirt,trousers],key=photoKey(pieces,profile);
 let html;
 const dialog=(_id,_title,body)=>{html=body;};
 const stock=createCombinationFitting({state:session,addedGarment:()=>false,dialog});
 stock.open(pieces,profile.gender,true);
 assert.doesNotMatch(html,/combo-fit-ai/);
 const uploaded=createCombinationFitting({state:session,addedGarment:i=>i.id===shirt.id,dialog});
 const photo='/room/models/male-default.webp';
 session.photos[key]={front:photo,back:photo};
 uploaded.open(pieces,profile.gender,false);
 assert.doesNotMatch(html,/combo-fit-ai/);
 session.photos[key].side=photo;
 uploaded.open(pieces,profile.gender,true);
 assert.doesNotMatch(html,/combo-fit-ai/);
});

test('archived versions serve saved pages and close all three generation routes locally',async t=>{
 const net=t.mock.method(globalThis,'fetch',()=>{throw Error('Unexpected network request');});
 const visit=(path,init)=>worker.fetch(new Request('https://studio.test'+path,init),{});
 assert.equal((await visit('/')).status,200);
 assert.deepEqual(await (await visit('/api/status')).json(),{configured:false});
 for(const kind of ['try-on','advice','garment']){
  const path='/api/'+kind;
  assert.equal((await visit(path)).status,405);
  const headers={origin:'https://studio.test'};
  assert.equal((await visit(path,{method:'POST',headers})).status,401);
  const res=await visit(path,{method:'POST',headers:{...headers,'oai-authenticated-user-id':'test-user'}});
  assert.equal(res.status,410);
 }
 assert.equal(net.mock.callCount(),0);
});
