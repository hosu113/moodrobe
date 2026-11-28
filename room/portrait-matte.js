// Fitting sheets use one contrasting screen color across all three panels.
import {cached,loadBitmap,surface} from './photo-cutout.js';

const legacyCache=new Map();
const thumbnailCache=new Map();
const clamp=value=>Math.min(1,Math.max(0,value));
const dominance=(r,g,b,key)=>key==='green'?g-Math.max(r,b):Math.min(r,b)-g;

export function screenVotes(image){
 const scores={green:0,magenta:0};
 for(let i=0;i<image.data.length;i+=4){
  const [r,g,b]=image.data.subarray(i,i+3);
  for(const key of ['green','magenta'])scores[key]+=Math.max(0,dominance(r,g,b,key)-28);
 }
 return scores;
}

function clearScreen(data,key){
 const color=key==='green'?[0,255,0]:[255,0,255];
 let removed=0;
 for(let i=0;i<data.length;i+=4){
  const strength=dominance(data[i],data[i+1],data[i+2],key);
  if(strength<24)continue;
  // Undo the screen color mixed into antialiased hair and garment edges.
  const alpha=1-clamp((strength-24)/184);
  if(alpha<.08||strength>128){data[i+3]=0;removed++;continue;}
  for(let c=0;c<3;c++)data[i+c]=(data[i+c]-(1-alpha)*color[c])/alpha;
  data[i+3]=Math.round(data[i+3]*alpha);
 }
 return removed;
}

function sampleSide(data,w,y,right){
 const rgb=[[],[],[]];
 for(let j=1;j<=7;j++){
  const offset=Math.min(w-1,Math.round(j*w*.003)),x=right?w-1-offset:offset;
  const i=(y*w+x)*4;
  for(let c=0;c<3;c++)rgb[c].push(data[i+c]);
 }
 return rgb.map(values=>values.sort((a,b)=>a-b)[3]);
}

function clearOldStudio(data,w,h){
 // Old renders used a charcoal studio with different brightness on the wall and floor.
 // Estimate its color separately on every row, and only follow it inward from the frame.
 const mask=new Uint8Array(w*h),queue=new Int32Array(w*h);
 let compatible=0;
 for(let y=0;y<h;y++){
  const left=sampleSide(data,w,y,false),right=sampleSide(data,w,y,true);
  for(const color of [left,right]){
   if(Math.max(...color)<90&&Math.max(...color)-Math.min(...color)<26)compatible++;
  }
  for(let x=0;x<w;x++){
   const p=y*w+x,i=p*4,t=x/(w-1);
   let above=0,below=0;
   for(let c=0;c<3;c++){
    const delta=data[i+c]-(left[c]*(1-t)+right[c]*t);
    above=Math.max(above,delta);below=Math.max(below,-delta);
   }
   if(above<=(y>h*.93?30:15)&&below<=17)mask[p]=1;
  }
 }
 if(compatible<1.8*h)return false;
 let tail=0,head=0;
 const put=p=>{if(mask[p]===1){mask[p]=2;queue[tail++]=p;}};
 for(let x=0;x<w;x++){put(x);put((h-1)*w+x);}
 for(let y=0;y<h;y++){put(y*w);put(y*w+w-1);}
 while(head<tail){
  const p=queue[head++],x=p%w;
  if(x>0)put(p-1);if(x<w-1)put(p+1);if(p>=w)put(p-w);if(p+w<w*h)put(p+w);
 }
 if(tail<w*h*.2||tail>w*h*.95)return false;
 // Reflections on the studio floor sometimes survive the color match as small islands.
 let largest=0,person;
 for(let seed=0;seed<mask.length;seed++){
  if(mask[seed]>=2)continue;
  head=0;tail=1;queue[0]=seed;mask[seed]=3;
  const mark=p=>{if(mask[p]<2){mask[p]=3;queue[tail++]=p;}};
  while(head<tail){
   const p=queue[head++],x=p%w;
   if(x>0)mark(p-1);if(x<w-1)mark(p+1);if(p>=w)mark(p-w);if(p+w<w*h)mark(p+w);
  }
  if(tail>largest){largest=tail;person=queue.slice(0,tail);}
 }
 if(!person||largest<w*h*.045)return false;
 mask.fill(0);for(const p of person)mask[p]=1;
 for(let p=0;p<mask.length;p++){
  const k=p*4+3;
  if(!mask[p])data[k]=0;
  else if(p>=w&&p<mask.length-w&&p%w>0&&p%w<w-1)
   data[k]*=.24+.19*(mask[p-1]+mask[p+1]+mask[p-w]+mask[p+w]);
 }
 return true;
}

