import {cached,loadBitmap,surface} from './photo-cutout.js';

// Geometry stays in the coordinate system of the uploaded photograph. Store
// just the three mattes alongside the original, so reloading never needs a
// second lossy encode of someone's face, hands or shoes.
const prepared=new WeakMap(),decoded=new WeakMap(),renders=new WeakMap();
const revision=1;
export const bodySource=(model,angle)=>model?.views?.[angle]||(angle==='front'?model?.img:'');

export async function prepareFigure(src,angle,headBox){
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
 const figure={revision,mask:mask.toDataURL('image/png'),crop,landmarks,headBox:person.headBox,facing:person.facing,feet:person.feet,maskSource:person.maskSource};
 return figure;
}
export function registeredFigure(model,angle){
 const src=bodySource(model,angle);
 if(!src)throw Error('이 방향으로 촬영한 본인 전신 사진을 추가해 주세요.');
 if(model.figures?.[angle]?.revision===revision)return Promise.resolve(model.figures[angle]);
 let slots=prepared.get(model);if(!slots){slots=new Map();prepared.set(model,slots);}
 if(!slots.has(angle)){
  slots.set(angle,prepareFigure(src,angle,model.subjectBoxes?.[angle]).then(figure=>{
   model.figures??={};model.figures[angle]=figure;return figure;
  }));
 }
 return slots.get(angle);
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
 const src=bodySource(model,angle);
 const figure=await registeredFigure(model,angle);
 if(!decoded.has(figure))decoded.set(figure,restoreFigure(src,figure).catch(e=>{decoded.delete(figure);throw e;}));
 let cache=renders.get(figure);if(!cache){cache=new Map();renders.set(figure,cache);}
 const key=JSON.stringify(items.map(i=>[i.id,i.cat,i.name,i.revision||0,i.img]));
 return cached(cache,key,async()=>{
  const [{dressPerson},person]=await Promise.all([import('./personal/posed-garments.js'),decoded.get(figure)]);
  const outfit=await dressPerson(person,items,angle);
  // Keep the individual's aspect ratio and original camera resolution.
  // The stage fits it to height; wide shoulders or an extended arm do not
  // force a smaller figure inside a fixed-width mannequin image.
  return outfit.toDataURL('image/png');
 },8);
}
