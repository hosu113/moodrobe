// Repair a matte notch where the bottom of a dark profile mask meets skin.
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

// Interpolate from intact cloth and skin along the boundary. Outside the
// silhouette there is no colour sample: the background must not bleed in.
function blendJunction(rgb,opacity,anchor,freedom,width,height){
 for(let pass=0;pass<160;pass++){
  let change=0;
  for(let i=width+1;i<(height-1)*width-1;i++){
   const move=freedom[i];
   if(!move)continue;
   const left=i-1,right=i+1,up=i-width,down=i+width;
   const total=opacity[left]+opacity[right]+opacity[up]+opacity[down];
   if(!total)continue;
   for(let c=0;c<3;c++){
    const avg=(rgb[3*left+c]*opacity[left]+rgb[3*right+c]*opacity[right]+
     rgb[3*up+c]*opacity[up]+rgb[3*down+c]*opacity[down])/total;
    const k=i*3+c,delta=(avg*move+anchor[k]*(1-move)-rgb[k])*1.45;
    rgb[k]+=delta;
    change=Math.max(change,Math.abs(delta));
   }
  }
  if(change<.03)break;
 }
}

function fillJunction(frame,layers,edges,first,last,corner,step,inset,radius){
 const {width:w,data}=frame;
 const start=edges[first],end=edges[last],depth=last-first;
 const before=Math.max(first-radius,edges.findIndex(Number.isFinite));
 const slopeIn=clamp((start-edges[before])*step/Math.max(1,first-before),0,1.2);
 const slopeOut=clamp((end-edges[last-radius])*step/radius,0,1.2);
 const bounds=edges.slice(first,last+1);
 const left=Math.max(0,Math.min(...bounds)-3*inset-2),right=Math.min(w-1,Math.max(...bounds)+3*inset+2);
 const width=right-left+1,height=depth+1,count=width*height;
 const rgb=new Float32Array(count*3),opacity=new Float32Array(count);
 const anchor=new Float32Array(count*3),freedom=new Float32Array(count);
 const added=new Float32Array(count),tint=new Float32Array(count);
 for(let row=first;row<=last;row++){
  const t=(row-first)/depth,u=1-t;
  // A cubic contour matches the direction of the chin above and throat below.
  const contour=start+(end-start)*smooth(t)+step*depth*(slopeIn*t*u*u-slopeOut*t*t*u);
  const neck=row<corner?edges[corner]:edges[row];
  const inward=clamp(neck+step*(inset+2),0,w-1),ref=4*(row*w+inward);
  for(let x=left;x<=right;x++){
   const i=(row-first)*width+x-left,k=4*(row*w+x),old=data[k+3]/255;
   const cover=clamp((x-contour)*step+.5,0,1);
   const interior=row>first&&row<last&&x>left&&x<right;
   const fill=interior?cover*(1-old):0;
   added[i]=fill;opacity[i]=old+fill;
   if(!opacity[i])continue;
   // Release contaminated skin along the old horizontal and vertical matte
   // edges. Uniformly opaque dark cloth remains a fixed colour boundary.
   const r=data[k],g=data[k+1],b=data[k+2];
   const warm=r>75&&r-g>6&&r-b>6;
   const band=1-smooth(((x-neck)*step-inset)/(inset+1));
   const excessBlue=(b-g)-(data[ref+2]-data[ref+1]);
   const excessRed=(r-g)-(data[ref]-data[ref+1]);
   if(interior&&warm){
    tint[i]=smooth((Math.max(excessBlue,excessRed)-3)/8)*band*smooth((row-first)/radius);
   }
   const green=g+clamp((data[ref+1]-g)*.5,-8,10);
   // A weak skin-colour constraint lets the contact shadow fade into the
   // neck even when the cutout has no foreground samples to its left.
   const unknown=clamp((fill+old*tint[i])/opacity[i],0,1);
   const tether=.06;
   freedom[i]=unknown*(1-tether);
   const shift=Math.round(step*(row-first)*.65);
   const donor=4*(first*w+clamp(x+shift,0,w-1));
   const donorRef=4*(first*w+clamp(inward+shift,0,w-1));
   const shade=(1-smooth((row-first)/(depth*.68)))*data[donor+3]/255;
   for(let c=0;c<3;c++){
    const clean=data[k+c]+(green*data[ref+c]/Math.max(1,data[ref+1])-data[k+c])*tint[i];
    const guide=clamp(data[ref+c]+(data[donor+c]-data[donorRef+c])*shade,0,255);
    anchor[3*i+c]=(clean*(1-unknown)+guide*tether*unknown)/(1-freedom[i]);
    rgb[3*i+c]=clean*(1-unknown)+guide*unknown;
   }
  }
 }
 blendJunction(rgb,opacity,anchor,freedom,width,height);
 for(let row=first+1;row<last;row++)for(let x=left+1;x<right;x++){
  const i=(row-first)*width+x-left;
  if(!added[i]&&!tint[i])continue;
  const k=4*(row*w+x);
  for(const {data:d} of layers){
   const total=Math.min(255,d[k+3]+255*added[i]);
   if(!total)continue;
   for(let c=0;c<3;c++)d[k+c]=rgb[3*i+c];
   d[k+3]=total;
  }
 }
}
// Recover the wearer's photographed contact shadow when background removal
// has punched through the skin just behind a dark mask. Trace the skin
// separately from the cloth so the mask's own lower edge stays untouched.
export function photoJawCorrection(frame,face,facing,source){
 const junction=maskJunction(frame,face,facing);
 if(!junction)return null;
 const {neck,y:corner,step,radius,inset,bgX}=junction;
 const {width:w,height:h}=frame,reach=3*radius;
 if(neck-5*inset<0||neck+5*inset>=w)return null;
 const first=Math.max(0,corner-reach),last=Math.min(h-1,corner+reach);
 const edges=[],backs=[];
 for(let y=first;y<=last;y++){
  const row=y*w,bg=4*(row+bgX),inside=4*(row+neck+step*inset*2);
  const chroma=k=>source[k]-source[k+2];
  const contrast=chroma(inside)-chroma(bg);
  if(contrast<15)return null;
  backs[y]=bg;
  // Cross the same fraction of the local skin contrast on adjacent rows.
  const threshold=chroma(bg)+Math.max(5,contrast*.23);
  let edge;
  for(let dx=-3*inset;dx<2*inset;dx++){
   const x=neck+step*dx,k=4*(row+x),next=k+4*step;
   const a=chroma(k),b=chroma(next);
   if(a<threshold&&b>=threshold&&chroma(next+4*step)>=threshold){
    edge=x+step*(threshold-a)/(b-a);
    break;
   }
  }
  if(edge===undefined)return null;
  edges[y]=edge;
 }
 // Join the underside of the mask to the intact throat over a few
 // rows. Only extrapolate the contact shadow immediately below the cloth.
 const upper=corner-2*radius,lower=corner+2*radius;
 if(upper<=first||lower>=last)return null;
 const from=edges[upper]-step*inset*1.4,to=edges[lower];
 const pixels=[];
 const d=frame.data;
 for(let y=first+1;y<last;y++){
  const traced=(edges[y-1]+2*edges[y]+edges[y+1])/4;
  const t=clamp((y-upper)/(lower-upper),0,1);
  const curve=from+(to-from)*(1-(1-t)*(1-t));
  const edge=y>=upper&&y<=lower?step*Math.min(traced*step,curve*step):traced;
  const weight=1-smooth(Math.abs(y-corner)/reach);
  const row=y*w,bg=backs[y],donor=4*(row+Math.round(traced+step*1.6));
  const x0=Math.floor(edge)-2*inset,x1=Math.ceil(edge)+2*inset;
  for(let x=x0;x<=x1;x++){
   const k=4*(row+x),distance=(x-edge)*step;
   if(distance< -1||distance>inset*1.5)continue;
   const warmth=(source[k]-source[k+2])-(source[bg]-source[bg+2]);
   // Preserve the photographed cloth, including its partly covered rim.
   const darkCloth=d[k+3]>20&&Math.max(d[k],d[k+1],d[k+2])<88&&
    Math.max(d[k],d[k+1],d[k+2])-Math.min(d[k],d[k+1],d[k+2])<9;
   if(darkCloth||warmth<=5&&source[k+1]<source[bg+1]-5)continue;
   const cover=clamp(distance+.5,0,1);
   const mix=weight*(1-smooth(Math.max(0,distance-inset)/(inset*.5)));
   const old=d[k+3]/255,next=old+(cover-old)*mix;
   if(next<=0)continue;
   const native=smooth((x-traced)*step+.5);
   const rgba=new Uint8ClampedArray(4);
   for(let c=0;c<3;c++){
    const shaded=source[donor+c]*.86;
    const color=native*source[k+c]+(1-native)*shaded;
    rgba[c]=(d[k+c]*old*(1-mix)+color*cover*mix)/next;
   }
   rgba[3]=next*255;
   if(rgba.some((v,c)=>v!==d[k+c]))pixels.push({x,y,before:d.slice(k,k+4),after:rgba});
  }
 }
 if(!pixels.length)return null;
 const xs=pixels.map(p=>p.x),ys=pixels.map(p=>p.y);
 return {pixels,left:Math.min(...xs),top:Math.min(...ys),right:Math.max(...xs),bottom:Math.max(...ys)};
}

