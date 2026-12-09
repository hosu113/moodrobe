import {memoryBucket} from './project-photo-bucket.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {defaultProfile} from '../room/common.js';
import {createCombinationFitting} from '../room/combination-fitting.js';
import {fittingInputs,fitRefs,fittedStudio,photoKey,requestFitSheet} from '../room/fitting.js';
import {earlierFitView,fitProfile,fitPieces} from '../room/fit-library.js';
import {portraitSource} from '../room/portrait.js';
import {clearProfileSpill} from '../room/personal/saved-outfit.js';
import worker from '../worker/index.js';

async function projectFitting(req) {
 req.headers.set('X-Moodrobe-Workspace','project');
 const env={MOODROBE_OWNER_EMAIL:'owner@example.test',WARDROBE:memoryBucket()};
 const res=await worker.fetch(req,env);
 assert.equal(res.status,201);
 const job=await res.json();
 const input=await worker.fetch(new Request(new URL('/api/project-photos/'+job.id+'/input',req.url),{headers:{'X-Moodrobe-Job':job.token}}),env);
 assert.equal(input.status,200);
 return input.formData();
}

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

test('a complete recommended fitting opens on the main stage without another generation or drawer',()=>{
 const session=state(),pieces=[shirt,trousers],key=photoKey(pieces,profile);
 const choice={picks:[{item:shirt,product:{}}]},shown=[];
 let drawers=0;
 const fit=createCombinationFitting({state:session,addedGarment:()=>false,
  showResult:(k,context)=>shown.push([k,context]),dialog:()=>drawers++});
 session.photos[key]={front:model.img,side:model.img};
 fit.open(pieces,profile.gender,false,choice);
 assert.equal(drawers,1);assert.deepEqual(shown,[]);
 session.photos[key].back=model.img;
 fit.open(pieces,profile.gender,false,choice);
 assert.equal(drawers,1);assert.deepEqual(shown,[[key,choice]]);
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
 const upstream=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected paid call')});
 const req=new Request('https://studio.test/api/try-on',{method:'POST',headers:{origin:'https://studio.test','oai-authenticated-user-id':'test-user','oai-authenticated-user-email':'owner@example.test'},body:form});
 const data=await projectFitting(req),brief={prompt:data.get('prompt')};
 assert.deepEqual(await Promise.all(data.getAll('image[]').map(f=>f.text())),pieces);
 assert.ok(brief.prompt.includes(shirt.name));assert.match(brief.prompt,/Preserve any face mask or glasses/);assert.match(brief.prompt,/visible neck length and width/);assert.match(brief.prompt,/Seat the supplied hat/);
 assert.equal(upstream.mock.callCount(),0);
});

test('the garment reference set must match the selected item IDs, slots and names',async()=>{
 const coat={id:'coat',cat:'아우터',name:'후드 달린 패딩'},knit={id:'knit',cat:'상의',name:'브라운 니트'};
 const ref=(i,hooded)=>({kind:'item',cat:i.cat,name:i.name,itemId:i.id,role:'정면',hooded});
 const selected=[coat,knit],refs=[ref(coat,true),ref(knit,false)];
 async function send(items,photos){
  const form=new FormData();form.set('views','triptych');form.set('outfit',JSON.stringify(items));
  form.set('references',JSON.stringify([{kind:'model',role:'front'},{kind:'pose'},...photos]));
  for(let n=0;n<photos.length+2;n++)form.append('photo',new Blob(['photo'],{type:'image/jpeg'}),'photo.jpg');
  return worker.fetch(new Request('https://studio.test/api/try-on',{method:'POST',body:form,headers:{origin:'https://studio.test','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'}}),{MOODROBE_OWNER_EMAIL:'owner@example.test'});
 }
 for(const photos of [[...refs,ref({...knit,id:'hood',name:'검은 후드'},true)],[refs[0]],[refs[0],ref({...knit,id:'other'},false)]])assert.equal((await send(selected,photos)).status,400);
 assert.equal((await send([coat,coat],refs)).status,400);
 const ok=await send(selected,[...refs,{...refs[0],role:'뒷면'}]);assert.equal(ok.status,200);
 const {prompt}=await ok.json();
 assert.match(prompt,/Ignore every garment in this pose reference/);assert.match(prompt,/The jacket hood belongs to the outerwear/);
 assert.doesNotMatch(prompt,/Nest the top hood|each emerges from its own eyelet/);
});

