import {cached,loadBitmap,surface} from './photo-cutout.js';
import {roundProfileJaw,photoJawCorrection,fittedPhotoPNG} from './personal/profile-jaw.js';
import {measuredHeadBounds} from './personal/registration-neck.js';
import {generatedFigure,generatedLimbs,generatedView,linkGeneratedViews} from './personal/generated-views.js';

// Geometry stays in the coordinate system of the uploaded photograph. Store
// just the three mattes alongside the original, so reloading never needs a
// second lossy encode of someone's face, hands or shoes.
const prepared=new WeakMap(),decoded=new WeakMap(),renders=new WeakMap();
const revision=3;
const figureRevision=(angle,registration)=>angle==='side'?(registration?5:4):revision;
export const bodySource=(model,angle)=>model?.views?.[angle]||(angle==='front'?model?.img:model?.estimatedViews?.[angle]||generatedView(model,angle)?.path)||'';
const neutralView=(model,angle)=>model.registration?.version===1||Boolean(!model.views?.[angle]&&model.estimatedViews?.[angle]);
const sourceBox=(model,angle)=>generatedView(model,angle)?.head||model?.subjectBoxes?.[angle];

const selectionKey=box=>box?JSON.stringify([box.x,box.y,box.width,box.height]):'';
async function sourceHash(src){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(src));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
// Generated views have a transparent background. Offer the detector a closer
// crop of the very same profile when its full-frame pose estimate is unusable.
async function retryProfile(photo,extractPerson,error){
 if(error.ambiguous||!['HEAD_BOX_REQUIRED','FULL_BODY_REQUIRED'].includes(error.code))throw error;
 const w=photo.naturalWidth,h=photo.naturalHeight;
 const layer=surface(w,h),ctx=layer.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(photo,0,0);
 const pixels=ctx.getImageData(0,0,w,h).data;
 let l=w,r=-1,t=h,b=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[(y*w+x)*4+3]>=128){
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=y;
 }
 const height=b-t+1,width=r-l+1;
 if(l<1||r>=w-1||t<1||b>=h-1||height<80||width<12||width>height*.8)throw error;
 const scale=768/height,cw=Math.max(448,Math.ceil(width*scale+96)),ch=864;
 const x=(l+r+1)/2-cw/(2*scale),y=t-(ch-height*scale)/(2*scale);
 const cut=surface(cw,ch);cut.getContext('2d').drawImage(photo,-x*scale,-y*scale,w*scale,h*scale);
 const scan=surface(cw,ch),g=scan.getContext('2d');
 g.fillStyle='#e8e6e2';g.fillRect(0,0,cw,ch);g.drawImage(cut,0,0);
 let hl=w,hr=-1;
 for(let row=t;row<=t+height*.115;row++)for(let col=l;col<=r;col++){
  if(pixels[(row*w+col)*4+3]<128)continue;
  hl=Math.min(hl,col);hr=Math.max(hr,col);
 }
 if(hr<=hl)throw error;
 const headBox={x:(hl-x)*scale,y:(t-y)*scale,width:(hr-hl+1)*scale,height:height*.13*scale};
 const person=await extractPerson(scan,{angle:'side',headBox,profileCutout:cut});
 const c=person.crop;
 person.crop={x:x+c.x/scale,y:y+c.y/scale,width:c.width/scale,height:c.height/scale};
 return person;
}
export async function prepareFigure(src,angle,headBox,hash,registration=false){
 const {extractPerson}=await import('./personal/full-person.js');
 const photo=await loadBitmap(src);
 let input=photo;
 if(registration){
  // The pose detector otherwise interprets transparent pixels as black and loses dark trousers.
  input=surface(photo.naturalWidth,photo.naturalHeight);
  const ctx=input.getContext('2d');ctx.fillStyle='#e8e6e2';ctx.fillRect(0,0,input.width,input.height);ctx.drawImage(photo,0,0);
 }
 const profileCutout=registration&&angle==='side'?photo:null;
 let person;
 try{person=await extractPerson(input,{angle,headBox,profileCutout});}
 catch(e){
  if(!profileCutout||headBox)throw e;
  person=await retryProfile(photo,extractPerson,e);
 }
 const {canvas,skin,landmarks,crop}=person,{width:w,height:h}=canvas;
 const rgba=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const skinRgba=skin.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const headRgba=person.head.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const mask=surface(w,h),ctx=mask.getContext('2d'),packed=ctx.createImageData(w,h);
 for(let i=0;i<rgba.length;i+=4){
  packed.data[i]=rgba[i+3];packed.data[i+1]=skinRgba[i+3];packed.data[i+2]=headRgba[i+3];packed.data[i+3]=255;
 }
 ctx.putImageData(packed,0,0);
 const figure={revision:figureRevision(angle,registration),sourceHash:hash??await sourceHash(src),selection:selectionKey(headBox),mask:mask.toDataURL('image/png'),crop,landmarks,headBox:person.headBox,facing:person.facing,feet:person.feet,maskSource:person.maskSource,profileCutout:person.profileCutout};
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
  const registration=neutralView(model,angle);
  if(current?.revision===figureRevision(angle,registration)&&current.sourceHash===hash&&current.selection===selection)return current;
  const next=await prepareFigure(src,angle,box,hash,registration);
  if(slots.get(angle)!==slot||bodySource(model,angle)!==src||selectionKey(sourceBox(model,angle))!==selection)
   throw Error('모델 사진이 변경되었어요. 새 사진으로 다시 입혀 주세요.');
  model.figures??={};model.figures[angle]=next;return next;
 })().catch(error=>{if(slots.get(angle)===slot)slots.delete(angle);throw error;});
 return slot.job;
}
// Generated registrations have a transparent matte on a uniform portrait grid.
// Compare only the outer hair against the opaque strand immediately inside it.
function cleanRegistrationScalp(frame,fullHeight,layers=[frame]){
 const w=frame.width,height=Math.min(frame.height,Math.ceil(fullHeight*.135));
 const raw=frame.data.slice(0,w*height*4),reach=Math.max(2,Math.round(fullHeight*.004));
 let changed=false;
 for(let y=reach;y<height-2*reach;y++)for(let x=reach;x<w-reach;x++){
  const p=4*(y*w+x),r=raw[p],g=raw[p+1],b=raw[p+2];
  if(raw[p+3]<18||g>125||Math.min(r,b)-g<6)continue;
  let dx=0,dy=0;
  for(let j=-reach;j<=reach;j++)for(let i=-reach;i<=reach;i++){
   if(i*i+j*j<=reach*reach&&raw[p+4*(j*w+i)+3]<20){dx-=i;dy-=j;}
  }
  const normal=Math.hypot(dx,dy);if(!normal)continue;
  let strand;
  for(const distance of [1.5,2,2.5]){
   const ix=x+Math.round(distance*reach*dx/normal),iy=y+Math.round(distance*reach*dy/normal);
   if(ix<0||ix>=w||iy<0||iy>=height)continue;
   const k=4*(iy*w+ix),red=raw[k]-raw[k+1],blue=raw[k+2]-raw[k+1];
   if(raw[k+3]<245||raw[k+1]>120||red>38||Math.min(red,blue)>3)continue;
   if(Math.min(r-g-red,b-g-blue)<5)continue;
   strand=[Math.min(r,g+red),Math.min(b,g+blue)];break;
  }
  if(!strand)continue;
  for(const layer of layers){layer.data[p]=strand[0];layer.data[p+2]=strand[1];}
  changed=true;
 }
 return changed;
}
const registrationPhotos=new Map();
function profileHead(figure,crop){
 const box=figure.headBox;
 return {x:crop.x+box.x*crop.width,y:crop.y+box.y*crop.height,w:box.width*crop.width,h:box.height*crop.height};
}
export async function estimatedProfilePhoto(model){
 const src=bodySource(model,'side');
 const source=model.registration?.version===1?await cleanRegistrationPhoto(src):src;
 const key='profile:'+source+'|'+selectionKey(sourceBox(model,'side'));
 return cached(registrationPhotos,key,async()=>{
  const figure=await registeredFigure(model,'side').catch(()=>null);
  if(!figure?.headBox)return source;
  const photo=await loadBitmap(source),canvas=surface(photo.width,photo.height),ctx=canvas.getContext('2d');
  ctx.drawImage(photo,0,0);
  const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
  if(!roundProfileJaw(frame,profileHead(figure,figure.crop),figure.facing))return source;
  ctx.putImageData(frame,0,0);return canvas.toDataURL('image/png');
 },8);
}
export function cleanRegistrationPhoto(src){
 return cached(registrationPhotos,src,async()=>{
  const photo=await loadBitmap(src),w=photo.width,h=photo.height;
  const canvas=surface(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(photo,0,0);
  const frame=ctx.getImageData(0,0,w,Math.ceil(h*.135));
  if(!cleanRegistrationScalp(frame,h))return src;
  ctx.putImageData(frame,0,0);
  return canvas.toDataURL('image/png');
 },8);
}
// Where the original shirt meets the sides of a bare throat, head segmentation
// can pick up isolated shirt or backdrop pixels. Follow the continuous skin
// from the middle of each row, using that wearer's own skin colour.
function trimNeckFringe(frame,skin,head,figure){
 const {width:w,height:h,data}=frame,box=figure.headBox,j=figure.landmarks;
 if(!box||!j)return;
 const mouth=(j[9].y+j[10].y)*h/2,eye=(j[2].y+j[5].y)*h/2;
 const cx=Math.round((j[9].x+j[10].x)*w/2),radius=Math.ceil(box.width*w*.55);
 const depth=mouth-eye;
 for(let y=Math.max(0,Math.ceil(mouth+depth*.45));y<Math.min(h,mouth+depth*1.32);y++){
  const k=4*(y*w+cx),warmth=data[k]-data[k+2];
  // The row must start inside exposed skin. A mask, beard or raised
  // garment at the centre is part of the original face and stays intact.
  if(skin.data[k+3]<200||warmth<20||data[k]-data[k+1]<7)continue;
  for(const step of [-1,1]){
   let coverage=1;
   for(let d=1;d<=radius;d++){
    const x=cx+d*step;
    if(x<0||x>=w)break;
    const i=4*(y*w+x);
    coverage=Math.min(coverage,Math.max(0,((data[i]-data[i+2])/warmth-.28)/.36));
    if(coverage>=1)continue;
    for(const layer of [skin,head])layer.data[i+3]=Math.min(layer.data[i+3],Math.round(255*coverage));
   }
  }
 }
}
async function restoreFigure(src,figure,neutralRegistration,angle){
 const [photo,mask]=await Promise.all([loadBitmap(src),loadBitmap(figure.mask)]);
 const w=mask.width,h=mask.height,canvas=surface(w,h),skin=surface(w,h),head=surface(w,h);
 const ctx=canvas.getContext('2d',{willReadFrequently:true}),sk=skin.getContext('2d',{willReadFrequently:true});
 const {x,y,width,height}=figure.crop;
 ctx.drawImage(photo,x,y,width,height,0,0,w,h);
 const full=ctx.getImageData(0,0,w,h),exposed=new ImageData(new Uint8ClampedArray(full.data),w,h),face=new ImageData(new Uint8ClampedArray(full.data),w,h);
 sk.drawImage(mask,0,0);const alpha=sk.getImageData(0,0,w,h).data;
 for(let i=0;i<alpha.length;i+=4){
  const limit=full.data[i+3];
  full.data[i+3]=Math.min(limit,alpha[i]);
  exposed.data[i+3]=Math.min(limit,alpha[i+1]);
  face.data[i+3]=Math.min(limit,alpha[i+2]);
 }
 const jawCorrection=figure.profileCutout?null:cleanJawEdges(full,exposed,face,figure.headBox,figure.revision>=4,
  angle==='side'&&!neutralRegistration?figure.facing:null);
 let fitBounds;
 if(angle==='front'&&!neutralRegistration&&figure.headBox){
  // Matte cleanup below the jaw must not move the eyes relative to a hat
  // or change the scale of an outfit fitted to this registration.
  const b=figure.headBox;
  fitBounds=measuredHeadBounds(face,{x:b.x*w,y:b.y*h,w:b.width*w,h:b.height*h});
  trimNeckFringe(full,exposed,face,figure);
 }
 if(neutralRegistration&&angle==='side'&&figure.headBox)
  roundProfileJaw(full,profileHead(figure,{x:0,y:0,width:w,height:h}),figure.facing,[full,exposed,face]);
 if(neutralRegistration)cleanRegistrationScalp(full,h,[full,exposed,face]);
 ctx.putImageData(full,0,0);sk.putImageData(exposed,0,0);head.getContext('2d').putImageData(face,0,0);
 return {canvas,skin,head,fitBounds,jawCorrection,neutralRegistration,sourceImage:photo,landmarks:figure.landmarks,headBox:figure.headBox,crop:figure.crop,facing:figure.facing,feet:figure.feet,maskSource:figure.maskSource};
}

// The saved mattes contain opacity only. Undo the original studio backdrop's
// colour at the actual outline when reconstructing an older or a new figure.
function cleanJawEdges(full,skin,head,box,protectProfile,originalFacing){
 if(!box)return;
 const {width:w,height:h,data}=full,source=new Uint8ClampedArray(data);
 const y0=Math.max(1,Math.floor((box.y+box.height*.40)*h)),y1=Math.min(h-1,Math.ceil((box.y+box.height*1.48)*h));
 const x0=Math.max(1,Math.floor((box.x-box.width*.26)*w)),x1=Math.min(w-1,Math.ceil((box.x+box.width*1.26)*w));
 const span=x1-x0,rows=y1-y0;
 if(span<4||rows<4)return;
 const outside=new Uint8Array(span*rows),queue=[],bg=[];
 for(let y=y0;y<y1;y++){
  const l=y*w*4,r=l+(w-1)*4;
  if([0,1,2].some(c=>Math.abs(source[l+c]-source[r+c])>20))return;
  bg.push([0,1,2].map(c=>(source[l+c]+source[r+c])/2));
 }
 const visit=(x,y)=>{
  if(x<0||x>=span||y<0||y>=rows)return;
  const j=y*span+x;if(outside[j])return;
  const k=4*((y0+y)*w+x0+x);
  // A black face mask can be the same colour as a charcoal backdrop.
  // Respect the head segmentation in that case instead of keying it out.
  if(protectProfile&&head.data[k+3]>220&&Math.max(...bg[y])<112)return;
  if(source[k+3]>20&&bg[y].some((v,c)=>Math.abs(source[k+c]-v)>10))return;
  outside[j]=1;queue.push(j);
 };
 for(let y=0;y<rows;y++){visit(0,y);visit(span-1,y);}
 for(let n=0;n<queue.length;n++){
  const j=queue[n],x=j%span,y=Math.floor(j/span);
  visit(x-1,y);visit(x+1,y);visit(x,y-1);visit(x,y+1);
 }
 const reach=Math.max(2,Math.min(5,Math.round(box.width*w*.028)));
 for(let y=reach;y<rows-reach;y++)for(let x=reach;x<span-reach;x++){
  const j=y*span+x,k=4*((y0+y)*w+x0+x);
  if(!source[k+3])continue;
  if(outside[j]){for(const img of [full,skin,head])img.data[k+3]=0;continue;}
  let dx=0,dy=0;
  for(let b=-reach;b<=reach;b++)for(let a=-reach;a<=reach;a++){
   if(a*a+b*b<=reach*reach&&outside[j+b*span+a]){dx-=a;dy-=b;}
  }
  const length=Math.hypot(dx,dy);if(!length)continue;
  const ix=x+Math.round(dx/length*reach),iy=y+Math.round(dy/length*reach),q=4*((iy+y0)*w+ix+x0);
  const fg=bg[y].map((v,c)=>source[q+c]-v),v=bg[y].map((b,c)=>source[k+c]-b);
  const den=fg.reduce((s,f)=>s+f*f,0);if(den<1200)continue;
  const opacity=Math.max(0,Math.min(1,v.reduce((s,e,c)=>s+e*fg[c],0)/den));
  if(opacity>.97||Math.hypot(...v.map((e,c)=>e-opacity*fg[c]))>20)continue;
  for(const img of [full,skin,head]){
   const d=img.data;d[k+3]=Math.min(d[k+3],Math.round(opacity*255));
   for(let c=0;c<3;c++)d[k+c]=bg[y][c]+v[c]/Math.max(opacity,.03);
  }
 }
 if(originalFacing){
  const face={x:box.x*w,y:box.y*h,w:box.width*w,h:box.height*h};
  return photoJawCorrection(full,face,originalFacing,source);
 }
}
export async function registeredPerson(model,angle){
 if(!model)throw Error('나에서 전신 사진을 등록해 주세요.');
 if(angle==='front'||!model.views?.[angle])await linkGeneratedViews(model).catch(()=>false);
 const src=bodySource(model,angle),selection=selectionKey(sourceBox(model,angle));
 const figure=await registeredFigure(model,angle);
 if(bodySource(model,angle)!==src||selectionKey(sourceBox(model,angle))!==selection)return registeredPerson(model,angle);
 if(!decoded.has(figure))decoded.set(figure,restoreFigure(src,figure,neutralView(model,angle),angle).catch(e=>{decoded.delete(figure);throw e;}));
 return decoded.get(figure);
}
export async function personalOutfitPhoto(model,angle,items){
 const person=await registeredPerson(model,angle);
 let cache=renders.get(person);if(!cache){cache=new Map();renders.set(person,cache);}
 const key=JSON.stringify([angle,items.map(i=>[i.id,i.cat,i.kind,i.name,i.revision||0,i.img,i.photos?.map(p=>[p.role,p.src])])]);
 return cached(cache,key,async()=>{
  const {dressPerson}=await import('./personal/posed-garments.js');
  const outfit=await dressPerson(person,items,angle,angle==='front'?generatedLimbs(model):'');
  // Keep the individual's aspect ratio and original camera resolution.
  // The stage fits it to height; wide shoulders or an extended arm do not
  // force a smaller figure inside a fixed-width mannequin image.
  return fittedPhotoPNG(outfit,person);
 },8);
}
