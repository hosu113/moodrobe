// Keep the nape and sides of the throat even when the skin parser labels a
// shadow as clothing. At a low neckline the photographed undershirt can be
// visible wherever it covered the person's chest in the original shot.
export function neckUnderlay(ctx,person,pose,open,angle){
 const {w,h,length,origin,face,raw}=pose;
 const y0=Math.max(0,Math.floor(face.y+face.h*.60));
 const y1=Math.min(h,Math.ceil(origin.y+length*(open?.52:.22)));
 if(y1<=y0)return;
 const layer=ctx.createImageData(w,y1-y0),dst=layer.data;
 const skin=person.skin.getContext('2d',{willReadFrequently:true}).getImageData(0,y0,w,y1-y0).data;
 const sx=face.x+face.w*.5,neckW=face.w*.46;
 const shoulderW=Math.max(length*(angle==='side'?.42:.38),Math.abs(pose.sides[0].shoulder.x-pose.sides[1].shoulder.x)*.70);
 for(let y=y0;y<y1;y++)for(let x=0;x<w;x++){
  const k=(y*w+x)*4,i=k-y0*w*4;
  if(raw[k+3]<3)continue;
  const t=Math.max(0,Math.min(1,(y-origin.y+length*.37)/(length*.31)));
  const center=sx+(origin.x-sx)*t,half=neckW+(shoulderW-neckW)*t;
  if(Math.abs(x-center)>half)continue;
  const r=raw[k],g=raw[k+1],b=raw[k+2];
  const flesh=r>23&&r>g*1.035&&r>b*1.06&&g>b*.91;
  const photographed=open||flesh||skin[i+3]>=100;
  if(!photographed)continue;
  dst[i]=r;dst[i+1]=g;dst[i+2]=b;
  dst[i+3]=raw[k+3];
 }
 const patch=document.createElement('canvas');patch.width=w;patch.height=y1-y0;
 patch.getContext('2d').putImageData(layer,0,0);ctx.drawImage(patch,0,y0);
}

// On side and rear photos the shoulders can sit lower relative to the
// nape than in the catalog shot. Lift the garment's actual collar and ease
// the displacement across both shoulders while its hem and cuffs stay put.
export function registerCollar(layer,pose,angle,open){
 if(angle==='front'||open)return layer;
 const {face,origin,length,w,h,raw}=pose;
 const center=(face.x+face.w*.5+origin.x)/2;
 const y0=Math.max(0,Math.floor(face.y+face.h*.57)),y1=Math.min(h-1,Math.ceil(origin.y+length*.25));
 const ctx=layer.getContext('2d',{willReadFrequently:true}),data=ctx.getImageData(0,0,w,h).data,steps=[];
 for(let x=Math.max(0,Math.floor(center-face.w*.17));x<Math.min(w,center+face.w*.17);x+=2){
  let nape=-1,first=-1;
  for(let y=y0;y<=y1;y++){
   const i=(y*w+x)*4,r=raw[i],g=raw[i+1],b=raw[i+2];
   if(raw[i+3]>165&&r>23&&r>g*1.035&&r>b*1.06&&g>b*.91)nape=y;
   if(first<0&&data[i+3]>140)first=y;
  }
  if(nape>=0&&first>=0)steps.push(first-nape+1);
 }
 if(!steps.length)return layer;
 steps.sort((a,b)=>a-b);
 const shift=Math.min(length*.22,steps[Math.floor(steps.length*.5)]);
 if(shift<2)return layer;
 const shoulder=Math.max(face.w*.8,Math.abs(pose.sides[0].shoulder.x-pose.sides[1].shoulder.x)*.80);
 const out=document.createElement('canvas');out.width=w;out.height=h;
 const dest=out.getContext('2d'),end=Math.min(h,Math.ceil(origin.y+length*.68));
 if(end<h)dest.drawImage(layer,0,end,w,h-end,0,end,w,h-end);
 const atNeck=Math.max(1,end-origin.y+length*.15),topShift=shift*end/atNeck;
 // Each strip stays joined from the top edge to the same point on the torso.
 for(let x=0;x<w;x++){
  const t=Math.min(1,Math.abs(x-center)/shoulder),lift=topShift*(1-t*t*(3-2*t));
  dest.drawImage(layer,x,0,1,end,x,-lift,1,end+lift);
 }
 return out;
}