test('single and three-view edits reconstruct loose details on newly added garments',async t=>{
 const hoodie={kind:'item',cat:'상의',name:'워크샵 후드티',role:'정면',hooded:true};
 const uploader=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected paid call')});
 for(const views of ['single','triptych']){
  const form=new FormData();
  form.set('views',views);form.set('references',JSON.stringify([{kind:'model',role:'front'},hoodie]));
  for(const name of ['person','hoodie'])form.append('photo',new Blob([name],{type:'image/jpeg'}),name+'.jpg');
  const req=new Request('https://studio.test/api/try-on',{method:'POST',body:form,headers:{origin:'https://studio.test','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'}});
  const {prompt}=await (await worker.fetch(req,{MOODROBE_OWNER_EMAIL:'owner@example.test'})).json();
  assert.ok(prompt.includes(hoodie.name));
  for(const rule of ['each emerges from its own eyelet','any intentional asymmetry','number of cords','front drawstrings do not appear on the back'])assert.ok(prompt.includes(rule),rule);
 }
 assert.equal(uploader.mock.callCount(),0);
});

test('compact upload omits repeated photos and stock detail crops but keeps hood, print and cap references',()=>{
 const product=(cat,role,src)=>({kind:'item',cat,role,src});
 const refs=[{kind:'model',role:'front'},product('상의','정면','/room/closet/top.webp'),product('상의','뒷면','/room/closet/back.webp'),
  product('상의','디테일','/room/closet/detail.webp'),product('아우터','정면','a'),product('아우터','디테일','b'),
  product('아우터','옆면','a'),product('모자','정면','c'),product('모자','디테일','/room/closet/hat.webp')];
 assert.deepEqual(fittingInputs(refs),[0,1,2,4,5,7,8].map(i=>refs[i]));
});

test('all wearer and cap directions survive the 16-image limit, even for a comparison',()=>{
 const session=state();
 session.models=[{...model,views:{side:'/room/person-side.webp',back:'/room/person-back.webp'}}];
 const slots=['아우터','상의','하의','신발','가방','모자'];
 const roles=['정면','디테일','착용컷','옆면','뒷면'];
 const items=slots.map((cat,id)=>({cat,id,name:'item '+id,photos:roles.map((role,j)=>({role,src:'/room/item-'+id+'-'+j+'.webp'}))}));
 const refs=fitRefs(items,session,0,{pose:true});
 assert.equal(refs.length,16);
 assert.deepEqual(refs.slice(0,4).map(r=>r.role||r.kind),['front','side','back','pose']);
 assert.deepEqual(refs.slice(4,10).map(r=>r.cat),slots);
 assert.deepEqual(refs.filter(r=>r.cat==='모자').slice(0,3).map(r=>r.role),['정면','옆면','뒷면']);
});