function portraitBounds(data,w,h){
 let left=w,top=h,right=-1,bottom=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(data[(y*w+x)*4+3]<96)continue;
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 return right<=left||bottom<=top?null:{x:left,y:top,w:right-left+1,h:bottom-top+1};
}

function framePortrait(source,box,width,height,type='image/webp'){
 const out=surface(width,height);
 const scale=Math.min(height*.95/box.h,width*.96/box.w);
 const w=box.w*scale,h=box.h*scale;
 out.getContext('2d').drawImage(source,box.x,box.y,box.w,box.h,(width-w)/2,height*.975-h,w,h);
 return out.toDataURL(type,.94);
}

export function preparePortrait(canvas,key){
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d',{willReadFrequently:true});
 const pixels=ctx.getImageData(0,0,w,h),data=pixels.data;
 let clear=0;
 for(let i=3;i<data.length;i+=4)if(data[i]<16)clear++;
 if(clear<w*h*.05){
  if(!key){if(!clearOldStudio(data,w,h))return null;}
  else if(clearScreen(data,key)<w*h*.16){
   // Some outputs can arrive with a neutral studio even when a key was requested.
   data.set(ctx.getImageData(0,0,w,h).data);
   if(!clearOldStudio(data,w,h))return null;
  }
 }
 const box=portraitBounds(data,w,h);
 if(!box||box.h-1<h*.45)return null;
 ctx.putImageData(pixels,0,0);
 return framePortrait(canvas,box,w,h);
}

// Every portrait card shares one thumbnail coordinate system. Archive records
// keep their original high-resolution images for the fitting room and export.
export function cardPortrait(image,studio,anchor){
 const key=(studio?'studio:':'photo:')+image.src+(anchor?anchor.src:'');
 return cached(thumbnailCache,key,()=>{
  const scale=Math.min(1,540/Math.max(image.naturalWidth,image.naturalHeight));
  const w=Math.max(1,Math.round(image.naturalWidth*scale)),h=Math.max(1,Math.round(image.naturalHeight*scale));
  const canvas=surface(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,w,h);
  if(anchor){
   const base=surface(w,h),bc=base.getContext('2d',{willReadFrequently:true});bc.drawImage(anchor,0,0,w,h);
   const box=portraitBounds(bc.getImageData(0,0,w,h).data,w,h)||{x:0,y:0,w,h};
   // Place the complete dressed image relative to the original's fixed bounds.
   // A wide coat can extend beyond those bounds without changing head size.
   const out=surface(216,288),k=Math.min(288*.95/box.h,216*.96/box.w);
   out.getContext('2d').drawImage(canvas,(216-box.w*k)/2-box.x*k,288*.975-(box.y+box.h)*k,w*k,h*k);
   return out.toDataURL('image/png');
  }
  const pixels=ctx.getImageData(0,0,w,h),data=pixels.data;
  let transparent=0;
  for(let i=3;i<data.length;i+=4)if(data[i]<16)transparent++;
  const hasAlpha=transparent>w*h*.03;
  const cleared=!hasAlpha&&studio&&w>1&&h>1&&clearOldStudio(data,w,h);
  if(cleared)ctx.putImageData(pixels,0,0);
  const box=(hasAlpha||cleared)&&portraitBounds(data,w,h);
  return framePortrait(canvas,box||{x:0,y:0,w,h},216,288);
 },32);
}

export function legacyPortrait(src){
 return cached(legacyCache,src,async()=>{
  const image=await loadBitmap(src);
  // Previously generated panels were 512 by 1024. Other sizes may be personal photos.
  if(image.width!==512||image.height!==1024)return src;
  const c=surface(image.width,image.height);c.getContext('2d').drawImage(image,0,0);
  return preparePortrait(c,null)||src;
 },8);
}
