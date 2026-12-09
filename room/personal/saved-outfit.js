import {cached,loadBitmap,surface} from '../photo-cutout.js';
import {registerSavedFace,savedBody} from '../saved-neck.js';
import {eraseSavedCap,measure,photographedHead} from './posed-garments.js';
import {neckBase,joinNeck} from './standing-neck.js';
import {drawFittingHead} from './registration-neck.js';
import {isBallCap} from './cap-textures.js';
import {fittedPhotoPNG} from './profile-jaw.js';
import {isKnitHat} from '../headwear.js';

const profiles=new WeakMap();
function measured(person){
 let entry=profiles.get(person);
 if(!entry){entry={pose:measure(person),images:new Map()};profiles.set(person,entry);}
 return entry;
}

// Saved images include skin filled between the original neck and the collar.
// Trace that exposed skin from the background inward, stopping at the fabric.
function exposedThroat(frame,old,neck,facing,pose){
 const {width:w,height:h,data}=frame,edge=new Uint8Array(w*h).fill(255);
 if(!neck.frontEdge||!old.tones.length)return edge;
 const median=[0,1,2].map(c=>old.tones.map(t=>t.rgb[c]).sort((a,b)=>a-b)[Math.floor(old.tones.length/2)]);
 const step=facing==='right'?-1:1;
 for(let y=0;y<h;y++)for(let x=step===1?0:w-1;x>=0&&x<w;x+=step){
  const coverage=neck.frontEdge(neck.x+x,neck.y+y);
  if(coverage>=1)break;
  const p=y*w+x,k=4*p;
  if(!data[k+3])continue;
  const px=neck.x+x,py=neck.y+y;
  if(!pose.raw[(py*pose.w+px)*4+3]||!old.coverage(px,py))break;
  if(data[k]-data[k+1]<5||data[k]-data[k+2]<11||median.some((v,c)=>Math.abs(data[k+c]-v)>48))break;
  edge[p]=Math.round(coverage*255);
 }
 return edge;
}

function replaceHeadPixels(ctx,pad,{w,h,face},before,after){
 const height=Math.min(h,Math.ceil(face.y+face.h));
 const pixels=layer=>layer.getContext('2d').getImageData(0,0,w,height).data;
 const old=pixels(before),next=pixels(after),frame=ctx.getImageData(pad,0,w,height);
 for(let i=0;i<old.length;i+=4){
  if(old[i]!==next[i]||old[i+1]!==next[i+1]||old[i+2]!==next[i+2]||old[i+3]!==next[i+3])
   frame.data.set(next.subarray(i,i+4),i);
 }
 ctx.putImageData(frame,pad,0);
}

// Aligned saves already contain their final clothes and camera crop.
// Replace only pixels changed by the new fit in the photographed head layer.
export function refitArchivedHat(person,src,angle,hat,subject,revision=0){
 const {pose,images}=measured(person),{w,h}=pose;
 return cached(images,JSON.stringify(['studio-hat',src,angle,hat.id,revision]),async()=>{
  const image=await loadBitmap(src),pad=(image.width-w)/2;
  if(image.height!==h||pad<0||!Number.isInteger(pad))return composePersonalFit(person,src,angle,hat,subject);
  const oldFit=revision===2&&person.fitStudioHat?(ctx,id)=>person.fitStudioHat(ctx,id,revision):null;
  const priorFit=!person.fitStudioHat&&(revision===1||angle==='back'&&isBallCap(hat))?'pre92':true;
  const [before,after]=await Promise.all([
   photographedHead({...person,fitStudioHat:oldFit},pose,angle,hat,priorFit),photographedHead(person,pose,angle,hat)
  ]);
  const canvas=surface(image.width,h),ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0);
  replaceHeadPixels(ctx,pad,pose,before,after);
  return fittedPhotoPNG(canvas,person);
 },8);
}

