// Product photos stay on the device. Keep original pixels inside the silhouette.
const bitmapCache=new Map(),cutoutCache=new Map();
export function cached(map,key,create,limit=16){
 if(map.has(key))return map.get(key);
 const next=Promise.resolve().then(create);
 map.set(key,next);
 if(map.size>limit)map.delete(map.keys().next().value);
 next.catch(()=>{if(map.get(key)===next)map.delete(key)});
 return next;
}
export const loadBitmap=src=>cached(bitmapCache,src,()=>new Promise((resolve,reject)=>{
 const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('상품 사진을 읽을 수 없어요.'));img.src=src;
}));
export function surface(w,h){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;
}
function edgePalette(bytes,w,h){
 const bins=new Map();
 function sample(x,y){
  const k=(y*w+x)*4,r=bytes[k],g=bytes[k+1],b=bytes[k+2];
  if(bytes[k+3]<100)return;
  const key=((r>>4)<<8)|((g>>4)<<4)|(b>>4);
  const a=bins.get(key)||[0,0,0,0];a[0]+=r;a[1]+=g;a[2]+=b;a[3]++;bins.set(key,a);
 }
 const step=Math.max(1,Math.floor(Math.min(w,h)/120));
 for(let x=0;x<w;x+=step){sample(x,0);sample(x,h-1);}
 for(let y=0;y<h;y+=step){sample(0,y);sample(w-1,y);}
 const colors=[...bins.values()].sort((a,b)=>b[3]-a[3]);
 return colors.filter((a,i)=>i<4&&a[3]>=colors[0][3]*.18).map(a=>a.slice(0,3).map(c=>c/a[3]));
}
function adjacent(index,w,h,visit){
 const x=index%w;
 if(x)visit(index-1);if(x+1<w)visit(index+1);
 if(index>=w)visit(index-w);if(index<(h-1)*w)visit(index+w);
}
export function isolate(image,paired=false){
 const {data,w=image.width,h=image.height}=image,n=w*h;
 const mask=new Uint8Array(n),queue=new Int32Array(n);
 let transparent=0;
 for(let i=0;i<n;i++)if(data[i*4+3]<32)transparent++;
 if(transparent>n*.045){
  for(let i=0;i<n;i++)mask[i]=data[4*i+3]>30?1:0;
 }else{
  const palette=edgePalette(data,w,h);
  const contrast=[];
  const distance=(k,c)=>Math.max(Math.abs(data[k]-c[0]),Math.abs(data[k+1]-c[1]),Math.abs(data[k+2]-c[2]));
  for(let y=Math.floor(h*.25);y<h*.72;y+=8)for(let x=Math.floor(w*.3);x<w*.7;x+=8){
   if(palette[0])contrast.push(distance((y*w+x)*4,palette[0]));
  }
  contrast.sort((a,b)=>a-b);
  // White cotton on an off-white sweep can be just a few RGB levels apart.
  // Increase tolerance only when the garment really contrasts with its background.
  const threshold=Math.min(62,Math.max(3,(contrast[Math.floor(contrast.length*.58)]||0)*.31));
  const colors=palette.filter((c,i)=>i===0||Math.max(...c.map((v,j)=>Math.abs(v-palette[0][j])))<38);

  for(let i=0;i<n;i++){
   const k=i*4;
   const same=colors.some(c=>distance(k,c)<=threshold);
   mask[i]=same?0:1;
  }
  // Only remove backdrop connected to the frame, preserving pale fabric inside seams.
  let tail=0,head=0;
  function enqueue(i){if(mask[i]===0){mask[i]=2;queue[tail++]=i;}}
  for(let x=0;x<w;x++){enqueue(x);enqueue(n-w+x);}
  for(let y=0;y<h;y++){enqueue(y*w);enqueue(y*w+w-1);}
  while(head<tail)adjacent(queue[head++],w,h,enqueue);
  // Bent sleeves may enclose part of a studio backdrop. Remove large
  // backdrop-coloured pockets beside the body without erasing light cloth.
  if(['outer','top','bottom'].includes(paired)&&threshold>18){
   for(let start=0;start<n;start++){
    if(mask[start]!==0)continue;
    head=0;tail=0;enqueue(start);
    let lo=w,hi=0,base=0,background=0;
    while(head<tail){
     const j=queue[head++],x=j%w,y=Math.floor(j/w);
     lo=Math.min(lo,x);hi=Math.max(hi,x);base=Math.max(base,y);
     if(distance(j*4,palette[0])<9)background++;
     adjacent(j,w,h,enqueue);
    }
    const lateral=(lo+hi)/2<w*.32||(lo+hi)/2>w*.68;
    const center=(lo+hi)/(2*w);
    const hole=paired==='bottom'
     ?center>.30&&center<.70&&base>h*.35&&tail>n*.00035&&background>tail*.72
     :tail>n*.002&&background>tail*.68&&(lateral||base>h*.72);
    if(!hole)for(let k=0;k<tail;k++)mask[queue[k]]=1;
   }
  }
  for(let i=0;i<n;i++)mask[i]=mask[i]===2?0:1;
 }
 // Separate the garment from badges, watermarks and other disconnected objects.
 const groups=[];
 for(let i=0;i<n;i++)if(mask[i]===1){
  let head=0,tail=1,left=w,right=0,top=h,bottom=0;mask[i]=2;queue[0]=i;
  const enqueue=j=>{if(mask[j]===1){mask[j]=2;queue[tail++]=j;}};
  while(head<tail){const j=queue[head++],x=j%w,y=(j/w)|0;
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   adjacent(j,w,h,enqueue);
  }
  if(tail>n*.003)groups.push({pixels:queue.slice(0,tail),left,right,top,bottom});
 }
 groups.sort((a,b)=>b.pixels.length-a.pixels.length);
 const first=groups[0];if(!first)return null;
 const keep=groups.filter((g,i)=>{
  if(i===0)return true;
  if(!paired||paired==='top'||paired==='bottom'||i!==1||g.pixels.length<first.pixels.length*.17)return false;
  if(paired!=='outer')return true;
  // An unzipped jacket can consist of two separate foreground components.
  const overlap=Math.min(first.bottom,g.bottom)-Math.max(first.top,g.top)+1;
  const separated=g.right<first.left+w*.09||first.right<g.left+w*.09;
  return separated&&overlap>Math.max(first.bottom-first.top,g.bottom-g.top)*.64;
 });
 mask.fill(0);let left=w,top=h,right=0,bottom=0;
 for(const g of keep){
  for(const i of g.pixels)mask[i]=1;
  left=Math.min(left,g.left);right=Math.max(right,g.right);top=Math.min(top,g.top);bottom=Math.max(bottom,g.bottom);
 }
 if(first.pixels.length/n>.94||first.pixels.length/n<.016)return null;
 return {mask,left,top,width:right-left+1,height:bottom-top+1};
}
export function productCutout(src,paired=false){
 return cached(cutoutCache,src+'|'+paired,async()=>{
  const img=await loadBitmap(src),scale=Math.min(1,720/Math.max(img.width,img.height));
  const c=surface(Math.max(1,Math.round(img.width*scale)),Math.max(1,Math.round(img.height*scale)));
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,c.width,c.height);
  const raw=ctx.getImageData(0,0,c.width,c.height),region=isolate(raw,paired);
  if(!region)return {image:c,clear:false};
  const {mask,left,top,width,height}=region;
  for(let i=0;i<mask.length;i++)if(!mask[i])raw.data[i*4+3]=0;
  ctx.putImageData(raw,0,0);
  const cut=surface(width,height);cut.getContext('2d').drawImage(c,left,top,width,height,0,0,width,height);
  return {image:cut,clear:true};
 },12);
}
