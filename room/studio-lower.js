import {cached,loadBitmap,surface} from './photo-cutout.js';
import {brownDerbyUpper} from './personal/example-footwear.js';

const fitted=new Map();
const references={g19:'g22',f08:'f11'};
const W=560,sole=1416;
export const referenceFootwear=gender=>gender==='여성'?references.f08:references.g19;

function isSkin(p,i){
 return p[i]>114&&p[i+1]>78&&p[i]-p[i+1]>11&&p[i]-p[i+2]>22&&p[i+1]>p[i+2]+1;
}
function span(p,y,left,right){
 let lo=right,hi=left-1;
 for(let x=left;x<right;x++){
  if(p[4*(y*W+x)+3]<130)continue;
  lo=Math.min(lo,x);hi=x;
 }
 return {center:(lo+hi+1)/2,width:Math.max(0,hi-lo+1)};
}
function cuffRow(p,h,left,right){
 let consecutive=0;
 for(let y=0;y<h;y++){
  let count=0;
  for(let x=left;x<right&&count<4;x++){
   const i=4*(y*W+x);
   if(p[i+3]>225&&!isSkin(p,i))count++;
  }
  consecutive=count>=4?consecutive+1:0;
  if(consecutive===3)return y-2;
 }
 throw Error('신발과 발목의 경계를 찾을 수 없어요.');
}
function mountFoot(ctx,photo,src,ref,offset,sourceRange,targetRange){
 const h=photo.height;
 const [left,right]=sourceRange,[targetLeft,targetRight]=targetRange;
 const cuff=cuffRow(src,h,left,right);
 const refCuff=cuffRow(ref,h,targetLeft,targetRight);
 const ankle=Math.max(0,cuff-7);
 const from=span(src,ankle,left,right),to=span(ref,ankle,targetLeft,targetRight);
 if(!from.width||!to.width)throw Error('발목 위치를 확인할 수 없어요.');
 const aligned=surface(W,h),g=aligned.getContext('2d',{willReadFrequently:true});
 const start=Math.max(0,cuff-4);
 for(let y=start;y<h;y++){
  // Match the actual calf width at the cuff; preserve the original sole
  // width and the shoe's photographed angle toward the toes.
  const t=(y-start)/Math.max(1,h-start-1),weight=1-t*t*(3-2*t);
  const scale=1+(to.width/from.width-1)*weight;
  g.drawImage(photo,left,y,right-left,1,to.center+(left-from.center)*scale,y,(right-left)*scale,1);
 }
 const layer=g.getImageData(0,0,W,h);
 joinAtCuff(layer,ref,targetRange,cuff,refCuff);
 ctx.putImageData(layer,0,offset,targetLeft,start,targetRight-targetLeft,h-start);
}
export function joinAtCuff(layer,ref,[left,right],cuff,refCuff){
 const {data:dest,width,height}=layer,start=Math.max(0,cuff-4);
 // Follow the curved top of the sock or shoe. Above that edge the selected
 // shoe supplies no leg pixels, even for a low loafer beside a tall boot.
 for(let x=left;x<right;x++){
  let edge=cuff;
  const limit=Math.min(height-2,cuff+50);
  for(let y=start;y<limit;y++){
   const k=4*(y*width+x);
   if(dest[k+3]<110)continue;
   if(isSkin(dest,k))continue;
   const next=k+width*4;
   if(dest[next+3]>100&&!isSkin(dest,next)){edge=y;break;}
  }
  // Never copy the reference shoe back over the selected toe or its heel.
  for(let y=start;y<Math.min(edge,refCuff-3);y++){
   const k=4*(y*width+x);
   dest.set(ref.subarray(k,k+4),k);
  }
 }
}
function ranges(ankles){
 if(ankles.length===1)return [[0,W]];
 const mid=Math.round((ankles[0]+ankles[1])/2);return [[0,mid],[mid,W]];
}

// Fit every shoe to one photographed lower body for each direction. The
// low-cut reference retains the longest available view of the bare ankles.
export function studioLower(index,shoe,angle,brownLeather=false){
 return cached(fitted,shoe+'/'+angle+(brownLeather?'/brown':''),async()=>{
  const fit=index.fitted[shoe][angle],refId=references[fit.bottom];
  const ref=index.fitted[refId][angle];
  const url=id=>'/room/studio-fit/fitted-'+id+'-'+angle+'.webp';
  const [base,source]=await Promise.all([loadBitmap(url(refId)),shoe===refId?null:loadBitmap(url(shoe))]);
  const y0=ref.box[1],canvas=surface(W,sole-y0),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(base,ref.box[0],0,ref.box[2],ref.box[3]);
  if(source){
   const scanY=fit.bottom==='g19'?1200:1250,h=sole-scanY;
   const donor=surface(W,h).getContext('2d',{willReadFrequently:true});
   donor.drawImage(source,fit.box[0],fit.box[1]-scanY,fit.box[2],fit.box[3]);
   const offset=scanY-y0,targetRanges=ranges(ref.ankles);
   const pixels=ctx.getImageData(0,offset,W,h).data,sourcePixels=donor.getImageData(0,0,W,h).data;
   for(const [i,range] of ranges(fit.ankles).entries())
    mountFoot(ctx,donor.canvas,sourcePixels,pixels,offset,range,targetRanges[i]);
   if(brownLeather){
    const frame=ctx.getImageData(0,offset,W,h);
    for(const [left,right] of targetRanges)brownDerbyUpper(frame,left,right,cuffRow(frame.data,h,left,right));
    ctx.putImageData(frame,0,offset);
   }
  }
  return {image:canvas,box:[0,y0,W,sole-y0],ankles:ref.ankles,shinY:ref.shinY,bottom:ref.bottom};
 },12);
}

// Use the same ankles for an uploaded shoe. Its normal product renderer
// needs the foot boxes and joints in the coordinate system of this photo.
export async function withUploadedShoes(base,item,angle){
 const {dressFeet}=await import('./personal/fitted-footwear.js');
 const {image}=base,h=image.height,scanY=(base.bottom==='g19'?1200:1250)-base.box[1];
 const canvas=surface(W,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,0,0);
 const raw=ctx.getImageData(0,0,W,h).data,scan=raw.subarray(4*W*scanY),sides=[],feet=[];
 for(const [left,right] of ranges(base.ankles)){
  const ankleY=scanY+cuffRow(scan,h-scanY,left,right);
  const ankle=span(raw,ankleY-5,left,right),tip=span(raw,h-5,left,right);
  let lo=right,hi=left;
  for(let y=ankleY;y<h;y++){
   const row=span(raw,y,left,right);
   if(row.width){lo=Math.min(lo,row.center-row.width/2);hi=Math.max(hi,row.center+row.width/2);}
  }
  const kneeY=1053-base.box[1];
  sides.push({ankle:{x:ankle.center,y:ankleY,z:0},knee:{x:ankle.center,y:kneeY},
   heel:{x:ankle.center,y:h-1},toe:{x:tip.center,y:h-1}});
  feet.push({x:lo/W,y:ankleY/h,width:(hi-lo)/W,height:(h-ankleY)/h});
 }
 await dressFeet(ctx,{feet,facing:'left'},{w:W,h,raw,length:460,sides},item,angle,true);
 return {...base,image:canvas};
}