test('the actual personal fitting request transmits the selected full body views, with no stock guide',async t=>{
 const session=state(),side='/room/person-side.webp',back='/room/person-back.webp';
 session.models=[{id:'other',img:'/room/other.webp'},{...model,views:{side,back}}];
 const source=[];
 const originalImage=globalThis.Image,originalDocument=globalThis.document,originalImageData=globalThis.ImageData;
 const body=session.models[1],landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
 body.figures={};
 for(const [angle,url] of Object.entries({front:model.img,side,back})){
  body.figures[angle]={revision:angle==='side'?4:3,selection:'',sourceHash:createHash('sha256').update(url).digest('hex'),
   crop:{x:0,y:0,width:24,height:80},mask:'/room/matte.png',headBox:{x:.3,y:.02,width:.4,height:.14},landmarks};
 }
 globalThis.Image=class {width=24;height=80;set src(value){this.url=value;this.onload();}};
 globalThis.ImageData=class {constructor(data,width,height){Object.assign(this,{data,width,height});}};
 globalThis.document={createElement(){let photo;return {
  getContext:()=>({fillRect(){},putImageData(){},drawImage(im){photo=im.url;},getImageData:(_x,_y,w,h)=>new ImageData(new Uint8ClampedArray(4*w*h),w,h)}),
  toBlob(done,type){done(new Blob([photo||'wearer plate'],{type}));}
 };}};
 t.after(()=>{if(originalImage)globalThis.Image=originalImage;else delete globalThis.Image;
  if(originalImageData)globalThis.ImageData=originalImageData;else delete globalThis.ImageData;
  if(originalDocument)globalThis.document=originalDocument;else delete globalThis.document;});
 const cap={cat:'모자',id:'cap',name:'볼캡',photos:['정면','옆면','뒷면'].map((role,i)=>({role,src:'/room/cap-'+i+'.webp'}))};
 const upstream=t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url==='/room/personal/views/reference.bin')return new Response(null,{status:404});
  if(url==='/api/try-on'){
   const headers={origin:'https://studio.test','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'};
   const form=options.body, data=await projectFitting(new Request('https://studio.test/api/try-on',{...options,headers}));
   const prompt=data.get('prompt');
   const files=await Promise.all(data.getAll('image[]').map(f=>f.text()));
   assert.equal(data.get('size'),'1536x1024');
  source.push(files);
  assert.equal(form.get('mask').type,'image/png');
  assert.equal(form.getAll('photo')[0].type,'image/png');
  assert.match(prompt,/Edit the clothing of the photographed wearer/);
  assert.match(prompt,/chroma key background/);
  assert.match(prompt,/jaw-to-neck transition/);
  assert.doesNotMatch(prompt,/each emerges from its own eyelet/);
  assert.match(prompt,/Keep intentional knots/);
  assert.deepEqual(JSON.parse(form.get('outfit')),[{id:cap.id,cat:cap.cat,name:cap.name}]);
  assert.match(prompt,/front drawstrings do not appear on the back/);
  assert.match(prompt,/hide it behind the crown in back/);
  assert.doesNotMatch(prompt,/BEFORE outfit|camera template/);
  for(const [i,p] of cap.photos.entries())assert.ok(prompt.includes(JSON.stringify({image:files.length-2+i,slot:'모자',garment:cap.name,view:p.role,focus:false})));
   return Response.json({photo:'data:image/png;base64,YQ=='});
  }
  throw Error('unexpected fetch '+url);
 });
 const result=await requestFitSheet([cap],session);
 assert.equal(result.origin,'registered-body');
 assert.deepEqual(source[0],['wearer plate',model.img,side,back,...cap.photos.map(p=>p.src)]);
 session.fastFit=true;
 delete session.models[1].views;
 await requestFitSheet([cap],session);
 assert.deepEqual(source[1],['wearer plate',model.img,...cap.photos.map(p=>p.src)]);
 assert.equal(upstream.mock.calls.filter(c=>c.arguments[0]==='https://api.openai.com/v1/images/edits').length,0);
});

test('archives stay with their model revision and completed wearer edits are not composited twice',async()=>{
 const items=[shirt],session=state(),src='data:image/webp;base64,YQ==',key=photoKey(items,profile);
 session.photos[key]={front:src,side:src,back:src,aiFit:true,origins:{front:'pose',side:'full-body',back:'upload'}};
 for(const angle of ['front','side']){
  const studio=fittedStudio(items,profile,session,src,angle);
  assert.equal(studio.originalPhoto,true);
  assert.equal(await portraitSource(src,profile,angle,{models:[]},[],false,true,studio),src);
 }
 const updated={...profile,modelRevision:'replaced'};
 assert.equal(fittedStudio(items,updated,session,src,'front',key).originalPhoto,false);
 assert.equal(fittedStudio(items,profile,session,src,'back').originalPhoto,false);
 assert.deepEqual(['front','side','back'].map(a=>earlierFitView(session.photos[key],a)),[true,true,false]);
 session.photos[key].origins.side='wearer-edit';
 assert.equal(fittedStudio(items,profile,session,src,'side').wearerEdited,true);
 assert.equal(earlierFitView(session.photos[key],'side'),true);
 session.photos[key].origins.side='wearer-aligned';
 const aligned=fittedStudio(items,profile,session,src,'side');
 assert.equal(aligned.originalPhoto,true);
 assert.equal(aligned.wearerEdited,true);
 assert.equal(await portraitSource(src,profile,'side',session,[],false,true,aligned),src);
 assert.equal(earlierFitView(session.photos[key],'side'),false);
 assert.equal(earlierFitView(session.photos[key],'side',profile),true);
 for(const angle of ['front','side','back']){
  session.photos[key].origins[angle]='registered-body';
  assert.equal(earlierFitView(session.photos[key],angle,profile),true);
  session.photos[key].origins[angle]='registered-photo';
  const studio=fittedStudio(items,profile,session,src,angle);
  assert.equal(studio.originalPhoto,true);
  assert.equal(studio.wearerEdited,true);
  assert.equal(earlierFitView(session.photos[key],angle,profile),false);
  assert.equal(await portraitSource(src,profile,angle,session,[],false,true,studio),src);
 }
 assert.deepEqual(fitProfile(photoKey(items,updated)).modelRevision,'replaced');
 assert.deepEqual(fitPieces(photoKey(items,updated)),fitPieces(key));
});