function maskJunction(frame,face,facing){
 const {width:w,height:h,data}=frame,step=facing==='right'?-1:1;
 const startX=Math.max(0,Math.floor(face.x-face.w*.08)),endX=Math.min(w-1,Math.ceil(face.x+face.w*1.08));
 const startY=Math.max(0,Math.floor(face.y+face.h*.73)),endY=Math.min(h-1,Math.ceil(face.y+face.h*1.14));
 const radius=Math.max(2,Math.round(face.h*.020)),inset=Math.max(2,Math.round(face.w*.025));
 const edges=[];
 for(let y=startY;y<=endY;y++){
  let x=step===1?startX:endX;
  while(x>=startX&&x<=endX&&data[4*(y*w+x)+3]<128)x+=step;
  if(x<=startX||x>=endX)return null;
  edges[y]=x;
 }
 const pixel=(x,y)=>4*(y*w+x);
 const skin=k=>data[k+3]>210&&data[k]-data[k+1]>6&&data[k]-data[k+2]>14;
 for(let y=startY+radius;y<endY-radius;y++){
  const lip=edges[y-radius],neck=edges[y],gap=(neck-lip)*step;
  if(gap<face.w*.065||gap>face.w*.34||Math.abs(edges[y+radius]-neck)>gap*.35)continue;
  const mask=pixel(lip+step*inset,y-radius);
  if(data[mask+3]<210||Math.max(data[mask],data[mask+1],data[mask+2])>88||
     Math.abs(data[mask]-data[mask+2])>24||!skin(pixel(neck+step*inset,y)))continue;
  return {edges,y,neck,step,inset,radius,endY,gap,bgX:step===1?startX:endX};
 }
 return null;
}

