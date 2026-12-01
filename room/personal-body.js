import {cached,loadBitmap,surface} from './photo-cutout.js';
import {generatedFigure,generatedLimbs,generatedView,linkGeneratedViews} from './personal/generated-views.js';

// Geometry stays in the coordinate system of the uploaded photograph. Store
// just the three mattes alongside the original, so reloading never needs a
// second lossy encode of someone's face, hands or shoes.
const prepared=new WeakMap(),decoded=new WeakMap(),renders=new WeakMap();
const revision=3;
export const bodySource=(model,angle)=>model?.views?.[angle]||(angle==='front'?model?.img:generatedView(model,angle)?.path)||'';
const sourceBox=(model,angle)=>generatedView(model,angle)?.head||model?.subjectBoxes?.[angle];

const selectionKey=box=>box?JSON.stringify([box.x,box.y,box.width,box.height]):'';
async function sourceHash(src){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(src));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function prepareFigure(src,angle,headBox,hash){
 const {extractPerson}=await import('./personal/full-person.js');
 const person=await extractPerson(await loadBitmap(src),{angle,headBox});
 const {canvas,skin,landmarks,crop}=person,{width:w,height:h}=canvas;
 const rgba=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const skinRgba=skin.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const headRgba=person.head.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const mask=surface(w,h),ctx=mask.getContext('2d'),packed=ctx.createImageData(w,h);
 for(let i=0;i<rgba.length;i+=4){
  packed.data[i]=rgba[i+3];packed.data[i+1]=skinRgba[i+3];packed.data[i+2]=headRgba[i+3];packed.data[i+3]=255;
 }
 ctx.putImageData(packed,0,0);
 const figure={revision,sourceHash:hash??await sourceHash(src),selection:selectionKey(headBox),mask:mask.toDataURL('image/png'),crop,landmarks,headBox:person.headBox,facing:person.facing,feet:person.feet,maskSource:person.maskSource};
 return figure;
}
export function registeredFigure(model,angle){
 const src=bodySource(model,angle);
 if(!src)throw Error('이 방향으로 촬영한 본인 전신 사진을 추가해 주세요.');
 let slots=prepared.get(model);if(!slots){slots=new Map();prepared.set(model,slots);}
 const box=sourceBox(model,angle),selection=selectionKey(box),previous=slots.get(angle);
 if(previous?.src===src&&previous.selection===selection)return previous.job;
 const slot={src,selection};slots.set(angle,slot);
 slot.job=(async()=>{
  const hash=await sourceHash(src),current=model.figures?.[angle];
  if(generatedView(model,angle)){
   const preset=await generatedFigure(angle);
   if(preset?.sourceHash===hash&&preset.revision===revision&&preset.selection===selection)return preset;
  }
  if(current?.revision===revision&&current.sourceHash===hash&&current.selection===selection)return current;
  const next=await prepareFigure(src,angle,box,hash);
  if(slots.get(angle)!==slot||bodySource(model,angle)!==src||selectionKey(sourceBox(model,angle))!==selection)
   throw Error('모델 사진이 변경되었어요. 새 사진으로 다시 입혀 주세요.');
  model.figures??={};model.figures[angle]=next;return next;
 })().catch(error=>{if(slots.get(angle)===slot)slots.delete(angle);throw error;});
 return slot.job;
}
async function restoreFigure(src,figure){
 const [photo,mask]=await Promise.all([loadBitmap(src),loadBitmap(figure.mask)]);
 const w=mask.width,h=mask.height,canvas=surface(w,h),skin=surface(w,h),head=surface(w,h);
 const ctx=canvas.getContext('2d',{willReadFrequently:true}),sk=skin.getContext('2d',{willReadFrequently:true});
 const {x,y,width,height}=figure.crop;
 ctx.drawImage(photo,x,y,width,height,0,0,w,h);
 const full=ctx.getImageData(0,0,w,h),exposed=new ImageData(new Uint8ClampedArray(full.data),w,h),face=new ImageData(new Uint8ClampedArray(full.data),w,h);
 sk.drawImage(mask,0,0);const alpha=sk.getImageData(0,0,w,h).data;
 for(let i=0;i<alpha.length;i+=4){full.data[i+3]=alpha[i];exposed.data[i+3]=alpha[i+1];face.data[i+3]=alpha[i+2];}
 ctx.putImageData(full,0,0);sk.putImageData(exposed,0,0);head.getContext('2d').putImageData(face,0,0);
 return {canvas,skin,head,landmarks:figure.landmarks,headBox:figure.headBox,crop:figure.crop,facing:figure.facing,feet:figure.feet,maskSource:figure.maskSource};
}
export async function personalOutfitPhoto(model,angle,items){
 if(!model)throw Error('나에서 전신 사진을 등록해 주세요.');
 if(angle==='front'||!model.views?.[angle])await linkGeneratedViews(model).catch(()=>false);
 const src=bodySource(model,angle),selection=selectionKey(sourceBox(model,angle));
 const figure=await registeredFigure(model,angle);
 if(bodySource(model,angle)!==src||selectionKey(sourceBox(model,angle))!==selection)return personalOutfitPhoto(model,angle,items);
 if(!decoded.has(figure))decoded.set(figure,restoreFigure(src,figure).catch(e=>{decoded.delete(figure);throw e;}));
 let cache=renders.get(figure);if(!cache){cache=new Map();renders.set(figure,cache);}
 const key=JSON.stringify([angle,items.map(i=>[i.id,i.cat,i.kind,i.name,i.revision||0,i.img,i.photos?.map(p=>[p.role,p.src])])]);
 return cached(cache,key,async()=>{
  const [{dressPerson},person]=await Promise.all([import('./personal/posed-garments.js'),decoded.get(figure)]);
  const outfit=await dressPerson(person,items,angle,angle==='front'?generatedLimbs(model):'');
  // Keep the individual's aspect ratio and original camera resolution.
  // The stage fits it to height; wide shoulders or an extended arm do not
  // force a smaller figure inside a fixed-width mannequin image.
  return outfit.toDataURL('image/png');
 },8);
}