test('only older aligned personal ball caps with a directional source are re-fitted',()=>{
 const cap={id:'g25',cat:'모자',kind:'cap'},items=[shirt,cap],session=state(),src='data:image/png;base64,YQ==';
 session.models=[{...model,views:{side:src}}];
 const key=photoKey(items,profile),record={front:src,side:src,back:src,origins:{front:'wearer-aligned',side:'wearer-aligned',back:'wearer-aligned'},capFit:{front:1}};
 session.photos[key]=record;
 const refresh=a=>fittedStudio(items,profile,session,src,a,key).refreshCap;
 assert.deepEqual(['front','side','back'].map(refresh),[false,true,false]);
 delete session.models[0].views.side;
 assert.equal(refresh('side'),false);
 delete record.capFit;
 assert.equal(refresh('front'),true);
 record.origins.front='upload';
 assert.equal(refresh('front'),false);
});

test('studio archive refresh is scoped to earlier aligned photos of unmodified catalog hats',()=>{
 const p={...profile,modelId:'sample'},hat={id:'g25',cat:'모자'},items=[shirt,hat],session=state();
 const src='data:image/png;base64,YQ==',key=photoKey(items,p);
 const record={front:src,origins:{front:'wearer-aligned'},capFit:{front:1}};
 session.photos[key]=record;
 const refresh=()=>Boolean(fittedStudio(items,p,session,src,'front').refreshStudioHat);
 assert.equal(refresh(),true);
 record.capFit.front=2;assert.equal(refresh(),false);
 delete record.capFit.front;hat.img=src;assert.equal(refresh(),false);
 delete hat.img;record.origins.front='upload';assert.equal(refresh(),false);
});

test('saved profile fits are corrected once for the registered side photo, including looks without a hat',()=>{
 const items=[shirt],session=state(),src='data:image/png;base64,YQ==',key=photoKey(items,profile);
 const record={side:src,origins:{side:'wearer-aligned'},capFit:{side:1}};
 session.photos[key]=record;
 const refresh=()=>fittedStudio(items,profile,session,src,'side').refreshSide;
 assert.equal(refresh(),false);
 session.models=[{...model,views:{side:src}}];assert.equal(refresh(),true);
 record.registeredSideFit=true;assert.equal(refresh(),true);
 record.registeredSideFit=2;assert.equal(refresh(),true);
 record.registeredSideFit=3;assert.equal(refresh(),true);
 record.registeredSideFit=6;assert.equal(refresh(),false);
 delete record.registeredSideFit;record.origins.side='upload';assert.equal(refresh(),false);
});

test('registered knit previews refit older aligned side photos and keep current or uploaded photos',()=>{
 const side='/room/model-side.png',registered={...model,views:{side}};
 const wear=[{id:'g26',cat:'모자',name:'그레이 니트 비니'}],key=photoKey(wear,profile);
 const record={side,registeredSideFit:3,origins:{side:'wearer-aligned'}};
 const state={models:[registered],photos:{[key]:record}};
 const needsRefit=()=>fittedStudio(wear,profile,state,side,'side').refreshSide;
 assert.equal(needsRefit(),true);
 record.registeredSideFit=4;assert.equal(needsRefit(),true);
 record.registeredSideFit=5;assert.equal(needsRefit(),true);
 record.registeredSideFit=6;assert.equal(needsRefit(),false);
 record.registeredSideFit=3;record.origins.side='upload';assert.equal(needsRefit(),false);
});

test('only the registered wearer’s older aligned rear knit gets a local refit',()=>{
 const back='/room/model-back.png',wear=[{id:'g26',cat:'모자',name:'그레이 니트 비니'}];
 const key=photoKey(wear,profile),record={back,origins:{back:'wearer-aligned'}};
 const registered={...model,views:{back}},state={models:[registered],photos:{[key]:record}};
 const refit=()=>fittedStudio(wear,profile,state,back,'back').refreshPersonalHat;
 assert.equal(refit(),wear[0]);
 record.capFit={back:1};assert.equal(refit(),wear[0]);
 record.capFit.back=2;assert.ok(!refit());
 delete record.capFit;record.origins.back='upload';assert.ok(!refit());
 record.origins.back='wearer-aligned';delete registered.views.back;assert.ok(!refit());
});

