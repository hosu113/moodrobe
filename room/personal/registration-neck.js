import {surface} from '../photo-cutout.js';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];

export function measuredHeadBounds(frame,face){
 const {width:w,height:h,data}=frame;
 let left=w,right=0,top=h,bottom=0;
 for(let y=Math.max(0,Math.floor(face.y-face.h*.16));y<Math.min(h,face.y+face.h*1.1);y++)
  for(let x=Math.max(0,Math.floor(face.x-face.w*.12));x<Math.min(w,face.x+face.w*1.12);x++){
   if(data[(y*w+x)*4+3]<150)continue;
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
 return right>left&&bottom>top?{x:left,y:top,w:right-left+1,h:bottom-top+1}:face;
}

// All registered portraits wear a neutral gray crewneck. Measure the exposed
// throat above that collar. The face, light and skin texture come from this
// person's photograph, including when a new garment has a lower neckline.
export function registrationNeck(pose,angle,frontEdge,searchFrom){
 const {face,pts,w,h,raw,origin,length}=pose;
 const eyes=(pts[2].y+pts[5].y)/2,mouth=(pts[9].y+pts[10].y)/2;
 const jaw=mouth+(mouth-eyes)*.88;
 const x0=Math.max(0,Math.floor(face.x-face.w*.3)),x1=Math.min(w,Math.ceil(face.x+face.w*1.3));
 const rows=[];
 for(let y=Math.max(0,Math.floor(searchFrom??(jaw-face.h*.025)));y<Math.min(origin.y,h);y++){
  let left=x0,right=x1-1;
  while(left<right&&raw[(y*w+left)*4+3]<150)left++;
  while(right>left&&raw[(y*w+right)*4+3]<150)right--;
  const span=right-left;
  if(span<Math.max(8,face.w*.23)||span>face.w*.94)continue;
  // Reject rows whose left or right edge already belongs to the sweatshirt.
  const chroma=[];
  for(const t of [.06,.22,.38,.50,.62,.78,.94]){
   const k=4*(y*w+Math.round(left+span*t));
   chroma.push((raw[k]-raw[k+2])/Math.max(1,raw[k]));
  }
  const mid=median(chroma.slice(1,-1));
  const skin=pose.skin;
  if(skin&&[.25,.5,.75].some(t=>skin[4*(y*w+Math.round(left+span*t))+3]<128))continue;
  if(mid<.055||chroma.some(v=>v<mid*.47))continue;
  if(rows.length&&y!==rows.at(-1).y+1)break;
  rows.push({y,left,right,chroma:mid});
 }
 if(rows.length<3)return null;
 // The outermost antialiased pixels meet the ribbing before the inner
 // samples do. Anchor inside the clean interval, above that first flare.
 const anchor=Math.max(2,rows.length-1-Math.min(Math.floor(rows.length*.45),Math.ceil(face.h*.055)));
 const row=rows[anchor],first=rows[Math.max(0,anchor-8)];
 const slope=key=>clamp((row[key]-first[key])/Math.max(1,row.y-first.y),-.42,.42);
 const sl=slope('left'),sr=slope('right'),span=row.right-row.left;
 const top=Math.max(0,Math.floor(Math.min(jaw-face.h*.22,row.y-2)));
 const end=Math.min(h,Math.ceil(origin.y+Math.min(length*.1,face.h*.2)));
 const width=x1-x0;
 if(end<=row.y)return null;
 const canvas=surface(width,end-top),ctx=canvas.getContext('2d'),frame=ctx.createImageData(width,end-top);
 const edges=y=>{
  const d=Math.max(0,y-row.y),carry=Math.min(d,face.h*.25);
  const spread=Math.min(face.w*.25,d*d/(face.h*(angle==='side'?1.6:.37)));
  return [row.left+sl*carry-spread,row.right+sr*carry+spread];
 };
 const coverage=(x,y)=>{
  if(y<row.y)return 1;
  const [l,r]=edges(y);return clamp(Math.min(x-l+1,r-x+1,frontEdge?frontEdge(x,y):1),0,1);
 };
 // Stop each sample column on pure skin, before antialiasing from the old
 // shirt enters its colour. This also follows a sloping collar in profile.
 const limits=[],tones=[],tailColors=[],inset=Math.max(2,Math.round(span*.055));
 for(let x=row.left;x<=row.right;x++){
  const col=clamp(x,row.left+inset,row.right-inset);
  let limit=row.y;
  for(let y=row.y+1;y<end;y++){
   const k=(y*w+col)*4;
   if(raw[k+3]<180||(raw[k]-raw[k+2])/Math.max(1,raw[k])<row.chroma*.68)break;
   limit=y;
  }
  const last=Math.max(row.y,limit-Math.max(2,Math.round(face.h*.018)));
  limits.push(last);
  // Continue the local skin tone below the original collar. Repeating a
  // reflected strip of the throat puts the same crease on several rows.
  const band=Math.max(1,Math.min(last-row.y+1,Math.round(face.h*.035)));
  const tone=[0,0,0];
  for(let i=0;i<band;i++){
   const k=4*((last-i)*w+col);
   for(let c=0;c<3;c++)tone[c]+=raw[k+c]/band;
  }
  tailColors.push(tone);
  const k=4*(row.y*w+col);
  tones.push({x,rgb:Array.from(raw.subarray(k,k+3))});
 }
 if(angle!=='side'){
  // Below the photographed collar only the broad illumination is known.
  // Extending each last skin pixel in a column leaves vertical streaks
  // in the opening of a hood or a shirt.
  const samples=tailColors.slice(),radius=Math.max(2,Math.ceil(span*.19));
  for(let i=0;i<samples.length;i++){
   const rgb=[0,0,0];let total=0;
   for(let j=Math.max(0,i-radius);j<=Math.min(span,i+radius);j++){
    const weight=1-Math.abs(i-j)/(radius+1);
    for(let c=0;c<3;c++)rgb[c]+=samples[j][c]*weight;
    total+=weight;
   }
   tailColors[i]=rgb.map(v=>v/total);
  }
 }
 for(let y=top;y<end;y++){
  const [l,r]=edges(y);
  for(let x=x0;x<x1;x++){
   const k=4*((y-top)*width+x-x0),native=4*(y*w+x);
   // Preserve the native clavicle and the natural flare on each side of
   // the throat down to the actual gray ribbing, even outside the width
   // measured higher up. The extension is only for a newly exposed area.
   const photoSkin=angle!=='side'&&raw[native+3]>=235&&
    (raw[native]-raw[native+2])/Math.max(1,raw[native])>=row.chroma*.85&&
    (!pose.skin||pose.skin[native+3]>=165);
   const safeCol=clamp(x,row.left+inset,row.right-inset);
   // A low rear neckline exposes the transition from nape to the original
   // gray collar. Stop sampling each column before its de-saturated edge
   // starts, then ease into the lower skin tone over the next few rows.
   const nativeNape=angle!=='back'||y<=limits[safeCol-row.left];
   if(y<=row.y||photoSkin&&nativeNape){
    frame.data.set(raw.subarray(native,native+4),k);
    continue;
   }
   // At the nape an antialiased skin pixel can be less than half opaque.
   // Keep its photographed coverage when a solid skin pixel borders it.
   let rearEdge=false;
   if(angle==='back'&&y<=row.y+face.h*.14&&raw[native+3]>0&&raw[native+3]<250&&
      (raw[native]-raw[native+2])/Math.max(1,raw[native])>row.chroma*.45){
    const step=x<(row.left+row.right)/2?4:-4;
    for(const i of [native+step,native+2*step]){
     if(raw[i+3]>=215&&(raw[i]-raw[i+2])/Math.max(1,raw[i])>=row.chroma*.68&&
        (!pose.skin||pose.skin[i+3]>=145)){rearEdge=true;break;}
    }
   }
   const alpha=photoSkin||rearEdge?raw[native+3]:raw[native+3]*clamp(Math.min(x-l+1,r-x+1,frontEdge?frontEdge(x,y):1),0,1);
   if(!alpha)continue;
   const col=angle!=='side'?safeCol:
    clamp(Math.round(row.left+clamp((x-l)/(r-l),0,1)*span),row.left+inset,row.right-inset);
   const index=col-row.left,last=limits[index],sample=4*(Math.min(y,last)*w+col);
   const blend=clamp((y-last)/Math.max(2,face.h*.045),0,1);
   for(let c=0;c<3;c++)frame.data[k+c]=raw[sample+c]*(1-blend)+tailColors[index][c]*blend;
   frame.data[k+3]=alpha;
  }
 }
 ctx.putImageData(frame,0,0);
 // The back lip of an open collar may rise slightly wider than the
 // photographed neck. Bridge only enclosed gaps between skin and fabric.
 const collarCoverage=(x,y)=>{
  if(angle!=='front'||y<=row.y)return coverage(x,y);
  const [l,r]=edges(y),margin=Math.min(face.w*.13,(y-row.y)*.8);
  return clamp(Math.min(x-l+margin+1,r-x+margin+1),0,1);
 };
 const center=Math.floor(span/2),sampleWidth=Math.max(1,Math.round(span*.10));
 const crewY=median(limits.slice(center-sampleWidth,center+sampleWidth+1));
 const photoAlpha=(x,y)=>raw[4*(y*w+x)+3]/255;
 let hoodCanvas;
 function insideHood(){
  if(hoodCanvas)return hoodCanvas;
  // With a lowered hood the backing is fabric. Follow the throat into it
  // without carrying the flared shoulders of the photographed sweatshirt.
  hoodCanvas=surface(width,end-top);
  const hoodCtx=hoodCanvas.getContext('2d'),pixels=hoodCtx.createImageData(width,end-top);
  pixels.data.set(frame.data);
  for(let y=row.y+1;y<end;y++){
   const [left,right]=edges(y);
   for(let x=x0;x<x1;x++){
    const k=4*((y-top)*width+x-x0)+3;
    pixels.data[k]=Math.min(pixels.data[k],255*clamp(Math.min(x-left+1,right-x+1),0,1));
   }
  }
  hoodCtx.putImageData(pixels,0,0);
  return hoodCanvas;
 }
 return {canvas,x:x0,y:top,tones,coverage:collarCoverage,photoAlpha,insideHood,throatCoverage:coverage,rear:angle==='back',roundShoulders:angle==='front',joinY:row.y,throat:row,crewY};
}

export function drawFittingHead(ctx,head,neck){
 if(neck?.edges?.size){
  // The registered throat owns its rim. Only the interior face pixels
  // should be composited a second time along these rows.
  ctx.save();ctx.beginPath();ctx.rect(0,0,head.width,head.height);
  for(const [y,[left,right]] of neck.edges){
   if(Number.isFinite(left))ctx.rect(0,y,Math.ceil(left+1),1);
   if(Number.isFinite(right))ctx.rect(Math.floor(right-1),y,head.width-Math.floor(right-1),1);
  }
  ctx.clip('evenodd');
  const height=neck.joinY??head.height;
  ctx.drawImage(head,0,0,head.width,height,0,0,head.width,height);
  ctx.restore();return;
 }
 if(neck?.photoJaw){
  // The underlay already owns the antialiased mask and throat here.
  // Drawing the segmented head again makes its translucent edge opaque.
  const j=neck.photoJaw;
  ctx.save();ctx.beginPath();ctx.rect(0,0,head.width,head.height);
  ctx.rect(j.x,j.y,j.width,j.height);ctx.clip('evenodd');
  ctx.drawImage(head,0,0);ctx.restore();return;
 }
 if(neck?.joinY==null){ctx.drawImage(head,0,0);return;}
 const height=neck.joinY;
 ctx.drawImage(head,0,0,head.width,height,0,0,head.width,height);
}

// A garment can be wider at the collar than the source sweatshirt. Ease the
// last few rows of exposed neck into the *selected* shoulder instead of
// jumping directly from a vertical edge to the tip of the garment.
export function blendCollarCorners(frame,left,top,face,neck){
 const {width:w,height:h,data}=frame;
 const start=Math.max(1,Math.floor(neck.joinY-top-face.h*.14)),stop=Math.min(h,Math.ceil(neck.joinY-top+face.h*.34));
 const center=Math.round(face.x+face.w/2-left),skin=neck.tones[Math.floor(neck.tones.length/2)].rgb;
 for(const direction of [-1,1]){
  const edges=[];
  for(let y=start-1;y<stop;y++){
   // Some collars sit beyond the original sweatshirt outline. Fill a gap
   // only when actual skin bounds its inner side and cloth bounds its outer side.
   let inside=center;
   const offset=x=>4*(y*w+x);
   while(inside>1&&inside<w-2&&data[offset(inside+direction)+3]>=195)inside+=direction;
   const sample=inside-2*direction,pixel=offset(sample);
   if(data[pixel+3]>230&&data[pixel]-data[pixel+1]>5&&skin.every((v,c)=>Math.abs(v-data[pixel+c])<55)){
    let outside=inside+direction;
    const limit=Math.min(face.w*.25,direction<0?inside:w-1-inside);
    while((outside-inside)*direction<=limit&&data[offset(outside)+3]<195)outside+=direction;
    if((outside-inside)*direction<=limit){
     for(let x=inside;x!==outside;x+=direction){
      const i=offset(x),a=data[i+3]/255,fill=(1-a)*(neck.photoAlpha?.(left+x,top+y)??1),total=a+fill;
      if(!fill)continue;
      for(let c=0;c<3;c++)data[i+c]=(data[i+c]*a+data[pixel+c]*fill)/total;
      data[i+3]=255*total;
     }
    }
   }
   let x=direction===1?w-1:0;
   while(x>=0&&x<w&&data[4*(y*w+x)+3]<150)x-=direction;
   edges[y]=x;
  }
  // A raised collar can spread over several rows or meet the neck above
  // the reference crewneck. Round the tangent across that whole junction.
  // Only extend uncovered skin; never cut into a lapel, hair or the face.
  const radius=Math.max(3,Math.round(face.w*.072));
  for(let sy=start;sy<stop;sy++){
   const edge=edges[sy],inside=edge-direction*3;
   if(inside<0||inside>=w)continue;
   const k=4*(sy*w+inside),r=data[k],g=data[k+1],b=data[k+2];
   if(data[k+3]<235||r-g<5||r-b<11||!skin.every((v,c)=>Math.abs(v-data[k+c])<55))continue;
   let sum=0,mass=0;
   for(let y=Math.max(start-1,sy-radius);y<Math.min(stop,sy+radius+1);y++){
    if(edges[y]<0||edges[y]>=w||Math.abs(edges[y]-edge)>face.w*.23)continue;
    const weight=radius+1-Math.abs(y-sy);
    sum+=edges[y]*weight;mass+=weight;
   }
   if(!mass)continue;
   const shift=clamp((sum/mass-edge)*direction,0,face.w*.027);
   if(shift<.35)continue;
   const target=edge+direction*shift;
   for(let sx=edge;sx>=0&&sx<w;sx+=direction){
    const alpha=clamp((target-sx)*direction+.7,0,1)*(neck.photoAlpha?.(left+sx,top+sy)??1);
    if(!alpha)break;
    const i=4*(sy*w+sx),existing=data[i+3]/255,fill=(1-existing)*alpha,total=existing+fill;
    for(let ch=0;ch<3;ch++)data[i+ch]=(data[i+ch]*existing+data[k+ch]*fill)/total;
    data[i+3]=total*255;
   }
  }
 }
}