export function roundProfileJaw(frame,face,facing,layers=[frame]){
 const junction=maskJunction(frame,face,facing);
 if(!junction)return false;
 const {edges,y,step,inset,radius,endY,gap}=junction;
 const last=Math.min(endY,y+Math.round(Math.min(face.h*.15,gap*.92)));
 if(last-y<radius)return false;
 fillJunction(frame,layers,edges,y-radius,last,y,step,inset,radius);
 return true;
}

// Apply only to pixels still belonging to the same photographed jaw. This
// leaves garment collars, hand-edited saves and the headwear alignment intact.
export function fittedPhotoPNG(canvas,person){
 const patch=person.jawCorrection,pad=(canvas.width-person.canvas.width)/2;
 if(patch&&canvas.height===person.canvas.height&&pad>=0&&Number.isInteger(pad)){
  const {pixels,left,top,right,bottom}=patch,ctx=canvas.getContext('2d');
  const region=ctx.getImageData(left+pad,top,right-left+1,bottom-top+1),d=region.data;
  const offset=p=>4*((p.y-top)*region.width+p.x-left);
  const matches=({before},k)=>Math.abs(d[k+3]-before[3])<=2&&
   before.subarray(0,3).every((v,c)=>Math.abs(d[k+c]*d[k+3]-v*before[3])<=2*255);
  const anchors=pixels.filter(p=>p.before[3]>200);
  if(anchors.length>=2&&anchors.filter(p=>matches(p,offset(p))).length>=anchors.length*.7){
   for(const p of pixels){const k=offset(p);if(matches(p,k))d.set(p.after,k);}
   ctx.putImageData(region,left+pad,top);
  }
 }
 return canvas.toDataURL('image/png');
}