test('old side and rear photos can be rebuilt locally only for their registered wearer and outfit',()=>{
 const items=[shirt,trousers,{id:'boots',cat:'신발'}],session=state(),src='data:image/png;base64,YQ==',key=photoKey(items,profile);
 session.models=[{...model,views:{side:src,back:src}}];
 session.photos[key]={front:src,side:src,back:src,origins:{front:'wearer-edit',side:'wearer-edit',back:'wearer-edit'}};
 const rebuild=(a,p=profile)=>fittedStudio(items,p,session,src,a,key).rebuildView;
 assert.deepEqual(['front','side','back'].map(a=>rebuild(a)),[false,true,true]);
 assert.equal(rebuild('back',{...profile,modelRevision:'different'}),false);
 session.photos[key].origins.back='wearer-aligned';
 assert.equal(rebuild('back'),false);
 delete session.models[0].views.side;
 assert.equal(rebuild('side'),false);
});

test('profile cleanup follows each registered outline and leaves the brim and rear hood intact',()=>{
 const w=10,h=10,pad=2,world=w+2*pad;
 for(const right of [false,true]){
  const raw=new Uint8ClampedArray(w*h*4),pts=Array.from({length:9},()=>({x:5}));
  pts[0].x=right?8:2;
  for(let y=0;y<h;y++)for(let x=3;x<=6;x++)raw[4*(y*w+x)+3]=255;
  const ctx={canvas:{width:world},getImageData(x,y,width,height){
   return {width,height,data:new Uint8ClampedArray(width*height*4).fill(255)};
  },putImageData(frame,x,y){this.frame=frame;this.x=x;this.y=y;}};
  clearProfileSpill(ctx,pad,{facing:right?'right':'left'},{face:{x:2,y:1,w:6,h:7},pts,w,h,raw});
  const alpha=(x,y)=>{
   x-=ctx.x;y-=ctx.y;
   return x<0||y<0||x>=ctx.frame.width||y>=ctx.frame.height?255:ctx.frame.data[4*(y*ctx.frame.width+x)+3];
  };
  const spill=pad+(right?8:1),hood=pad+(right?1:8);
  assert.equal(alpha(spill,5),0);
  assert.equal(alpha(pad+5,5),255);
  assert.equal(alpha(hood,5),255);
  assert.equal(alpha(spill,1),255);
  assert.equal(alpha(spill,8),255);
 }
});

test('new outerwear passes hood construction to the existing fitting call, with photo inference only when unknown',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected paid call')});
 const outer={id:'coat',name:'레인 재킷',cat:'아우터',photos:['정면','디테일','뒷면','옆면'].map((role,i)=>({role,src:'/room/coat'+i+'.webp'}))};
 for(const hooded of [true,undefined,false]){
  const garments=fitRefs([{...outer,hooded},{...shirt,name:'그래픽 후드'}],state(),outer.id);
  const coats=garments.filter(r=>r.cat==='아우터');
  assert.deepEqual(coats.map(r=>r.role),hooded===false?['정면','디테일','뒷면','옆면']:['정면','뒷면','옆면','디테일']);
  assert.ok(coats.every(r=>r.hooded===hooded));
  assert.equal(garments.find(r=>r.cat==='상의').hooded,true);
  for(const views of ['single','triptych']){
   const form=new FormData();form.set('views',views);
   form.set('references',JSON.stringify(garments.map(({src,...meta})=>meta)));
   for(const ref of garments)form.append('photo',new Blob([ref.src],{type:'image/jpeg'}),'photo.jpg');
   const req=new Request('https://studio.test/api/try-on',{method:'POST',body:form,headers:{origin:'https://studio.test','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'}});
   const {prompt}=await (await worker.fetch(req,{MOODROBE_OWNER_EMAIL:'owner@example.test'})).json();
   assert.equal(prompt.includes('Nest the top hood inside the outer hood'),hooded===true);
   assert.equal(prompt.includes('outer hood to its jacket shoulder fabric'),hooded===true);
   assert.equal(prompt.includes('Hide the bottom of the sweatshirt hood inside the jacket hood'),hooded===true);
   assert.equal(prompt.includes('Both selected layers have hoods'),hooded===true);
   assert.match(prompt,/For an unspecified flag inspect all views of that garment/);
   if(hooded===false)assert.ok(prompt.includes('"hooded":false'));
  }
 }
 assert.equal(upstream.mock.callCount(),0);
});
