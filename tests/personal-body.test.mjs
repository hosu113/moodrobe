import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {personalReference,portraitSource} from '../room/portrait.js';
import {bodySource,registeredFigure} from '../room/personal-body.js';
import {mergeProfileSilhouette} from '../room/personal/full-person.js';
import {studioSelection} from '../room/studio-wardrobe.js';
import {joinGarmentSeams} from '../room/personal/garment-seams.js';
import {joinNeck} from '../room/personal/standing-neck.js';
import {isolate} from '../room/photo-cutout.js';
import {generatedView,sameSourcePhoto} from '../room/personal/generated-views.js';

const profile={modelId:'mine',gender:'남성'};
test('registered profile retains hair outside the face detector and excludes its background and original collar',()=>{
 for(const mirror of [false,true]){
  const width=30,height=26,data=new Uint8ClampedArray(width*height*4),parsed=new Uint8ClampedArray(data.length);
  const at=(x,y)=>4*(y*width+(mirror?width-1-x:x));
  for(let y=2;y<=23;y++)for(let x=6;x<=22;x++){
   const i=at(x,y);data.set([37,29,25,x===22?159:255],i);
   if(x<=17&&y>=5&&y<19)parsed[i+3]=255;
  }
  parsed[at(23,10)+3]=255;
  const frame={width,height,data};
  assert.deepEqual(mergeProfileSilhouette(frame,parsed,17,4,9),{x:mirror?7:6,y:2,width:17,height:16});
  assert.deepEqual(Array.from(data.subarray(at(22,3),at(22,3)+4)),[37,29,25,159]);
  assert.equal(data[at(4,6)+3],0);assert.equal(data[at(23,10)+3],0);
  assert.equal(data[at(16,18)+3],255);assert.equal(data[at(21,19)+3],128);
  assert.equal(data[at(16,23)+3],0);
 }
});
test('a replacement photograph is used in the editor preview before the draft is saved',()=>{
 assert.equal(bodySource({img:'old',views:{front:'new'}},'front'),'new');
});
test('generated views reject unrelated photos and ship owner assets as sealed files',async()=>{
 const model={img:'unrelated',views:{side:'uploaded-side'}};
 assert.equal(generatedView(model,'back'),null);
 assert.equal(bodySource(model,'side'),'uploaded-side');
 assert.equal(sameSourcePhoto(new Uint8ClampedArray(96*128*4),412,551),false);
 const root=new URL('../room/personal/views/',import.meta.url);
 for(const name of ['figures.json','reference.bin','side.webp','back.webp','limbs.webp','side-mask.webp','back-mask.webp']){
  await assert.rejects(readFile(new URL(name,root)),{code:'ENOENT'});
  const file=await readFile(new URL(name+'.sealed',root)).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
  if(!file)continue; // Owner-only files are not included in GitHub.
  assert.ok(file.length>28);
  assert.notEqual(file.toString('ascii',8,12),'WEBP');
 }
});
test('a gap at a collar follows the photographed silhouette and preserves the exposed neck',()=>{
 const w=24,h=44,raw=new Uint8ClampedArray(w*h*4),skin=new Uint8ClampedArray(raw.length),out=new Uint8ClampedArray(raw.length);
 const paint=(frame,x,y,rgba)=>frame.set(rgba,4*(y*w+x));
 const pixel=(x,y)=>Array.from(out.slice(4*(y*w+x),4*(y*w+x)+4));
 for(const x of [9,10,11]){
  paint(out,x,13,[75,55,40,255]);paint(out,x,17,[32,57,80,255]);
  for(let y=14;y<=16;y++)paint(raw,x,y,[130,100,80,x===11?0:255]);
 }
 paint(skin,9,14,[130,100,80,255]);
 const canvas={getImageData:()=>({data:out}),putImageData:()=>{}};
 joinGarmentSeams(canvas,{skin:{getContext:()=>({getImageData:()=>({data:skin})})}},
  {w,h,raw,length:20,origin:{x:10,y:17},hips:{x:10,y:37},face:{x:5,y:3,w:10,h:14},
   sides:[7,13].map(x=>({hip:{x},ankle:{x,y:43}}))});
 assert.deepEqual(pixel(9,14),[130,100,80,255]);
 assert.deepEqual(pixel(10,15),[32,57,80,255]);
 assert.deepEqual(pixel(11,15),[0,0,0,0]);
});
test('a deep collar connects to the photographed neck without repainting the shirt or background',()=>{
 const w=16,h=22,raw=new Uint8ClampedArray(w*h*4),pad=4;
 const flesh=[218,177,150,255],cloth=[245,245,244,255];
 for(let y=0;y<h;y++)for(let x=4;x<=12;x++)raw[4*(y*w+x)+3]=255;
 // This face and shoulder crop spans all 16 columns and starts at row 6.
 const sub=new Uint8ClampedArray(w*16*4),at=(x,y)=>4*(y*w+x);
 for(let y=0;y<3;y++)for(let x=6;x<=10;x++)sub.set(flesh,at(x,y));
 for(let y=5;y<16;y++)for(let x=1;x<15;x++)sub.set(cloth,at(x,y));
 for(let x=5;x<=11;x++)sub.fill(0,at(x,5),at(x,5)+4);
 let transform='translated';
 const context={save(){},resetTransform(){transform='identity';},restore(){transform='translated';},getImageData:(x,y,width,height)=>{
  assert.equal(transform,'identity');
  assert.deepEqual([x,y,width,height],[pad,6,16,16]);return {data:sub};
 },putImageData:()=>assert.equal(transform,'identity')};
 joinNeck(context,pad,{w,h,raw,face:{x:4,y:0,w:8,h:8},origin:{y:20},length:10},
  {tones:[{x:8,rgb:flesh.slice(0,3)}]});
 assert.equal(transform,'translated');
 const pixel=(x,y)=>Array.from(sub.slice(at(x,y),at(x,y)+4));
 assert.deepEqual(pixel(8,3),flesh);
 assert.deepEqual(pixel(8,5),flesh);
 assert.deepEqual(pixel(4,5),cloth);
 assert.deepEqual(pixel(2,4),[0,0,0,0]);
});
test('a saved outfit or head-only record cannot supply a missing personal body view',async()=>{
 const model={id:'mine',img:'data:image/png;base64,AAAA',heads:{side:{src:'old face'}}};
 const state={models:[model],photos:{'mine|old':{side:'data:image/png;base64,BBBB'}}};
 assert.equal(personalReference(profile,'front',state),model.img);
 assert.equal(personalReference(profile,'side',state),'');
 await assert.rejects(portraitSource('/room/looks/campus/side.webp',profile,'side',state),/전신 사진/);
 assert.equal(studioSelection([{id:'shirt'}],profile,new Map()),null);
});
test('an existing prepared body view is reused only with its registered source photograph',async()=>{
 const prepared={revision:3,selection:'',sourceHash:createHash('sha256').update('photo').digest('hex'),headBox:{x:.4,y:.05,width:.18,height:.13}};
 const m={img:'photo',figures:{front:prepared,back:prepared}};
 assert.equal(await registeredFigure(m,'front'),prepared);
 assert.throws(()=>registeredFigure(m,'back'),/전신 사진/);
 // No image decoder is installed in this test environment. A stale record
 // must request fresh pixels, even after a successful read from the cache.
 m.views={front:'replacement'};
 await assert.rejects(registeredFigure(m,'front'),/Image|document|사진/);
 m.views.front='photo';
 m.subjectBoxes={front:{x:1,y:2,width:30,height:40}};
 await assert.rejects(registeredFigure(m,'front'),/Image|document|사진/);
});
test('an unzipped product retains both matching front panels and excludes detached labels',()=>{
 const width=60,height=70,data=new Uint8ClampedArray(width*height*4);
 const fill=(x0,x1,y0,y1)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)data[4*(y*width+x)+3]=255;};
 fill(8,26,6,65);fill(34,52,9,64);fill(1,5,1,6);
 const result=isolate({width,height,data},'outer');
 assert.equal(result.mask[width*33+17],1);
 assert.equal(result.mask[width*33+42],1);
 assert.equal(result.mask[width*33+30],0);
 assert.equal(result.mask[width*3+3],0);
});

test('a saved model uses its own estimated directions only where an uploaded photo is missing',()=>{
 const m={img:'front',views:{side:'real profile'},estimatedViews:{front:'unused',side:'estimated profile',back:'estimated rear'}};
 assert.equal(bodySource(m,'front'),'front');
 assert.equal(bodySource(m,'side'),'real profile');
 assert.equal(bodySource(m,'back'),'estimated rear');
 assert.equal(bodySource({img:'other'},'back'),'');
});