// Version 72 already stored these photos on the registered figure's pixel
// grid. Keep the clothes in place, including any custom AI-generated fabric.
export async function refitAlignedProfile(person,src,hat,subject,revision){
 const {pose,images}=measured(person),{face,w,h}=pose;
 return cached(images,JSON.stringify(['profile',src,revision,hat?.id,hat?.revision,hat?.img]),async()=>{
  const photo=await loadBitmap(src),pad=(photo.width-w)/2;
  if(photo.height!==h||pad<0||!Number.isInteger(pad))return composePersonalFit(person,src,'side',hat,subject);
  const canvas=surface(photo.width,h),ctx=canvas.getContext('2d');
  ctx.drawImage(photo,0,0);
  const old=revision<3&&neckBase(person,pose,'side',revision),neck=old&&neckBase(person,pose,'side');
  if(old&&neck){
   const {x,y,canvas:layer}=neck,bw=layer.width,bh=layer.height;
   const frame=ctx.getImageData(x+pad,y,bw,bh),d=frame.data;
   const edge=exposedThroat(frame,old,neck,person.facing,pose);
   const was=old.canvas.getContext('2d').getImageData(0,0,bw,bh).data;
   const now=layer.getContext('2d').getImageData(0,0,bw,bh).data;
   for(let i=0;i<d.length;i+=4){
    if(edge[i/4]<255){d[i+3]=d[i+3]*edge[i/4]/255;continue;}
    const a=d[i+3]/255,oldAlpha=was[i+3]/255,newAlpha=now[i+3]/255;
    if(!newAlpha&&!oldAlpha)continue;
    if(oldAlpha===newAlpha&&was[i]===now[i]&&was[i+1]===now[i+1]&&was[i+2]===now[i+2])continue;
    // Recover the fraction visible behind the collar from source-over alpha.
    // For an opaque base, match its recorded colour to protect opaque fabric.
    const error=Math.max(Math.abs(d[i]-was[i]),Math.abs(d[i+1]-was[i+1]),Math.abs(d[i+2]-was[i+2]));
    const through=oldAlpha<.99?Math.min(1,(1-a)/(1-oldAlpha)):
     Math.max(0,Math.min(1-error/160,(64-error)/36));
    if(through<=0)continue;
    const alpha=Math.min(1,Math.max(0,a+through*(newAlpha-oldAlpha)));
    if(alpha)for(let c=0;c<3;c++)d[i+c]=(d[i+c]*a+through*(now[i+c]*newAlpha-was[i+c]*oldAlpha))/alpha;
    d[i+3]=alpha*255;
   }
   ctx.putImageData(frame,x+pad,y);
  }
  if(revision<5&&isKnitHat(hat)){
   const priorFit=revision===4?'pre99':true;
   const [before,after]=await Promise.all([photographedHead(person,pose,'side',hat,priorFit),photographedHead(person,pose,'side',hat)]);
   replaceHeadPixels(ctx,pad,pose,before,after);
  }
  if(revision===1&&hat&&(hat.id==='g25'||isBallCap(hat))){
   const head=await photographedHead(person,pose,'side',hat);
   const bottom=Math.min(h,Math.ceil(face.y+face.h*.66));
   const left=Math.max(0,Math.floor(pad+face.x-face.w*.70)),right=Math.min(canvas.width,Math.ceil(pad+face.x+face.w*1.70));
   ctx.clearRect(left,0,right-left,bottom);
   ctx.drawImage(head,0,0,w,bottom,pad,0,w,bottom);
  }
  return fittedPhotoPNG(canvas,person);
 },8);
}