// Join an open collar, cropped shirt or trouser hem only where the uploaded
// photograph shows a continuous body between the two fabric edges.
export function joinGarmentSeams(ctx,person,pose,angle='front',boots=false){
 const {w,h,length,origin,hips,face,sides,raw}=pose;
 const frame=ctx.getImageData(0,0,w,h),out=frame.data;
 const skin=person.skin.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const neckX=(face.x+face.w/2+origin.x)/2;
 if(angle!=='front'){
  const radius=Math.max(face.w*.72,Math.abs(sides[0].shoulder.x-sides[1].shoulder.x)*.64);
  const top=Math.max(0,Math.floor(face.y+face.h*.88)),bottom=Math.min(h-1,Math.ceil(origin.y+length*.18));
  // Use the garment's first visible fold to continue its surface along the
  // wearer's sloping shoulders. A square extrusion of the nape leaves thin
  // vertical strips in this area, especially in a low-cut rear view.
  for(let x=Math.max(0,Math.floor(neckX-radius));x<Math.min(w,neckX+radius);x++){
   let next=-1;
   for(let y=bottom;y>=top;y--){
    const k=4*(y*w+x);
    if(out[k+3]>=115){next=y;continue;}
    if(raw[k+3]<80){next=-1;continue;}
    if(next<0||next-y>length*.16)continue;
    const sample=4*(Math.min(bottom,next+Math.floor((next-y)*.40))*w+x);
    const edge=out[sample+3]>=145?sample:4*(next*w+x);
    const a=out[k+3]/255;
    for(let c=0;c<3;c++)out[k+c]=out[k+c]*a+out[edge+c]*(1-a);
    out[k+3]=Math.max(out[k+3],raw[k+3]);
   }
  }
 }
 // Follow the pelvis itself. Outside it the space between a cuff and the
 // trouser leg is open, even if the original photo had wider trousers there.
 const waistWidth=Math.max(length*(angle==='side'?.17:.15),Math.abs(sides[0].hip.x-sides[1].hip.x)*.58);
 const bands=[
  {x:neckX,r:face.w*.62,top:face.y+face.h*.55,bottom:origin.y+length*.20,limit:length*.28,region:'neck'},
  {x:hips.x,r:waistWidth,top:origin.y+length*.42,bottom:hips.y+length*.29,limit:length*.35,region:'waist'},
  ...sides.map(s=>({x:s.ankle.x,r:length*.15,top:s.ankle.y-length*.24,
   bottom:s.ankle.y+length*.20,limit:length*.27,region:'ankle'}))
 ];
 for(const b of bands){
  const y0=Math.max(0,Math.floor(b.top)),y1=Math.min(h-1,Math.ceil(b.bottom));
  for(let x=Math.max(0,Math.floor(b.x-b.r));x<=Math.min(w-1,Math.ceil(b.x+b.r));x++){
   let last=-1;
   for(let y=y0;y<=y1;y++){
    const k=4*(y*w+x);
    if(out[k+3]<100)continue;
    const span=y-last;
    if(last>=0&&span>1&&span<=b.limit){
     const above=4*(last*w+x);
     let continuous=true;
     for(let q=above+4*w;q<k;q+=4*w)if(raw[q+3]<48){continuous=false;break;}
     if(continuous)for(let q=above+4*w;q<k;q+=4*w){
      // The ankle may show the actual sock. Elsewhere, uncovered skin
      // comes from this photo and concealed areas continue the chosen cloth.
      const fromPhoto=b.region==='ankle'?!boots:skin[q+3]>=135;
      const edge=k;
      const opacity=raw[q+3]/255,existing=out[q+3]/255;
      const a=existing+opacity*(1-existing);
      for(let c=0;c<3;c++)out[q+c]=(out[q+c]*existing+(fromPhoto?raw[q+c]:out[edge+c])*opacity*(1-existing))/a;
      out[q+3]=255*a;
     }
    }
    last=y;
   }
  }
 }
 ctx.putImageData(frame,0,0);
}
