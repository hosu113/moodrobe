import {surface} from '../photo-cutout.js';

const bases=new WeakMap();
export function neckBase(person,pose,angle){
 if(bases.has(person))return bases.get(person);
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
 // Anchor each column at the actual jaw/skin boundary. A horizontal pivot
 // stretches the mask into a second chin or leaves a hole below its tip.
 const extra=Math.ceil(face.h*(angle==='back'?.15:.26));
 const canvas=surface(width,height+extra);
 const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
 const frame=ctx.createImageData(width,canvas.height),tones=[];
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
   if(y<=lastSkin){
    const native=4*((top+y)*w+left+x);
    for(let c=0;c<4;c++)frame.data[k+c]=raw[native+c];
   }else{
    const sample=4*((top+lastSkin)*w+left+x);
    for(let c=0;c<3;c++)frame.data[k+c]=raw[sample+c];
    frame.data[k+3]=Math.min(raw[sample+3],alpha(lastSkin));
   }
  }
 }
 ctx.putImageData(frame,0,0);
 ctx.globalCompositeOperation='destination-in';
 ctx.drawImage(person.canvas,-left,-top);
 const result={canvas,x:left,y:top,tones};bases.set(person,result);return result;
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
 const frame=ctx.getImageData(pad+x0,y0,width,height),d=frame.data;
 const bounds=[];
 for(let y=0;y<height;y++){
  let l=width,r=-1;
  for(let x=0;x<width;x++)if(d[4*(y*width+x)+3]>130){l=Math.min(l,x);r=x;}
  bounds.push(r>=l?[l,r]:null);
 }
 // Shoulder contours continue out from the nape. A source garment cropped
 // around longer hair can otherwise jump horizontally in a single row.
 for(let y=height-2;y>=0;y--){
  if(!bounds[y]||!bounds[y+1]||y+y0<face.y+face.h*.90||y+y0>origin.y)continue;
  bounds[y][0]=Math.min(bounds[y][0],bounds[y+1][0]+2.8);
  bounds[y][1]=Math.max(bounds[y][1],bounds[y+1][1]-2.8);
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
  for(let x=Math.ceil(span[0]);x<=Math.floor(span[1]);x++){
   const i=4*(y*width+x),existing=d[i+3]/255;
   if(existing>.995){
    if(d[i]>d[i+1]+6&&median.every((v,c)=>Math.abs(v-d[i+c])<28))
     previousSkin[x]={y,rgb:[d[i],d[i+1],d[i+2]]};
    continue;
   }
   const source=raw[4*((y0+y)*w+x0+x)+3]/255;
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
 ctx.putImageData(frame,pad+x0,y0);
}