// Aligned archive photos already use the registered person's pixel grid.
// Replace the old crown and brim on that grid without resampling the outfit.
export async function refitSavedCap(person,src,angle,hat,subject){
 const {pose,images}=measured(person);
 return cached(images,JSON.stringify(['cap',src,angle,hat.id,hat.revision,hat.img]),async()=>{
  const image=await loadBitmap(src),pad=(image.width-pose.w)/2;
  if(image.height!==pose.h||pad<0||!Number.isInteger(pad))return composePersonalFit(person,src,angle,hat,subject);
  const canvas=surface(image.width,image.height),ctx=canvas.getContext('2d'),f=pose.face;
  ctx.drawImage(image,0,0);
  await eraseSavedCap(ctx,pad,person,pose,angle,hat);
  if(angle==='side')clearProfileSpill(ctx,pad,person,pose);
  const head=await photographedHead(person,pose,angle,hat),bottom=Math.min(pose.h,Math.ceil(f.y+f.h));
  ctx.drawImage(head,0,0,pose.w,bottom,pad,0,pose.w,bottom);
  return fittedPhotoPNG(canvas,person);
 },8);
}
// A generated hood can rise behind the ear. In front of the face, only
// the registered silhouette may occupy the space between brow and chin.
export function clearProfileSpill(ctx,pad,person,pose){
 const {face,pts,w,raw}=pose;
 const ear=(pts[7].x+pts[8].x)/2;
 const right=Math.abs(pts[0].x-ear)>face.w*.13?pts[0].x>ear:person.facing==='right';
 const middle=Math.round(face.x+face.w*.5)+pad;
 const x0=right?middle:0,x1=right?ctx.canvas.width:middle;
 const y0=Math.max(0,Math.floor(face.y+face.h*.32)),y1=Math.min(pose.h,Math.ceil(face.y+face.h));
 if(y1<=y0||x1<=x0)return;
 const frame=ctx.getImageData(x0,y0,x1-x0,y1-y0);
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
  const col=x-pad,k=4*((y-y0)*frame.width+x-x0)+3;
  const silhouette=col>=0&&col<w?raw[(y*w+col)*4+3]:0;
  frame.data[k]=Math.min(frame.data[k],silhouette);
 }
 ctx.putImageData(frame,x0,y0);
}
function anchorFor(person,pose,angle){
 const {face,w,h,raw}=pose;
 let floor=h-1;
 for(;floor>h*.65;floor--){
  let count=0;
  for(let x=0;x<w;x++)if(raw[(floor*w+x)*4+3]>150)count++;
  if(count>3)break;
 }
 const anchor=[face.x+face.w*.5,face.y+face.h-1,floor];
 return {image:person.head,box:[0,0,w,h],anchor,top:face.y};
}

// Move the garment photograph to the upload's coordinate system. The head
// remains at its original size on an integer grid, including a photographed mask.
export async function composePersonalFit(person,src,angle,hat,subject){
 const entry=measured(person);
 const key=JSON.stringify([src,angle,hat?.id,hat?.revision,hat?.img]);
 return cached(entry.images,key,async()=>{
  const {pose}=entry,{w,h}=pose;
  const ref=anchorFor(person,pose,angle),[cx,jaw,floor]=ref.anchor;
  const [scan,head]=await Promise.all([subject(src,angle),photographedHead(person,pose,angle,hat)]);
  const registered=registerSavedFace(scan,ref,angle),torso=savedBody(registered,angle);
  const scale=(floor-jaw)/(scan.bottom-registered.jaw);
  if(!Number.isFinite(scale)||scale<=0)throw Error('저장한 착장의 목선과 발끝을 찾을 수 없어요.');
  const pad=Math.ceil(Math.max(0,(registered.cx-scan.left)*scale-cx,cx+(scan.right-registered.cx)*scale-w))+3;
  const canvas=surface(w+2*pad,h),ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';ctx.translate(pad,0);
  const neck=neckBase(person,pose,angle);
  if(neck)ctx.drawImage(neck.canvas,neck.x,neck.y);
  ctx.drawImage(torso.image,cx-registered.cx*scale,jaw-registered.jaw*scale,torso.image.width*scale,torso.image.height*scale);
  joinNeck(ctx,pad,pose,neck);
  if(angle==='side')clearProfileSpill(ctx,pad,person,pose);
  // Paint last so neither the generated face nor the edge of its collar
  // can tint the eyes, fringe, mask, ears or chin of the registered head.
  drawFittingHead(ctx,head,neck);
  return fittedPhotoPNG(canvas,person);
 },8);
}
