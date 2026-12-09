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
async function wearerSkin(image){
 const {personParser}=await import('./personal/head-extraction.js');
 const parser=await personParser(),w=image.naturalWidth,h=image.naturalHeight;
 const scale=Math.min(1,640/h),scan=document.createElement('canvas');
 scan.width=Math.round(w*scale);scan.height=Math.round(h*scale);
 const scanCtx=scan.getContext('2d');scanCtx.fillStyle='#eae8e4';scanCtx.fillRect(0,0,scan.width,scan.height);
 scanCtx.drawImage(image,0,0,scan.width,scan.height);
 const mask=document.createElement('canvas');mask.width=w;mask.height=h;
 parser.segment(scan,result=>{
  const [, ,body,face]=result.confidenceMasks,skin=body.getAsFloat32Array(),head=face.getAsFloat32Array();
  const plane=document.createElement('canvas');plane.width=body.width;plane.height=body.height;
  const g=plane.getContext('2d'),pixels=g.createImageData(plane.width,plane.height);
  for(let i=0;i<skin.length;i++)pixels.data[i*4+3]=255*smooth(.12,.63,skin[i]+head[i]);
  g.putImageData(pixels,0,0);mask.getContext('2d').drawImage(plane,0,0,w,h);
 });
 const rgba=mask.getContext('2d').getImageData(0,0,w,h).data,coverage=new Uint8Array(w*h);
 for(let i=0;i<coverage.length;i++)coverage[i]=rgba[i*4+3];
 return coverage;
}
function extendWaist(mask,photo,w,h){
 // A curved strip at a cropped hem can be narrower than the parser's grid.
 // Extend confirmed skin only across continuous, similar native photo pixels.
 const left=Math.floor(w*.25),right=Math.ceil(w*.75),top=Math.floor(h*.36),bottom=Math.ceil(h*.56);
 function trace(from,to,step,maxGap,confidence){
  let seed=-1;
  for(let i=from;step>0?i<=to:i>=to;i+=step){
   const k=i*4,r=photo[k],g=photo[k+1],b=photo[k+2];
   if(photo[k+3]<140||r-g<9||g-b<1||r-b<17||r<110){seed=-1;continue;}
   if(mask[i]>=confidence){seed=i;continue;}
   if(seed<0||Math.abs(i-seed)>maxGap)continue;
   const s=4*seed,dr=r-photo[s],dg=g-photo[s+1],db=b-photo[s+2];
   if(Math.abs(dr-dg)>13||Math.abs(dg-db)>13||Math.abs(dr+dg+db)>165){seed=-1;continue;}
   mask[i]=Math.max(mask[i],245);
  }
 }
 for(let y=top;y<=bottom;y++){
  trace(y*w+left,y*w+right,1,w*.16,252);trace(y*w+right,y*w+left,-1,w*.16,252);
 }
 for(let x=left;x<=right;x++){
  trace(top*w+x,bottom*w+x,w,w*h*.007,245);trace(bottom*w+x,top*w+x,-w,w*h*.007,245);
 }
}
async function skinLayer(asset,color,source=asset.img.src,bottom=''){
 if(!/^#[0-9a-f]{6}$/i.test(color)||color===defaultProfile.skin)return asset.img;
 const lower=bottom||(/\/m-polo\//.test(source)?'g19':/\/(?:w-denim|w-guest|w-family)\//.test(source)?'f08':'');
 if(asset.color===color&&asset.lower===lower)return asset.tint;
 const img=asset.img,w=img.naturalWidth,h=img.naturalHeight;
 asset.skinMask??=wearerSkin(img).catch(error=>{delete asset.skinMask;throw error;});
 const mask=await asset.skinMask.catch(()=>null);
 // A local vision model can be unavailable in an offline browser. Keep the
 // photograph and proportions available, and allow a later render to retry.
 if(!mask)return img;
 const layer=document.createElement('canvas');layer.width=w;layer.height=h;
 const ctx=layer.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
 const pixels=ctx.getImageData(0,0,w,h),data=pixels.data;
 if(!asset.refined){extendWaist(mask,data,w,h);asset.refined=true;}
 const target=rgb(color),original=rgb(defaultProfile.skin);
 const gains=target.map((v,i)=>Math.pow(v/original[i],.86)-1);
 for(let y=0;y<h;y++){
  const v=y/h,legs=lower==='g19'?v>.6:lower==='f08'&&v>.82;
  if(v>.64&&!legs)continue;
  for(let x=0,k=y*w*4;x<w;x++,k+=4){
   if(data[k+3]<12||!mask[k/4])continue;
   const r=data[k],g=data[k+1],b=data[k+2];
   // Keep eye whites, neutral cloth and cool shadows distinct at native resolution.
   const warmth=smooth(0,9,r-b)*smooth(-6,4,r-g)*smooth(12,35,r);
   const ankle=legs&&v>(lower==='g19'?.885:.923);
   // Keep brown shoe leather and pale socks from picking up the skin tint
   // along the low-resolution mask's shoe boundary. The knees stay unfiltered.
   const footwear=ankle?smooth(.675,.74,g/Math.max(1,r))*smooth(.43,.54,b/Math.max(1,r))*smooth(56,90,g)*smooth(5,18,r-b):1;
   const confidence=mask[k/4]/255*footwear;
   const weight=confidence*warmth*(ankle?smooth(.17,.40,confidence):1);
   for(let c=0;c<3;c++)data[k+c]*=1+gains[c]*weight;
  }
 }
 ctx.putImageData(pixels,0,0);asset.color=color;asset.lower=lower;asset.tint=layer;return layer;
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
   const canvas=host.querySelector('canvas'),base=await skinLayer(asset,job.profile.skin);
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
export async function stylePortrait(src,profile,stocky,source=src,bottom=''){
 const asset=await loadSource(src),layer=await skinLayer(asset,profile.skin,source,bottom);
 if(layer===asset.img&&bodyDimensions(profile,stocky).factors.every(v=>Math.abs(v-1)<.0001))return src;
 const canvas=document.createElement('canvas');drawBody(canvas,layer,profile,stocky);return canvas.toDataURL('image/png');
}
