import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {personalReference,portraitSource} from '../room/portrait.js';
import {bodySource,registeredFigure} from '../room/personal-body.js';
import {studioSelection} from '../room/studio-wardrobe.js';
import {joinGarmentSeams} from '../room/personal/garment-seams.js';

const profile={modelId:'mine',gender:'남성'};
test('a replacement photograph is used in the editor preview before the draft is saved',()=>{
 assert.equal(bodySource({img:'old',views:{front:'new'}},'front'),'new');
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
test('a saved outfit or head-only record cannot supply a missing personal body view',async()=>{
 const model={id:'mine',img:'data:image/png;base64,AAAA',heads:{side:{src:'old face'}}};
 const state={models:[model],photos:{'mine|old':{side:'data:image/png;base64,BBBB'}}};
 assert.equal(personalReference(profile,'front',state),model.img);
 assert.equal(personalReference(profile,'side',state),'');
 await assert.rejects(portraitSource('/room/looks/campus/side.webp',profile,'side',state),/전신 사진/);
 assert.equal(studioSelection([{id:'shirt'}],profile,new Map()),null);
});
test('an existing prepared body view is reused only with its registered source photograph',async()=>{
 const prepared={revision:2,selection:'',sourceHash:createHash('sha256').update('photo').digest('hex'),headBox:{x:.4,y:.05,width:.18,height:.13}};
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
