// Fitting sheets use one contrasting screen color across all three panels.
import {cached,isolate,loadBitmap,surface} from './photo-cutout.js';

const legacyCache=new Map();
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

export function clearOldStudio(data,w,h,card=false){
 // Old renders used a charcoal studio with different brightness on the wall and floor.
 // Estimate its color separately on every row, and only follow it inward from the frame.
 const mask=new Uint8Array(w*h),queue=new Int32Array(w*h);
 let compatible=0;
 for(let y=0;y<h;y++){
  const left=sampleSide(data,w,y,false),right=sampleSide(data,w,y,true);
  for(const color of [left,right]){
   // Bright studio paper needs an edge-connected matte as well. A product mask
   // can split a pale shirt into pieces and discard the head above it.
   const high=Math.max(...color),low=Math.min(...color);
   if((high<90||card&&low>165)&&high-low<26)compatible++;
  }
  // Card-sized dark garments can be just a few values away from the studio wall.
  let tolerance=0;
  if(card){
   const noise=[.025,.04,.055,.075,.925,.945,.96,.975].map(t=>{
    const i=(y*w+Math.round((w-1)*t))*4;
    return Math.max(...left.map((v,c)=>Math.abs(data[i+c]-(v*(1-t)+right[c]*t))));
   }).sort((a,b)=>a-b);
   tolerance=Math.min(14,(Math.min(...left,...right)>165?9:1.5)+noise[5]*1.8);
  }
  for(let x=0;x<w;x++){
   const p=y*w+x,i=p*4,t=x/(w-1);
   let above=0,below=0;
   for(let c=0;c<3;c++){
    const delta=data[i+c]-(left[c]*(1-t)+right[c]*t);
    above=Math.max(above,delta);below=Math.max(below,-delta);
   }
   if(above<=(card?tolerance:(y>h*.93?30:15))&&below<=(card?tolerance:17))mask[p]=1;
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
 // Remove just the paper mixed into antialiased edges of dark hair or cloth.
 // Estimate opacity against a nearby opaque foreground sample. Use a frozen
 // source so that one corrected pixel cannot influence the next.
 if(card&&Math.min(...sampleSide(data,w,Math.floor(h/2),false))>165){
  const original=new Uint8ClampedArray(data);
  const depth=new Uint8Array(w*h);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   const p=y*w+x;
   if(mask[p])depth[p]=Math.min(8,1+Math.min(depth[p-1],depth[p-w]));
  }
  for(let y=h-2;y>0;y--)for(let x=w-2;x>0;x--){
   const p=y*w+x;
   if(mask[p])depth[p]=Math.min(depth[p],1+Math.min(depth[p+1],depth[p+w]));
  }
  for(let y=3;y<h-3;y++){
   const bg=sampleSide(original,w,y,false);
   for(let x=3;x<w-3;x++){
    const p=y*w+x,k=4*p;
    if(depth[p]===0||depth[p]>3)continue;
    let inside=p,score=0;
    for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1],[-1,1],[1,-1]]){
     const q=p+3*dx+3*w*dy;
     if(depth[q]<=depth[p])continue;
     const delta=bg[1]-original[4*q+1];
     const value=(depth[q]-depth[p])*.5+delta;
     if(value>score){score=value;inside=q;}
    }
    const i=4*inside,contrast=bg[1]-original[i+1],lift=original[k+1]-original[i+1];
    if(contrast<55||lift<12)continue;
    const a=clamp((bg[1]-original[k+1])/contrast);
    // A continuous unmix retains fine anti-aliasing at white-to-dark edges.
    if(a<.045){data[k+3]=0;continue;}
    for(let c=0;c<3;c++)data[k+c]=bg[c]+(original[k+c]-bg[c])/a;
    data[k+3]=Math.min(data[k+3],255*a);
   }
  }
 }
 return true;
}

