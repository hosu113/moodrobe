// Width and horizontal offset use the head at the temples. Height and vertical
// offset use crown-to-jaw depth so a shaved head or a ponytail fits independently.
export function hatBox(part,[cx,brow,width,depth]){
 const [left,w,top,h]=part.placement;
 return [cx+left*width,brow+top*depth,w*width,h*depth];
}

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function hemAt(hem,u){
 const pos=clamp(u,0,1)*(hem.length-1),i=Math.min(hem.length-2,Math.floor(pos));
 return hem[i]+(hem[i+1]-hem[i])*(pos-i);
}
// The frontal cap was photographed with the visor tipped up. Project its
// front edge down toward the brow, keeping the button, crown and both
// attachment points on the temples in place.
const fittedCaps=new WeakMap();
export function seatedCap(photo,part){
 if(part?.file!=='fitted-hat-g25-front')return {photo,part};
 if(fittedCaps.has(photo))return fittedCaps.get(photo);
 const canvas=document.createElement('canvas'),w=canvas.width=photo.width,h=canvas.height=photo.height;
 const ctx=canvas.getContext('2d');
 const hem=part.hem.map(v=>v+Math.max(0,.965-v)*.53);
 for(let x=0;x<w;x++){
  const u=(x+.5)/w,edge=h*hemAt(part.hem,u),drop=h*hemAt(hem,u)-edge;
  const pivot=Math.round(h*.32),bottom=Math.min(h,Math.ceil(edge)+2);
  ctx.drawImage(photo,x,0,1,pivot,x,0,1,pivot);
  ctx.drawImage(photo,x,pivot,1,bottom-pivot,x,pivot,1,bottom-pivot+drop);
  if(bottom<h)ctx.drawImage(photo,x,bottom,1,h-bottom,x,bottom+drop,1,h-bottom);
 }
 const result={photo:canvas,part:{...part,hem}};fittedCaps.set(photo,result);return result;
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

function shadeHair(ctx,part,[x,y,w,h],angle){
 const reach=h*(angle==='back'?.055:.13),hem=part.hem;
 ctx.save();
 ctx.globalCompositeOperation='source-atop';
 ctx.fillStyle='rgba(24,18,17,.075)';
 for(let layer=1;layer<=6;layer++){
  ctx.beginPath();
  for(let i=0;i<hem.length;i++){
   const u=i/(hem.length-1);
   ctx[i?'lineTo':'moveTo'](x+u*w,y+hem[i]*h-1);
  }
  for(let i=hem.length-1;i>=0;i--){
   const u=i/(hem.length-1),taper=Math.min(1,u*8,(1-u)*8);
   ctx.lineTo(x+u*w,y+hem[i]*h+reach*layer/6*taper);
  }
  ctx.closePath();ctx.fill();
 }
 ctx.restore();
}
export function wearHat(ctx,photo,part,box,angle){
 const [x,y,w,h]=box,edge=part.crown;
 shadeHair(ctx,part,box,angle);
 // Tuck the loose crown inside the hat. Keep hair under the brim and in
 // the rear strap opening.
 ctx.save();
 ctx.translate(x,y);
 ctx.scale(w,h);
 ctx.beginPath();
 ctx.moveTo(-.35,-1);
 // Compress the loose hair at either temple until it meets the lower rim.
 // A horizontal cut across the bare head leaves a ledge behind a fitted cap.
 ctx.lineTo(-.35,1.2);
 ctx.bezierCurveTo(-.10,1.16,.015,1.02,.042,.86);
 ctx.lineTo(.042,edge[0][1]);
 for(const [u,v] of edge)ctx.lineTo(u,v);
 ctx.lineTo(.958,edge[edge.length-1][1]);
 ctx.lineTo(.958,.86);
 ctx.bezierCurveTo(.985,1.02,1.10,1.16,1.35,1.2);
 ctx.lineTo(1.35,-1);
 ctx.closePath();
 ctx.clip();
 ctx.clearRect(-.36,-1.01,1.72,2.23);
 ctx.restore();
 ctx.drawImage(photo,x,y,w,h);
}
