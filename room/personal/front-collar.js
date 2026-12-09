import {surface} from '../photo-cutout.js';

const crew=new Set(['sweatshirt','crewknit','knit','cable','tee']);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function falloff(distance,radius){
 const t=clamp(1-Math.abs(distance)/radius,0,1);
 return t*t*(3-2*t);
}

// The input is the studio's transparent, fully dressed garment layer. Its
// back collar tips can stand outside the wearer's neck even when its
// shoulders fit. Register those tips and the inner crewneck independently.
export function fitFrontCollar(body,neck,garment,top,pose,{cx,jaw,xScale,yScale,sourceX}){
 const jacket=garment?.cat==='아우터',round=crew.has(top?.kind);
 if(!jacket&&!round)return body;
 const {left,right}=neck.throat;
 const width=(right-left)/xScale,sourceJaw=211;
 if(width<12)return body;
 const x0=Math.max(0,Math.floor(sourceX-width*1.55)),x1=Math.min(body.width,Math.ceil(sourceX+width*1.55));
 const y0=Math.max(0,Math.floor(sourceJaw-width*.82)),y1=Math.min(body.height,Math.ceil(sourceJaw+width*2));
 const w=x1-x0,h=y1-y0;
 if(w<3||h<3)return body;
 const patch=body.getContext('2d').getImageData(x0,y0,w,h),rgba=patch.data;
 function edge(x){
  if(x<x0||x>=x1)return Infinity;
  for(let y=0;y<h-2;y++){
   const i=(y*w+x-x0)*4+3;
   if(rgba[i]>=150&&rgba[i+w*4]>=180&&rgba[i+2*w*4]>=180)return y0+y;
  }
  return Infinity;
 }
 const centerY=edge(sourceX);
 if(!Number.isFinite(centerY))return body;
 const center=(left+right)/2,span=right-left;
 const chestY=clamp(Math.round(pose.origin.y),0,pose.h-1);
 const grayFloor=Math.min(95,pose.raw[4*(chestY*pose.w+Math.round(center))+1]*.55);
 // Sample the middle and both sides of the reference crewneck. One
 // continuous warp keeps the ribbing intact between the three anchors.
 function referenceY(px,fallback){
  const heights=[];
  for(const delta of [-2,0,2]){
   const col=Math.round(px)+delta;
   if(col<0||col>=pose.w)continue;
   let run=0;
   for(let y=Math.max(0,Math.floor(neck.joinY-span*.15));y<Math.min(pose.h,pose.origin.y);y++){
    const k=4*(y*pose.w+col),d=pose.raw;
    run=d[k+3]>190&&d[k+1]>=grayFloor&&(d[k]-d[k+2])/Math.max(1,d[k])<neck.throat.chroma*.48?run+1:0;
    if(run===3){heights.push(y-2);break;}
   }
  }
  return heights.length===3?heights.sort((a,b)=>a-b)[1]:fallback;
 }
 const referenceMiddle=referenceY(center,neck.crewY);
 const targetCrew=sourceJaw+(referenceMiddle-jaw)/yScale;
 const lift=round?clamp(centerY-targetCrew,-width*.14,width*.30):0;
 const liftAt=(x,y)=>lift*falloff(x-sourceX,width*1.32)*falloff(y-(centerY-lift),width);
 const tips=[];
 for(const sign of [-1,1]){
  let tipX=sourceX,tipY=Infinity;
  for(let step=Math.ceil(width*.25);step<=width*.95;step++){
   const x=sourceX+sign*step,y=Math.max(edge(x-1),edge(x),edge(x+1));
   if(y<tipY){tipY=y;tipX=x;}
  }
  if(centerY-tipY<width*.14||Math.abs(tipX-sourceX)>width*.90)continue;
  // The photographed neck is already flaring at the two high points of
  // its crewneck. Measuring at the narrow throat instead puts the garment
  // corners too far inward, making a square shelf on either side.
  let seatX=sign<0?left:right,baseY=Infinity;
  for(let step=Math.ceil(span*.4);step<=span*.92;step++){
   const x=center+sign*step,y=referenceY(x,Infinity);
   if(y<baseY){baseY=y;seatX=x;}
  }
  if(!Number.isFinite(baseY))continue;
  const target=sourceX+(seatX-sign*span*(jacket?.05:0)-cx)/xScale;
  const shift=clamp(target-tipX,-width*.21,width*.21);
  const seatY=sourceJaw+(baseY-(jacket?span*.055:0)-jaw)/yScale;
  const move=clamp(tipY-seatY,-width*.20,width*.20);
  const x=tipX+shift,y=tipY-move;
  tips.push({x,y,shift,dy:move-liftAt(x,y)});
 }
 if(!tips.length&&Math.abs(lift)<.5)return body;
 // With an open jacket, the raised lapels and the shirt between them sit
 // at different heights. Keep the central U of the selected crewneck on
 // the reference curve independently of the lapel adjustment.
 const inner=jacket&&round&&tips.length===2;
 const profile=inner?Array.from({length:w},(_,x)=>edge(x+x0)):null;
 // Under a lapel the shirt's top edge is occluded. Continue its last
 // visible height a short way underneath so the seam has no cut-off end.
 if(inner)for(const sign of [-1,1]){
  let last=centerY;
  for(let i=sourceX-x0+sign;i>=0&&i<w;i+=sign){
   if(Math.abs(profile[i]-centerY)<width*.30)last=profile[i];
   else profile[i]=last;
  }
 }
 const probe=span*.36;
 const depthAtSide=inner?[-1,1].map(sign=>
  clamp(referenceMiddle-referenceY(center+sign*probe,referenceMiddle),0,span*.23)/yScale):[];
 const fitted=surface(body.width,body.height),ctx=fitted.getContext('2d');
 ctx.drawImage(body,0,0);
 const frame=ctx.createImageData(w,h);frame.data.set(rgba);
 // Inverse-map a bounded patch and interpolate premultiplied colour at the
 // transparent edge. Outside the neck opening the mapping is the identity.
 for(let y=1;y<h-1;y++){
  for(let x=1;x<w-1;x++){
   const nx=x+x0,ny=y+y0;
   let dx=0,dy=liftAt(nx,ny);
   for(const tip of tips){
    const weight=falloff(nx-tip.x,width*.57)*falloff(ny-tip.y,width*.85);
    dx-=tip.shift*weight;dy+=tip.dy*weight;
   }
   if(inner){
    const col=clamp(x+dx,0,w-1.001),j=Math.floor(col);
    const edgeY=profile[j]+(profile[j+1]-profile[j])*(col-j);
    const u=clamp((cx+(nx-sourceX)*xScale-center)/probe,-1.65,1.65);
    const target=targetCrew-depthAtSide[u<0?0:1]*u*u;
    const outside=Math.max(0,tips[0].x-nx,nx-tips[1].x);
    const weight=falloff(outside,width*.23)*falloff(ny-target,width*.40);
    dy+=(clamp(edgeY-target,-width*.23,width*.35)-dy)*weight;
   }
   if(Math.abs(dx)+Math.abs(dy)<.005)continue;
   const sx=clamp(x+dx,0,w-1.001),sy=clamp(y+dy,0,h-1.001);
   const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
   const k=4*(iy*w+ix),out=4*(y*w+x),below=k+4*w;
   const a=(1-fx)*(1-fy)*rgba[k+3],b=fx*(1-fy)*rgba[k+7];
   const c=(1-fx)*fy*rgba[below+3],d=fx*fy*rgba[below+7],alpha=a+b+c+d;
   frame.data[out+3]=alpha;
   for(let ch=0;ch<3;ch++)frame.data[out+ch]=alpha?
    (a*rgba[k+ch]+b*rgba[k+4+ch]+c*rgba[below+ch]+d*rgba[below+4+ch])/alpha:0;
  }
 }
 ctx.putImageData(frame,x0,y0);
 return fitted;
}
