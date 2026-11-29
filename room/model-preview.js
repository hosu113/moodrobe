import {defaultProfile,escapeHTML} from './common.js';

// Keep a full-resolution source. The tinted layer is reused while a slider moves.
const sources=new Map(), pending=new WeakMap();
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));

function loadSource(src){
 if(sources.has(src))return sources.get(src);
 const promise=new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve({img,tint:null,color:null});
  img.onerror=()=>{sources.delete(src);reject(new Error('모델 사진을 불러오지 못했어요.'));};
  img.src=src;
 });
 sources.set(src,promise);
 if(sources.size>7)sources.delete(sources.keys().next().value);
 return promise;
}
function skinLayer(asset,color,source=asset.img.src){
 if(!/^#[0-9a-f]{6}$/i.test(color)||color===defaultProfile.skin)return asset.img;
 if(asset.color===color)return asset.tint;
 const img=asset.img,w=img.naturalWidth,h=img.naturalHeight;
 const layer=document.createElement('canvas');layer.width=w;layer.height=h;
 const ctx=layer.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
 const pixels=ctx.getImageData(0,0,w,h),data=pixels.data;
 const target=rgb(color),original=rgb(defaultProfile.skin);
 const gains=target.map((v,i)=>Math.pow(v/original[i],.86)-1);
 for(let y=0;y<h;y++){
  const v=y/h;
  const head=1-smooth(.176,.24,v);
  const arms=smooth(.23,.29,v)*(1-smooth(.58,.635,v));
  // Shorts and midi skirts expose skin below the hem.
  const legs=/\/(?:m-polo|w-denim|w-guest|w-family)\//.test(source)?smooth(.62,.70,v)*(1-smooth(.89,.96,v)):0;
  if(!head&&!arms&&!legs)continue;
  for(let x=0,k=y*w*4;x<w;x++,k+=4){
   if(data[k+3]<12)continue;
   const r=data[k],g=data[k+1],b=data[k+2],offset=Math.abs(x/w-.5);
   const region=Math.max(head,arms*smooth(.09,.19,offset),legs);
   const chroma=smooth(3,15,r-g)*smooth(0,10,g-b)*(1-smooth(83,118,r-g));
   const mask=region*chroma*smooth(28,62,r);
   if(mask<.008)continue;
   for(let c=0;c<3;c++)data[k+c]=data[k+c]*(1+gains[c]*mask);
  }
 }
 ctx.putImageData(pixels,0,0);asset.color=color;asset.tint=layer;return layer;
}

export function bodyDimensions(profile,stockyPhoto=false){
 const height=clamp(Number(profile.height)||165,140,210);
 const bmi=(Number(profile.weight)||50)/(height/100)**2;
 const mass=clamp((bmi-50/1.65**2)*.012,-.11,.23);
 const build=profile.build==='듬직' && !stockyPhoto ? .135 : profile.build==='보통' ? .043 : 0;
 const trunk=1+mass+build;
 // A single affine transform from the shoulder through the fingertips preserves
 // the arm's original line. The hip and upper thigh carry the extra volume too.
 const factors=[1,1,1+(trunk-1)*.10,trunk,trunk,
  1+.95*mass+1.03*build,1+.78*mass+.95*build,1+.48*mass+.55*build,1+.12*mass+.12*build,1];
 return {heightFraction:.76+(height-140)/70*.237,factors};
}
const landmarks=[0,.128,.166,.216,.624,.675,.748,.844,.952,1];
function widthAt(y,factors){
 let j=1;while(j<landmarks.length-1&&landmarks[j]<y)j++;
 const t=smooth(landmarks[j-1],landmarks[j],y);
 return factors[j-1]*(1-t)+factors[j]*t;
}
export function modelFigure(src,label,previewKey=''){
 return '<div class="body-display" role="img" aria-label="'+escapeHTML(label)+'" data-source="'+escapeHTML(src)+'"'+(previewKey?' data-preview-key="'+escapeHTML(previewKey)+'"':'')+'>'+(previewKey?'':'<img class="figure-original" src="'+escapeHTML(src)+'" alt="" draggable="false">')+'<canvas aria-hidden="true"></canvas></div>';
}
export function paintModel(host,profile,compose=null){
 if(!host)return;
 const src=host.dataset.source, request={src,profile:{...profile},compose};
 pending.set(host,request);
 host.style.setProperty('--figure-height',(bodyDimensions(profile).heightFraction*100).toFixed(2)+'%');
 if(host.dataset.queued)return;
 host.dataset.queued='1';
 requestAnimationFrame(async()=>{
  delete host.dataset.queued;
  const job=pending.get(host);
  try{
   const asset=await loadSource(job.src);
   if(pending.get(host)!==job||!host.isConnected)return;
   const canvas=host.querySelector('canvas'),base=skinLayer(asset,job.profile.skin);
   const layer=job.compose?await job.compose(base):base;
   if(pending.get(host)!==job||!host.isConnected)return;
   drawBody(canvas,layer,job.profile,job.src.includes('-stocky-'));
   host.classList.add('painted');host.dataset.previewStatus='ready';
   host.dataset.rendered=[job.profile.gender,job.profile.height,job.profile.weight,job.profile.build,job.profile.skin,job.profile.hair].join('/');
  }catch{
   if(pending.get(host)===job){
    host.classList.remove('painted');host.dataset.previewStatus='error';
    const message=host.parentElement?.querySelector('[data-preview-message]');
    if(job.compose&&message)message.textContent='상품 사진을 읽을 수 없어요. 옷장에서 사진을 다시 선택해 주세요.';
   }
  }
 });
}

function drawBody(canvas,layer,profile,stocky){
 const w=layer.naturalWidth||layer.width,h=layer.naturalHeight||layer.height;
 const {factors}=bodyDimensions(profile,stocky);
 const padded=Math.ceil(w*1.43);
 if(canvas.width!==padded||canvas.height!==h){canvas.width=padded;canvas.height=h;}
 const ctx=canvas.getContext('2d');ctx.clearRect(0,0,padded,h);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 if(factors.every(v=>Math.abs(v-1)<.0001))ctx.drawImage(layer,(padded-w)/2,0);
 else for(let y=0;y<h;y++){
  const width=w*widthAt((y+.5)/h,factors);
  ctx.drawImage(layer,0,y,w,1,(padded-width)/2,y,width,1);
 }
}
export async function stylePortrait(src,profile,stocky,source=src){
 const asset=await loadSource(src),layer=skinLayer(asset,profile.skin,source);
 if(layer===asset.img&&bodyDimensions(profile,stocky).factors.every(v=>Math.abs(v-1)<.0001))return src;
 const canvas=document.createElement('canvas');drawBody(canvas,layer,profile,stocky);return canvas.toDataURL('image/png');
}
