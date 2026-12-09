import {surface} from '../photo-cutout.js';
import {blendCollarCorners,registrationNeck} from './registration-neck.js';

const bases=new WeakMap(),earlierBases=[null,new WeakMap(),new WeakMap()];
// The semantic head mask fades across the nape, even when the photograph
// contains continuous skin down to the collar. Recover those edge pixels
// from the full figure before extending skin into a lower neckline.
function profileSkin(pose,skin,left,top){
 const {raw,w,face}=pose,{width,height,data}=skin;
 const keep=new Uint8Array(width*height);
 const reach=Math.ceil(face.w*.13);
 for(let y=Math.max(0,Math.floor(face.y+face.h*.91)-top);y<height;y++){
  for(let x=0;x<width;x++){
   const i=y*width+x,k=((top+y)*w+left+x)*4;
   if(data[i*4+3]<185||raw[k+3]<185)continue;
   for(const step of [-1,1]){
    for(let col=x;col>=0&&col<width&&Math.abs(col-x)<=reach;col+=step){
     const j=y*width+col,p=k+(col-x)*4;
     if(raw[p+3]<24||raw[p]-raw[p+1]<5||raw[p]-raw[p+2]<11||
        Math.abs(raw[p]-raw[k])>46||Math.abs((raw[p]-raw[p+2])-(raw[k]-raw[k+2]))>28)break;
     keep[j]=1;
     if(col!==x&&data[j*4+3]>=185)break;
    }
   }
  }
 }
 for(let i=0;i<keep.length;i++)if(keep[i]){
  const row=Math.floor(i/width),col=i%width;
  data[i*4+3]=raw[4*((top+row)*w+left+col)+3];
 }
 return keep;
}
// Follow the photographed front edge of the throat. Below the original
// collar the source silhouette turns outward to follow the shirt instead.
function profileThroat(pose,facing){
 const {raw,w,h,face}=pose,step=facing==='right'?-1:1,points=[];
 const start=Math.max(0,Math.floor(face.y+face.h*.99)),end=Math.min(h,Math.ceil(face.y+face.h*1.21));
 for(let y=start;y<end;y++){
  let x=step===1?0:w-1;
  while(x>=0&&x<w&&raw[(y*w+x)*4+3]<140)x+=step;
  const inside=x+step*Math.max(2,Math.round(face.w*.022));
  if(inside<0||inside>=w||x<face.x||x>face.x+face.w)continue;
  const k=(y*w+inside)*4;
  if(raw[k+3]<200||raw[k]-raw[k+1]<6||raw[k]-raw[k+2]<12)continue;
  points.push({y,u:x*step});
 }
 if(points.length<6)return null;
 const n=Math.max(2,Math.floor(points.length/4));
 function center(group){
  return {y:group.reduce((s,p)=>s+p.y,0)/group.length,u:group.reduce((s,p)=>s+p.u,0)/group.length};
 }
 const a=center(points.slice(0,n)),b=center(points.slice(-n));
 const slope=Math.max(-.3,Math.min(.65,(b.u-a.u)/(b.y-a.y)));
 return (x,y)=>y<b.y?1:Math.max(0,Math.min(1,x*step-b.u-slope*(y-b.y)+.8));
}
// The face parser can end a dark mask at a horizontal row through the chin.
// The full-person matte still has its photographed outline. Carry that edge
// into the throat underlay, ending above the source collar.
function restoreMaskChin(frame,pose,facing,left,top){
 const {w,raw,pts,face}=pose;
 const eye=(pts[2].y+pts[5].y)/2,mouth=(pts[9].y+pts[10].y)/2,depth=mouth-eye;
 const mx=Math.round((pts[9].x+pts[10].x)/2),ear=(pts[7].x+pts[8].x)/2;
 if(depth<3||Math.abs(mx-ear)<face.w*.09)return;
 const sample=4*(Math.round(mouth)*w+mx),[r,g,b]=raw.subarray(sample,sample+3);
 if(raw[sample+3]<235||Math.max(r,g,b)>85||Math.max(r,g,b)-Math.min(r,g,b)>28)return;
 const forward=facing==='right'?1:-1;
 const start=Math.max(top,Math.floor(mouth+depth*.40));
 const end=Math.min(top+frame.height,Math.ceil(mouth+depth*1.52),Math.floor(pose.origin.y-depth*.30));
 const stopX=Math.round(ear-forward*face.w*.035);
 const x0=Math.max(left,forward<0?left:stopX),x1=Math.min(left+frame.width,forward<0?stopX:left+frame.width);
 if(x0>=x1||start>=end)return;
 for(let y=start;y<end;y++){
  const src=4*(y*w+x0),dst=4*((y-top)*frame.width+x0-left);
  frame.data.set(raw.subarray(src,src+4*(x1-x0)),dst);
 }
 return {x:x0,y:start,width:x1-x0,height:end-start};
}
// Measure subpixel neck edges on adjacent rows. The segmented skin, head
// and collar can otherwise accumulate opacity on one bright boundary pixel.
function frontThroatEdges(frame,pose,left,top){
 const {pts,face}=pose,{width:w,height:h,data}=frame;
 const mouth=(pts[9].y+pts[10].y)/2,eyes=(pts[2].y+pts[5].y)/2;
 const cx=Math.round((pts[9].x+pts[10].x)/2)-left;
 if(cx<2||cx>=w-2||mouth<=eyes)return;
 const limits=new Map(),radius=Math.max(2,Math.round(face.h*.055));
 const feather=Math.max(1,face.h*.015),inset=Math.max(2,Math.round(face.h*.032));
 const start=Math.max(0,Math.ceil(mouth+(mouth-eyes)*.18)-top);
 const end=Math.min(h,Math.floor(pose.origin.y)-top);
 for(const sign of [-1,1]){
  const rows=[];
  for(let y=start;y<end;y++){
   let x=cx;
   while(x>1&&x<w-2&&data[4*(y*w+x)+3]>=125)x+=sign;
   const inner=x-inset*sign,k=4*(y*w+inner);
   if((x-cx)*sign<face.w*.12||data[k+3]<180||data[k]-data[k+2]<18)continue;
   const a=data[4*(y*w+x)+3]/255,b=data[4*(y*w+x-sign)+3]/255;
   rows[y]=x-sign*(.5-a)/Math.max(.05,b-a);
  }
  for(let y=start;y<end;y++){
   let sum=0,mass=0;
   for(let j=Math.max(start,y-radius);j<Math.min(end,y+radius+1);j++){
    if(rows[j]==null||rows[y]!=null&&Math.abs(rows[j]-rows[y])>face.w*.10)continue;
    const weight=radius+1-Math.abs(y-j);sum+=weight*rows[j];mass+=weight;
   }
   if(mass<radius)continue;
   const edge=sum/mass-sign*.20,inner=Math.round(edge)-inset*sign,ref=4*(y*w+inner);
   const bounds=limits.get(top+y)||[-Infinity,Infinity];
   bounds[sign<0?0:1]=left+edge;limits.set(top+y,bounds);
   for(let x=Math.round(edge)-Math.ceil(feather)*sign;x>=0&&x<w;x+=sign){
    const i=4*(y*w+x),a=Math.max(0,Math.min(1,.5+(edge-x)*sign/feather));
    if(a>0&&a<1)for(let c=0;c<3;c++)data[i+c]=data[ref+c];
    data[i+3]=Math.round(a*255);
   }
  }
 }
 return limits;
}
export function neckBase(person,pose,angle,revision=3){
 const cache=earlierBases[revision]||bases;
 if(cache.has(person))return cache.get(person);
 if(person.neutralRegistration&&revision>=3){
  const collar=registrationNeck(pose,angle,angle==='side'&&profileThroat(pose,person.facing));
  if(collar){cache.set(person,collar);return collar;}
 }
 if(angle!=='back'&&!person.neutralRegistration&&revision>=3){
  const mouth=(pose.pts[9].y+pose.pts[10].y)/2,eye=(pose.pts[2].y+pose.pts[5].y)/2;
  const collar=registrationNeck(pose,angle,angle==='side'&&profileThroat(pose,person.facing),
   angle==='front'?mouth+(mouth-eye)*.40:undefined);
  if(collar){
   // A neutral source shirt can be mistaken for the last row of neck skin.
   // Use the clean skin *above* its ribbing, keeping the native masked chin.
   const x=Math.round((collar.throat.left+collar.throat.right)/2);
   const y=Math.min(pose.h-1,Math.ceil(collar.crewY+pose.face.h*.09)),k=4*(y*pose.w+x);
   const rgb=pose.raw.subarray(k,k+3);
   if(pose.raw[k+3]>220&&Math.max(...rgb)-Math.min(...rgb)<26){
    const ctx=collar.canvas.getContext('2d'),im=ctx.getImageData(0,0,collar.canvas.width,collar.canvas.height);
    if(angle==='side')collar.photoJaw=restoreMaskChin(im,pose,person.facing,collar.x,collar.y);
    else collar.edges=frontThroatEdges(im,pose,collar.x,collar.y);
    if(collar.photoJaw||collar.edges?.size){ctx.putImageData(im,0,0);cache.set(person,collar);return collar;}
   }
  }
 }
 const {face,w,h,origin,raw}=pose;
 const left=Math.max(0,Math.floor(face.x-face.w*.10)),right=Math.min(w,Math.ceil(face.x+face.w*1.10));
 const top=Math.max(0,Math.floor(face.y+face.h*.61)),bottom=Math.min(h,Math.ceil(origin.y));
 const width=right-left,height=bottom-top;
 if(width<1||height<1)return null;
 const skin=person.skin.getContext('2d',{willReadFrequently:true}).getImageData(left,top,width,height);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=4*(y*width+x),k=4*((top+y)*w+left+x);
  const r=raw[k],g=raw[k+1],b=raw[k+2];
  // Exclude the old shirt, including antialiased pixels along its ribbing.
  if(r<42||r-g<5||r-b<11||g<b*.90)skin.data[i+3]=0;
 }
 const nativeSkin=angle==='side'&&revision>=2?profileSkin(pose,skin,left,top):null;
 // Anchor each column at the actual jaw/skin boundary. A horizontal pivot
 // stretches the mask into a second chin or leaves a hole below its tip.
 const extra=Math.ceil(face.h*(angle==='back'?.15:.26));
 const canvas=surface(width,height+extra);
 const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
 const frame=ctx.createImageData(width,canvas.height),tones=[];
 // Measure the sides of the throat just below the jaw, before the old
 // shirt starts. A raised hood can sit well outside those boundaries.
 const rows=[];
 for(let y=Math.max(0,Math.round(face.y+face.h*.93)-top);y<Math.min(height,face.y+face.h*1.05-top);y++){
  let l=width,r=-1;
  for(let x=0;x<width;x++)if(skin.data[4*(y*width+x)+3]>160){l=Math.min(l,x);r=Math.max(r,x);}
  if(r-l>face.w*.2)rows.push([left+l,left+r]);
 }
 const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
 const throat=rows.length?[0,1].map(i=>median(rows.map(row=>row[i]))):null;
 const frontEdge=nativeSkin&&revision>=3&&profileThroat(pose,person.facing);
 function coverage(px,py){
  if(!throat||py<face.y+face.h*.93)return 1;
  const below=Math.max(0,(py-face.y)/face.h-.99);
  // The neck runs almost straight below the ear and gradually fans out
  // toward the clavicle. Retain fractional coverage at its silhouette.
  const flare=face.w*Math.min(.64,below*below*1.8);
  const relax=Math.max(0,1-(py-face.y-face.h*.93)/(face.h*.08))*face.w*.12;
  return Math.max(0,Math.min(frontEdge?frontEdge(px,py):1,px-throat[0]+flare+relax+.8,throat[1]-px+flare+relax+.8));
 }
 for(let x=0;x<width;x++){
  let last=height-1;
  const alpha=y=>skin.data[4*(y*width+x)+3];
  while(last>=0&&alpha(last)<172)last--;
  if(last<0)continue;
  let first=last;
  while(first>0&&(alpha(first-1)>=75||first>1&&alpha(first-2)>=100))first--;
  const span=last-first+1;
  if(span>=5){
   const sample=4*((last-Math.min(4,Math.floor(span*.3)))*width+x);
   tones.push({x:left+x,rgb:Array.from(skin.data.slice(sample,sample+3))});
  }
  const end=last+Math.min(extra,span*.91);
  const lastSkin=last-Math.min(3,Math.floor(span*.18));
  for(let y=0;y<=end;y++){
   const k=4*(y*width+x);
   const photographed=nativeSkin?.[y*width+x];
   if(photographed||y<=lastSkin){
    const native=4*((top+y)*w+left+x);
    for(let c=0;c<4;c++)frame.data[k+c]=raw[native+c];
   }else{
    // Reflect a short section of real skin into the opening so folds and
    // illumination continue across the original T-shirt line.
    const band=Math.max(1,Math.min(lastSkin-first,Math.round(face.h*.13)));
    const travel=(y-lastSkin)%(2*band),offset=Math.min(travel,2*band-travel);
    const sample=4*((top+Math.max(first,lastSkin-offset))*w+left+x);
    for(let c=0;c<3;c++)frame.data[k+c]=raw[sample+c];
    frame.data[k+3]=Math.min(raw[sample+3],alpha(lastSkin));
   }
   if(!photographed)frame.data[k+3]*=coverage(left+x,top+y);
   else if(frontEdge)frame.data[k+3]*=frontEdge(left+x,top+y);
  }
 }
 ctx.putImageData(frame,0,0);
 ctx.globalCompositeOperation='destination-in';
 ctx.drawImage(person.canvas,-left,-top);
 let photoJaw,edges;
 if(angle==='front'&&revision>=3&&!person.neutralRegistration){
  const clipped=ctx.getImageData(0,0,width,canvas.height);
  edges=frontThroatEdges(clipped,pose,left,top);
  ctx.putImageData(clipped,0,0);
 }
 if(angle==='side'&&revision>=3&&!person.neutralRegistration){
  const clipped=ctx.getImageData(0,0,width,canvas.height);
  photoJaw=restoreMaskChin(clipped,pose,person.facing,left,top);
  if(photoJaw)ctx.putImageData(clipped,0,0);
 }
 const result={canvas,x:left,y:top,tones,coverage,edges,photoJaw,frontEdge,rear:angle==='back'};cache.set(person,result);return result;
}

