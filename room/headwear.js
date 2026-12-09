// Width and horizontal offset use the head at the temples. Height and vertical
// offset use crown-to-jaw depth so a shaved head or a ponytail fits independently.
export function hatBox(part,[cx,brow,width,depth]){
 const [left,w,top,h]=part.placement;
 return [cx+left*width,brow+top*depth,w*width,h*depth];
}

// Keep the back band against the occiput and size the forward projection
// from the photographed forehead and nose, independently of hair volume.
export function profileCapSpan(left,right,nose,offset,scale,brow,crown){
 const width=right-left,center=(left+right)/2,rear=center+(offset+scale)*width;
 const projection=Math.min(width*.28,width*.215+Math.max(0,left-nose));
 const tip=Math.max(center+offset*width,left-projection);
 const span=rear-tip;
 if(!Number.isFinite(brow)||!crown?.length)return [tip,span];
 // Locate the seam where the visor meets the crown on this particular cap.
 // Seat that seam at the forehead; sizing from the back of the hair alone
 // can leave the dome perched behind the fringe even with a plausible bill.
 const joint=crown.find(([u,v])=>u>.10&&u<.55&&v<crown[0][1]-.13);
 if(!joint)return [tip,span];
 const forehead=Math.max(left-width*.04,Math.min(left+width*.015,brow-width*.17));
 const shift=Math.max(0,Math.min(width*.075,tip+joint[0]*span-forehead));
 return [tip-shift,span+shift];
}

export const isKnitHat=item=>item?.id==='g26'||item?.kind==='beanie'||(item?.cat==='모자'&&/비니|beanie/i.test(item.name||''));
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function hemAt(hem,u){
 const pos=clamp(u,0,1)*(hem.length-1),i=Math.min(hem.length-2,Math.floor(pos));
 return hem[i]+(hem[i+1]-hem[i])*(pos-i);
}
// Only the span above each eye constrains the brim. The band beside the
// temples can sit lower, as it does when the head is inside a real cap.
export function clearBrows(box,hem,eyes,depth){
 const [x,y,w,h]=box,margin=depth*.065;
 let top=y;
 for(const eye of eyes){
  if(eye.x+margin<x||eye.x-margin>x+w)continue;
  const lo=clamp((eye.x-margin-x)/w,0,1),hi=clamp((eye.x+margin-x)/w,0,1);
  let rim=Math.max(hemAt(hem,lo),hemAt(hem,hi));
  for(let i=Math.ceil(lo*(hem.length-1));i<=hi*(hem.length-1);i++)rim=Math.max(rim,hem[i]);
  top=Math.min(top,eye.y-depth*.075-h*rim);
 }
 return [x,top,w,h];
}
const silhouettes=new WeakMap();
export function photographedHatPart(image){
 if(silhouettes.has(image))return silhouettes.get(image);
 const {width:w,height:h}=image;
 const px=image.getContext('2d').getImageData(0,0,w,h).data,crown=[],hem=[];
 for(let i=0;i<=64;i++){
  const u=i/64,x=Math.round(u*(w-1));
  let top=0,bottom=h-1;
  while(top<h&&px[(top*w+x)*4+3]<100)top++;
  while(bottom>=top&&px[(bottom*w+x)*4+3]<100)bottom--;
  if(bottom<top)continue;
  crown.push([u,top/h]);hem.push([u,(bottom+1)/h]);
 }
 if(hem.length<2)return null;
 let j=0;
 const edge=Array.from({length:65},(_,i)=>{
  const u=i/64;
  while(j<hem.length-2&&hem[j+1][0]<u)j++;
  const [a,b]=hem.slice(j,j+2);
  return a[1]+(b[1]-a[1])*clamp((u-a[0])/(b[0]-a[0]),0,1);
 });
 const part={crown,hem:edge,placement:[-.53,1.06,-.53,.55]};
 silhouettes.set(image,part);return part;
}

export function photographedHeadwear(texture,headwear,id,angle){
 const asset=texture.hatTemplate||(texture.source==='worn-headwear'?id:'');
 let part=headwear?.[asset]?.[angle]||photographedHatPart(texture.image);
 if(part&&angle==='side'&&Number.isFinite(texture.capCenter)){
  const width=1.188;
  part={...part,placement:[-texture.capCenter*width,width,-.48,.67]};
 }
 return part;
}

function shadeHair(ctx,part,[x,y,w,h],angle,cap){
 const underBill=cap&&angle==='front',reach=h*(angle==='back'?.025:underBill?.066:.048),hem=part.hem;
 ctx.save();
 ctx.globalCompositeOperation='source-atop';
 ctx.fillStyle=underBill?'rgba(24,18,17,.065)':'rgba(24,18,17,.037)';
 for(let layer=1;layer<=3;layer++){
  ctx.beginPath();
  for(let i=0;i<hem.length;i++){
   const u=i/(hem.length-1);
   ctx[i?'lineTo':'moveTo'](x+u*w,y+hem[i]*h-1);
  }
  for(let i=hem.length-1;i>=0;i--){
   const u=i/(hem.length-1),taper=Math.min(1,u*8,(1-u)*8);
   ctx.lineTo(x+u*w,y+hem[i]*h+reach*layer/3*taper);
  }
  ctx.closePath();ctx.fill();
 }
 ctx.restore();
}
const smallerPhotos=new WeakMap();
function materialAtScale(photo,width,height){
 let current=photo;
 while(current.width>width*2&&current.height>height*2){
  let next=smallerPhotos.get(current);
  if(!next){
   next=document.createElement('canvas');
   next.width=Math.max(1,Math.round(current.width/2));
   next.height=Math.max(1,Math.round(current.height/2));
   const ctx=next.getContext('2d');ctx.imageSmoothingQuality='high';
   ctx.drawImage(current,0,0,next.width,next.height);smallerPhotos.set(current,next);
  }
  current=next;
 }
 return current;
}
export function wearHat(ctx,photo,part,box,angle,cap=false){
 const [x,y,w,h]=box;
 ctx.save();
 ctx.imageSmoothingEnabled=true;
 ctx.imageSmoothingQuality='high';
 shadeHair(ctx,part,box,angle,cap);
 ctx.drawImage(materialAtScale(photo,w,h),x,y,w,h);
 ctx.restore();
}
