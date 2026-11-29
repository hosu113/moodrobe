// Register a saved photograph at the face, independently of its crop, hat or collar.
import {surface} from './photo-cutout.js';

const templates=new WeakMap();
const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));

function luminance(pixels,x,y){
 const {data,width,height}=pixels;
 x=Math.round(x);y=Math.round(y);
 if(x<0||y<0||x>=width||y>=height)return 112;
 const i=4*(y*width+x),a=data[i+3]/255;
 return 112+(0.299*data[i]+0.587*data[i+1]+0.114*data[i+2]-112)*a;
}
function napeLine(image,cx,top,height){
 const {data,width:w,height:h}=image,found=[];
 for(let col=-3;col<=3;col++){
  const x=Math.round(cx+col*height*.003);
  if(x<0||x>=w)continue;
  const first=Math.max(1,Math.floor(top+height*.075)),last=Math.min(h-3,Math.ceil(top+height*.169));
  let dark=0,run=0;
  for(let y=first;y<=last;y++){
   const i=(y*w+x)*4,r=data[i],g=data[i+1],b=data[i+2];
   if(data[i+3]<110){dark=0;run=0;continue;}
   if(r<100&&g<87&&b<84){dark++;run=0;continue;}
   if(dark<3||r<86||r-g<6||r-b<13){run=0;continue;}
   if(++run>=3){found.push(y-2);break;}
  }
 }
 if(found.length<4)return null;
 found.sort((a,b)=>a-b);return found[Math.floor(found.length*.65)];
}
function referencePatch(head,angle){
 let patch=templates.get(head.image);
 if(patch)return patch;
 const [left,top,w,h]=head.box,c=surface(w,h),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(head.image,0,0,w,h);
 const image=ctx.getImageData(0,0,w,h),[cx,jaw,floor]=head.anchor,height=floor-head.top;
 const points=[];
 const front=angle==='front',back=angle==='back';
 // Eyes, nose, lips and chin carry much more reliable position than the collar.
 // Side and rear views also use the outer silhouette of the hair and nape.
 const xMin=front?-.033:-.060,xMax=front?.033:.057;
 const yMin=front?-.063:back?-.094:-.076,yMax=front?-.003:.001;
 for(let row=0;row<13;row++)for(let col=0;col<15;col++){
  const dx=xMin+(xMax-xMin)*col/14,dy=yMin+(yMax-yMin)*row/12;
  points.push([dx,dy,luminance(image,cx-left+dx*height,jaw-top+dy*height)]);
 }
 const avg=points.reduce((a,p)=>a+p[2],0)/points.length;
 let norm=0;
 for(const p of points){p[2]-=avg;norm+=p[2]*p[2];}
 const nape=angle==='back'?napeLine(image,cx-left,head.top-top,height):null;
 patch={points,norm:Math.sqrt(norm),jawFraction:(jaw-head.top)/height,
  napeOffset:nape===null?null:(nape+top-jaw)/height};
 templates.set(head.image,patch);return patch;
}
export function registerSavedFace(s,reference,angle){
 const {points,norm,jawFraction,napeOffset}=referencePatch(reference,angle);
 const height=s.height,priorX=s.cx,priorY=.7*(s.top+height*jawFraction)+.3*s.jaw;
 if(angle==='back'){
  const nape=napeOffset===null?null:napeLine(s.pixels,s.cx,s.top,height);
  const jaw=nape===null?s.jaw:clamp(nape-height*napeOffset,s.jaw-.028*height,s.jaw+.028*height);
  return {...s,jaw,faceScale:height};
 }
 let best=null;
 function consider(cx,jaw,size){
  if(angle==='side'&&Math.abs(jaw-priorY)>height*.022)return;
  let total=0,sumSq=0,cross=0;
  for(const [dx,dy,value] of points){
   const sample=luminance(s.pixels,cx+dx*size,jaw+dy*size);
   total+=sample;sumSq+=sample*sample;cross+=sample*value;
  }
  const sd=Math.sqrt(Math.max(1,sumSq-total*total/points.length));
  const similarity=cross/(norm*sd||1);
  const score=similarity-.026*Math.abs(cx-priorX)/(.035*height)-.019*Math.abs(jaw-priorY)/(.035*height)-.024*Math.abs(size/height-1);
  if(!best||score>best.score)best={cx,jaw,size,score,similarity};
 }
 for(const f of [.82,.94,1.06,1.18]){
  for(let y=-.039;y<=.0391;y+=.0065)for(let x=-.036;x<=.0361;x+=.006)
   consider(priorX+x*height,priorY+y*height,f*height);
 }
 for(const step of [.0024,.001]){
  const {cx,jaw,size}=best;
  for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)for(const k of [-1,0,1])
   consider(cx+i*step*height,jaw+j*step*height,size*(1+k*step*11));
 }
 // Featureless rear views or occluded faces still use the physical head proportions.
 if(best.similarity<.22)return {...s,jaw:priorY,cx:priorX,faceScale:height};
 return {...s,jaw:best.jaw,cx:best.cx,faceScale:best.size};
}
// A saved bob may cover fabric or extend into empty space on both sides
// of a shorter selected haircut. Test the actual shoulder colour on each
// side. Retain its photographic texture below the shoulder, clear only hair
// backed by studio above it.
function clearFormerBob(ctx,s,head){
 const c=head.image,headCanvas=surface(head.box[2],head.box[3]),hc=headCanvas.getContext('2d');
 hc.drawImage(c,0,0,headCanvas.width,headCanvas.height);
 const hp=hc.getImageData(0,0,headCanvas.width,headCanvas.height).data;
 const hs=head.anchor[2]-head.top,hy=Math.round(head.anchor[1]+hs*.017-head.box[1]);
 if(hy<0||hy>=headCanvas.height)return;
 // Different head crops may include transparent canvas outside their source.
 let covered=0;
 for(const side of [-1,1])for(let n=.038;n<.063;n+=.003){
  const hx=Math.round(head.anchor[0]+hs*n*side-head.box[0]);
  if(hx>=0&&hx<headCanvas.width&&hp[4*(hy*headCanvas.width+hx)+3]>150)covered++;
 }
 if(covered>5)return;
 const scale=s.faceScale||s.height,w=s.canvas.width,h=s.canvas.height;
 const start=Math.max(0,Math.floor(s.jaw-scale*.043)),end=Math.min(h,Math.ceil(s.jaw+scale*.080));
 const img=ctx.getImageData(0,start,w,end-start),source=new Uint8ClampedArray(img.data),data=img.data;
 const hair=k=>source[k+3]>75&&source[k]<136&&source[k+1]<115&&source[k+2]<109&&
  source[k]-source[k+1]>3&&source[k+1]-source[k+2]>-4;
 for(const side of [-1,1]){
  const at=(y,u)=>4*((clamp(y,start,end-1)-start)*w+clamp(Math.round(s.cx+side*u),0,w-1));
  const from=Math.floor(scale*.012),limit=Math.ceil(scale*.083);
  let donor=0;
  for(let y=Math.round(s.jaw);y<s.jaw+.015*scale;y+=2)
   for(let u=scale*.039;u<scale*.060;u+=2)if(hair(at(y,u)))donor++;
  if(donor<Math.max(3,scale*scale*.000030))continue;
  // The shoulder is already visible just outside the old hairstyle. Extend
  // that actual slope beneath the occluded area.
  const garmentTop=u=>{
   for(let y=start;y<end-2;y++){
    const i=at(y,u),j=at(y+2,u);
    if(source[i+3]>120&&source[j+3]>165&&!hair(i)&&!hair(j))return y;
   }
   return end-1;
  };
  const us=[.067,.073,.079,.085].map(v=>Math.round(v*scale));
  const ys=us.map(garmentTop),m=clamp((ys[3]-ys[0])/(us[3]-us[0]),0,1.25);
  const anchorY=(ys[0]+ys[1]+ys[2]+ys[3])/4,anchorU=(us[0]+us[1]+us[2]+us[3])/4;
  const shoulder=u=>anchorY+(u-anchorU)*m;
  // Find where brown strands actually stop near the nape; a black lapel
  // farther down can share their hue and must retain its own texture.
  let tip=Math.round(s.jaw);
  for(let y=Math.round(s.jaw);y<Math.min(end-1,s.jaw+.05*scale);y++){
   let count=0;
   for(let u=Math.round(scale*.026);u<=Math.round(scale*.043);u++){
    const k=at(y,u);if(hair(k)&&source[k]-source[k+1]>7)count++;
   }
   if(count<scale*.005&&y>tip+2)break;
   if(count>=scale*.005)tip=y;
  }
  const skin=k=>source[k+3]>100&&source[k]>98&&source[k]-source[k+1]>18&&source[k+1]-source[k+2]>10;
  const skinEdge=[];
  for(let y=start;y<end;y++){
   let u=from;
   for(;u<scale*.043;u++){if(!skin(at(y,u))&&!skin(at(y,u+1)))break;}
   skinEdge.push(u);
  }
  for(let y=start;y<Math.min(end,tip+4);y++){
   const i=y-start,inner=[-2,-1,0,1,2].map(v=>skinEdge[clamp(i+v,0,skinEdge.length-1)]).sort((a,b)=>a-b)[2];
   const tipFeather=clamp((tip+4-y)/4,0,1);
   for(let u=Math.max(from,Math.floor(inner)-1);u<=limit;u++){
    const k=at(y,u),below=y-shoulder(u);
    // Above the natural shoulder the remaining paper and hair are empty studio.
    // Below it, keep all intact garment pixels and restore the hidden region
    // from the same fabric and the same depth under the sloping silhouette.
    const skinFeather=clamp((u-inner+1)/2,0,1),amount=tipFeather*skinFeather;
    if(below<0){
     data[k+3]*=1-amount*clamp(-below,0,1);continue;
    }
    if(!hair(k))continue;
    const du=us[0]+Math.round(Math.max(0,us[0]-u)*.20);
    const d=at(Math.round(shoulder(du)+below+1),du);
    for(let channel=0;channel<4;channel++)data[k+channel]+=amount*(source[d+channel]-data[k+channel]);
   }
  }
 }
 ctx.putImageData(img,0,start);
}
export function savedBody(s,angle,shortHairReference){
 const {width:w,height:h}=s.canvas,c=surface(w,h),ctx=c.getContext('2d');
 ctx.drawImage(s.canvas,0,0);
 if(shortHairReference&&angle==='front')clearFormerBob(ctx,s,shortHairReference);
 const scale=s.faceScale||s.height,radius=scale*(angle==='side'?.071:.059);
 const low=Math.max(0,Math.floor(s.jaw-scale*.048)),high=Math.min(h,Math.ceil(s.jaw+scale*.026));
 const trimTop=Math.max(0,Math.floor(s.jaw-scale*(angle==='front'?.039:.008))),trimEnd=Math.min(h,Math.ceil(s.jaw+scale*.115));
 const silhouette=ctx.getImageData(0,trimTop,w,trimEnd-trimTop).data;
 ctx.clearRect(0,0,w,low);
 const band=ctx.getImageData(0,low,w,high-low);
 for(let y=low;y<high;y++)for(let x=0;x<w;x++){
  const u=Math.abs(x-s.cx)/radius;
  // At the center the complete photographed chin ends above this feather.
  // At the edges a raised collar/hood may extend above the jaw.
  const outside=clamp((u-.64)/.44,0,1);
  const start=s.jaw+scale*(-.003-.035*outside),end=start+scale*.003;
  const t=clamp((y-start)/(end-start),0,1);
  band.data[((y-low)*w+x)*4+3]*=t*t*(3-2*t);
 }
 ctx.putImageData(band,0,low);
 const anchor=[s.cx,s.jaw,s.bottom];
 // The original garment photograph owns the entire lower neck and opening.
 // The selected jaw is already opaque on a full body underlay. Blend the two
 // photographs once across real skin, before the opening in the shirt or hood.
 const offset=angle==='back'?.003:.005;
 const from=Math.max(0,Math.round(s.jaw+scale*offset));
 const length=Math.max(3,Math.round(scale*(angle==='back'?.006:.016)));
 const end=Math.min(h,Math.ceil(s.jaw+scale*.115));
 const patch=surface(w,end-from),oc=patch.getContext('2d');
 oc.drawImage(c,0,from,w,end-from,0,0,w,end-from);
 const blend=oc.getImageData(0,0,w,length);
 for(let y=0;y<length;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4+3,t=y/(length-1);
  blend.data[i]*=t*t*(3-2*t);
 }
 oc.putImageData(blend,0,0);
 // Source-over alone leaves any part of a wide selected neck hanging in
 // the empty studio outside a narrower saved neckline. Trim that surplus
 // with the photograph's actual silhouette as the collar takes over.
 const trim=surface(w,trimEnd-trimTop),tc=trim.getContext('2d'),mask=tc.createImageData(w,trim.height);
 for(let y=0;y<trim.height;y++){
  const height=(trimTop+y-s.jaw)/scale;
  const taper=angle==='front'?clamp((.014-height)/.053,0,1):0;
  const inset=scale*.038*taper*taper*(3-2*taper);
  const alpha=clamp((y+1)/(scale*.007),0,1);
  for(let x=0;x<w;x++){
   const k=(y*w+x)*4+3;
   if(angle==='front'&&height<-.020)continue;
   const inner=x+Math.sign(s.cx-x)*Math.min(inset,Math.abs(s.cx-x));
   const lo=Math.floor(inner),hi=Math.min(w-1,lo+1),t=inner-lo;
   const expanded=silhouette[4*(y*w+lo)+3]*(1-t)+silhouette[4*(y*w+hi)+3]*t;
   mask.data[k]=(255-Math.max(silhouette[k],expanded))*alpha*alpha*(3-2*alpha);
  }
 }
 tc.putImageData(mask,0,0);
 const box=[0,from,w,end-from];
 return {image:c,box:[0,0,w,h],anchor,collar:{image:patch,box,anchor},trim:{image:trim,box:[0,trimTop,w,trim.height],anchor}};
}