// A low neckline can expose a section below the T-shirt in the source
// photo. Only bridge the space between visible sides of the dressed body,
// inside the source silhouette. Open background beside a shoulder stays clear.
export function joinNeck(ctx,pad,pose,neck){
 if(!neck?.tones.length)return;
 const {face,w,h,raw,origin,length}=pose;
 const x0=Math.max(0,Math.floor(face.x-face.w*.56)),x1=Math.min(w,Math.ceil(face.x+face.w*1.56));
 const y0=Math.max(0,Math.floor(face.y+face.h*.77)),y1=Math.min(h,Math.ceil(origin.y+length*.32));
 const width=x1-x0,height=y1-y0;
 if(width<1||height<1)return;
 ctx.save();ctx.resetTransform();
 const frame=ctx.getImageData(pad+x0,y0,width,height),d=frame.data;
 const bounds=[];
 for(let y=0;y<height;y++){
  let l=width,r=-1;
  for(let x=0;x<width;x++)if(d[4*(y*width+x)+3]>130){l=Math.min(l,x);r=x;}
  bounds.push(r>=l?[l,r]:null);
 }
 const median=[0,1,2].map(c=>{
  const channel=neck.tones.map(t=>t.rgb[c]).sort((a,b)=>a-b);
  return channel[Math.floor(channel.length/2)];
 });
 const colors=Array.from({length:width},(_,x)=>{
  let sum=[0,0,0],weight=0;
  for(const {x:px,rgb} of neck.tones){
   const blend=1/(1+((px-x0-x)/(face.w*.11))**2)**2;
   for(let c=0;c<3;c++)sum[c]+=Math.max(median[c]-14,Math.min(median[c]+14,rgb[c]))*blend;
   weight+=blend;
  }
  return sum.map(v=>v/weight);
 });
 // The nape meets a low collar from above. A shoulder seam or a single
 // antialiased pixel can have its own row bounds before the cloth spans
 // the whole neck. Retain the vertical connection in supported columns.
 const bottomEdge=new Int32Array(width).fill(-1);
 if(neck.rear){
  for(let x=0;x<width;x++){
   let y=height-1;
   while(y>=0&&d[4*(y*width+x)+3]<=180)y--;
   while(y>=0&&d[4*(y*width+x)+3]>180)y--;
   bottomEdge[x]=y+1;
  }
 }
 const previousSkin=Array(width).fill(null);
 let previous=-1;
 for(let y=0;y<height;y++){
  let span=bounds[y];
  if(span)previous=y;
  else{
   if(previous<0)continue;
   let next=y+1;while(next<height&&!bounds[next])next++;
   if(next>=height||next-previous>face.h*.45)continue;
   const t=(y-previous)/(next-previous);
   span=bounds[previous].map((v,i)=>v+(bounds[next][i]-v)*t);
  }
  const throat=neck.edges?.get(y+y0);
  for(let x=neck.rear?0:Math.ceil(span[0]);x<=(neck.rear?width-1:Math.floor(span[1]));x++){
   if(throat&&(x+x0<throat[0]+1||x+x0>throat[1]-1))continue;
   const jaw=neck.photoJaw;
   if(jaw&&x+x0>=jaw.x&&x+x0<jaw.x+jaw.width&&y+y0>=jaw.y&&y+y0<jaw.y+jaw.height)continue;
   if(neck.rear&&(x<span[0]||x>span[1])&&
      (bottomEdge[x]<=y||bottomEdge[x]-y>face.h*.18||y0+y<face.y+face.h))continue;
   const i=4*(y*width+x),existing=d[i+3]/255;
   if(existing>.995){
    if(d[i]>d[i+1]+6&&median.every((v,c)=>Math.abs(v-d[i+c])<28))
     previousSkin[x]={y,rgb:[d[i],d[i+1],d[i+2]]};
    continue;
   }
   const source=raw[4*((y0+y)*w+x0+x)+3]/255*(neck.coverage?.(x0+x,y0+y)??1);
   if(source<.05)continue;
   const fill=source*(1-existing),total=existing+fill;
   const prior=previousSkin[x],blend=prior?Math.max(0,1-(y-prior.y)/(face.h*.27)):0;
   for(let c=0;c<3;c++){
    const color=colors[x][c]*(1-blend)+(prior?prior.rgb[c]*blend:0);
    d[i+c]=(d[i+c]*existing+color*fill)/total;
   }
   d[i+3]=total*255;
  }
 }
 if(neck.roundShoulders)blendCollarCorners(frame,x0,y0,face,neck);
 ctx.putImageData(frame,pad+x0,y0);
 ctx.restore();
}