export function clearPortraitBackground(canvas,key,precise=false){
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d',{willReadFrequently:true});
 const pixels=ctx.getImageData(0,0,w,h),data=pixels.data;
 let clear=0;
 for(let i=3;i<data.length;i+=4)if(data[i]<16)clear++;
 if(clear<w*h*.05){
  if(!key){if(!clearOldStudio(data,w,h,precise))return null;}
  else if(clearScreen(data,key)<w*h*.16){
   // Some outputs can arrive with a neutral studio even when a key was requested.
   data.set(ctx.getImageData(0,0,w,h).data);
   if(!clearOldStudio(data,w,h,precise))return null;
  }
 }
 ctx.putImageData(pixels,0,0);
 return true;
}

export function framePortrait(canvas,lossless=false,onFrame){
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');
 const data=ctx.getImageData(0,0,w,h).data;
 let left=w,top=h,right=-1,bottom=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(data[(y*w+x)*4+3]<96)continue;
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 if(right<=left||bottom-top<h*.45)return null;
 // Match the stock photos' ground line and margins, uniformly scaling all body parts.
 const out=surface(w,h),factor=Math.min(h*.95/(bottom-top+1),w*.96/(right-left+1));
 const y=h*.975-(bottom+1)*factor;
 onFrame?.(factor,y);
 out.getContext('2d').drawImage(canvas,w/2-(left+right+1)/2*factor,y,w*factor,h*factor);
 return lossless?out.toDataURL('image/png'):out.toDataURL('image/webp',.94);
}
export function preparePortrait(canvas,key,precise=false){
 return clearPortraitBackground(canvas,key,precise)?framePortrait(canvas):null;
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

const cardCache=new Map();
export function cardPortrait(src){
 return cached(cardCache,src,async()=>{
  const image=await loadBitmap(src),ratio=Math.min(1,600/Math.max(image.width,image.height));
  const w=Math.max(1,Math.round(image.width*ratio)),h=Math.max(1,Math.round(image.height*ratio));
  const c=surface(w,h),ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h),data=pixels.data;
  let clear=0;
  for(let i=3;i<data.length;i+=4)if(data[i]<16)clear++;
  if(clear<w*h*.05){
   if(!clearOldStudio(data,w,h,true)){
    const region=isolate(pixels);
    if(!region)return src;
    for(let i=0;i<region.mask.length;i++)if(!region.mask[i])data[4*i+3]=0;
   }
   ctx.putImageData(pixels,0,0);
  }
  let top=h,bottom=-1,left=w,right=-1;
  for(let y=0;y<h;y++){
   let first=w,last=-1,count=0;
   for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>=96){
    first=Math.min(first,x);last=x;count++;
   }
   if(count<2)continue;
   top=Math.min(top,y);bottom=y;left=Math.min(left,first);right=Math.max(right,last);
  }
  if(bottom<=top||right<=left)return src;
  const width=right-left+1,height=bottom-top+1,scale=Math.min(306/height,234/width);
  const out=surface(240,320);
  out.getContext('2d').drawImage(c,left,top,width,height,(240-width*scale)/2,313-height*scale,width*scale,height*scale);
  return out.toDataURL('image/png');
 },32);
}

const detailRegions={
 '아우터':[79,67,80,83],'상의':[105,69,30,47],'하의':[90,170,60,80],
 '신발':[86,276,68,39],'모자':[94,6,52,38]
};
const detailCache=new Map();
export function paintGarmentDetails(root){
 for(const image of root.querySelectorAll('img.archived-detail')){
  const src=image.getAttribute('src'),slot=image.dataset.detailSlot,region=detailRegions[slot];
  if(!region)continue;
  cached(detailCache,slot+'|'+src,async()=>{
   const normalized=await cardPortrait(src),bitmap=await loadBitmap(normalized);
   const [x,y,w,h]=region,canvas=surface(w*3,h*3);
   canvas.getContext('2d').drawImage(bitmap,x*bitmap.width/240,y*bitmap.height/320,w*bitmap.width/240,h*bitmap.height/320,0,0,canvas.width,canvas.height);
   return canvas.toDataURL('image/webp',.9);
  },28).then(crop=>{
   if(image.isConnected&&image.getAttribute('src')===src){image.src=crop;image.classList.remove('archived-detail');}
  }).catch(()=>{/* The original outfit remains visible if the crop cannot be decoded. */});
 }
}
