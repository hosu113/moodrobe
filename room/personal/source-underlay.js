// Restore continuous cloth coverage inside the photographed silhouette. The
// source supplies the actual arm/leg outline and low-frequency lighting; new
// garment fabric supplies the colour and weave, including at the joints.
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const samples=new WeakMap();
function fabric(texture){
 const image=texture.image;
 if(samples.has(image))return samples.get(image);
 const zone=texture.zones?.fabric||[.37,.39,.24,.22];
 const c=document.createElement('canvas');c.width=c.height=28;
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,zone[0]*image.width,zone[1]*image.height,zone[2]*image.width,zone[3]*image.height,0,0,28,28);
 const pixels=ctx.getImageData(0,0,28,28).data,mean=[0,0,0];let count=0;
 for(let k=0;k<pixels.length;k+=4)if(pixels[k+3]>160){
  count++;for(let ch=0;ch<3;ch++)mean[ch]+=pixels[k+ch];
 }
 for(let ch=0;ch<3;ch++)mean[ch]=count?mean[ch]/count:84;
 const sample={pixels,mean};samples.set(image,sample);return sample;
}
function segmentDistance(x,y,a,b){
 const dx=b.x-a.x,dy=b.y-a.y,t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
 return Math.hypot(x-a.x-t*dx,y-a.y-t*dy);
}
export function sourceUnderlay(person,textures,covered={}){
 const {canvas,landmarks,headBox}=person,w=canvas.width,h=canvas.height;
 const p=landmarks.map(v=>({x:v.x*w,y:v.y*h}));
 const left=p[11],right=p[12],shoulderY=(left.y+right.y)/2,hipY=(p[23].y+p[24].y)/2;
 const length=Math.max(6,Math.hypot((left.x+right.x-p[23].x-p[24].x)/2,hipY-shoulderY));
 const top=fabric(textures.outer||textures.top),pants=fabric(textures.bottom);
 const out=document.createElement('canvas');out.width=w;out.height=h;
 const ctx=out.getContext('2d'),src=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const pixels=ctx.createImageData(w,h),dest=pixels.data;
 // A local mean suppresses the original printed logo, zipper, pocket and
 // colour blocking, while lighting changes across elbows and knees survive.
 const stride=w+1,lum=new Float32Array(stride*(h+1)),weight=new Float32Array(lum.length);
 for(let y=0;y<h;y++){
  let sum=0,n=0;
  for(let x=0;x<w;x++){
   const k=(y*w+x)*4,i=(y+1)*stride+x+1,a=src[k+3]/255;
   sum+=(src[k]*.24+src[k+1]*.58+src[k+2]*.18)*a;n+=a;
   lum[i]=lum[i-stride]+sum;weight[i]=weight[i-stride]+n;
  }
 }
 const average=(x,y,r)=>{
  const a=Math.max(0,x-r),b=Math.min(w,x+r+1),t=Math.max(0,y-r)*stride,u=Math.min(h,y+r+1)*stride;
  const sum=tab=>tab[u+b]-tab[u+a]-tab[t+b]+tab[t+a];
  return sum(lum)/Math.max(.01,sum(weight));
 };
 const radius=Math.max(2,Math.round(length*.033)),tile=Math.max(13,length*.23),hem=hipY+length*.05;
 const headBottom=headBox?(headBox.y+headBox.height)*h:shoulderY-length*.16;
 const neck=Math.min(shoulderY-length*.13,headBottom+length*.02);
 for(let y=Math.max(0,Math.floor(neck));y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;if(src[i+3]<8)continue;
  // Leave the perimeter to the selected garment. A raised wrist or the
  // ankle gap cannot inherit a piece of an earlier coat or another person.
  const along=clamp((y-shoulderY)/(hipY-shoulderY||1),0,1);
  const lx=p[11].x+(p[23].x-p[11].x)*along,rx=p[12].x+(p[24].x-p[12].x)*along;
  const core=y<=hem&&Math.abs(x-(lx+rx)/2)<Math.max(length*.09,Math.abs(rx-lx)*.42);
  let arm=false,leg=false;
  for(const s of [0,1]){
   const armDistance=Math.min(segmentDistance(x,y,p[11+s],p[13+s]),segmentDistance(x,y,p[13+s],p[15+s]));
   if(armDistance<length*.082&&y<=Math.max(p[11+s].y,p[13+s].y,p[15+s].y)+length*.025)arm=true;
   const lowerDistance=Math.min(segmentDistance(x,y,p[23+s],p[25+s]),segmentDistance(x,y,p[25+s],p[27+s]));
   if(y>=hipY&&y<p[27+s].y-length*.07&&lowerDistance<length*.088)leg=true;
  }
  if(!core&&!arm&&!leg)continue;
  const upper=arm||core;
  if(upper?covered.upper:covered.lower)continue;
  const material=upper?top:pants;
  const smooth=average(x,y,radius),local=average(x,y,radius*4);
  const light=clamp(.96+(smooth-local)/260+(local-122)/1350,.72,1.18);
  const tx=Math.floor(x/tile*28)%28,ty=Math.floor(y/tile*28)%28,t=(ty*28+tx)*4;
  for(let ch=0;ch<3;ch++){
   const mean=material.mean[ch],weave=material.pixels[t+3]>128?material.pixels[t+ch]-mean:0;
   dest[i+ch]=(mean+weave*.22)*light;
  }
  dest[i+3]=src[i+3];
 }
 ctx.putImageData(pixels,0,0);
 return out;
}
