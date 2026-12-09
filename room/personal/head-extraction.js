// The model runs entirely on this device. Geometry returned to the dressing
// room uses the original photo's pixels, including for EXIF-oriented images.
const resource=name=>new URL('./vision/'+name,import.meta.url).href;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dimensions=im=>[im.naturalWidth||im.videoWidth||im.width,im.naturalHeight||im.videoHeight||im.height];
function surface(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function issue(code,message){const e=new Error(message);e.code=code;return e;}
let detectorReady,maskReady;
const wasm=()=>({wasmLoaderPath:resource('loader.js'),wasmBinaryPath:resource('vision.wasm')});
async function bytes(file){const r=await fetch(resource(file));if(!r.ok)throw Error('모델 처리 파일을 불러오지 못했어요. 다시 시도해 주세요.');return new Uint8Array(await r.arrayBuffer());}
// Restore the TFLite file from blockwise int8 storage. Constants use their
// original float32 tensor layout when the on-device model is evaluated.
function unpackWeights(source){
 const view=new DataView(source.buffer,source.byteOffset,source.byteLength);
 if(view.getUint32(0)!==0x4d484631)throw Error('모델 파일을 읽을 수 없어요.');
 const out=new Uint8Array(view.getUint32(4,true)),n=view.getUint32(8,true),dest=new DataView(out.buffer);
 let at=12+8*n,written=0;
 for(let r=0;r<n;r++){
  const start=view.getUint32(12+r*8,true),end=start+view.getUint32(16+r*8,true);
  out.set(source.subarray(at,at+start-written),written);at+=start-written;
  for(let cursor=start;cursor<end;){
   const scale=view.getFloat32(at,true);at+=4;
   const block=Math.min(64,(end-cursor)/4);
   for(let i=0;i<block;i++){dest.setFloat32(cursor,view.getInt8(at++)*scale,true);cursor+=4;}
  }
  written=end;
 }
 out.set(source.subarray(at),written);return out;
}
function detector(){
 if(!detectorReady)detectorReady=import('./vision/vision.js').then(async({FaceDetector})=>FaceDetector.createFromOptions(wasm(),{baseOptions:{modelAssetBuffer:await bytes('face.bin'),delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.52})).catch(e=>{detectorReady=null;throw e});
 return detectorReady;
}
function parser(){
 if(!maskReady)maskReady=import('./vision/vision.js').then(async({ImageSegmenter})=>ImageSegmenter.createFromOptions(wasm(),{baseOptions:{modelAssetBuffer:unpackWeights(await bytes('head.bin')),delegate:'CPU'},runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true})).catch(e=>{maskReady=null;throw e});
 return maskReady;
}
export {parser as personParser,detector as faceDetector,wasm as visionFileset,bytes as modelBytes};
function cropFrame(image,rect,size){
 const canvas=surface(size,size);canvas.getContext('2d').drawImage(image,rect.x,rect.y,rect.width,rect.height,0,0,size,size);return canvas;
}
async function locateFace(image,portrait=false){
 const [w,h]=dimensions(image),short=Math.min(w,h),task=await detector(),found=[];
 function scan(rect){
  const crop=cropFrame(image,rect,288),d=task.detect(crop).detections;
  for(const hit of d){
   const b=hit.boundingBox,score=hit.categories[0].score,cx=rect.x+(b.originX+b.width/2)*rect.width/288,cy=rect.y+(b.originY+b.height/2)*rect.height/288;
   const bw=b.width*rect.width/288,bh=b.height*rect.height/288;
   if(cx<0||cy<0||cx>w||cy>h)continue;
   found.push({cx,cy,bw,bh,score,rect,hit,rank:score*Math.sqrt(bw*bh)/(1+2.5*Math.abs(cx/w-.5)+Math.max(0,cy/h-.65))});
  }
 }
 // Use square camera windows so facial proportions are preserved. A closer
 // pass is necessary for full-length photos where the face is quite small.
 const big=Math.max(w,h);
 scan({x:(w-big)/2,y:(h-big)/2,width:big,height:big});
 for(const scale of [.70,.39]){
  const side=short*scale;
  for(const y of (portrait?[.12,.26,.51,.74]:[.26,.51,.74]))for(const x of [.5,.23,.77]){
   scan({x:clamp(w*x-side/2,0,w-side),y:clamp(h*y-side/2,0,h-side),width:side,height:side});
  }
  if(found.some(f=>f.score>.80&&f.bw>w*.14))break;
 }
 found.sort((a,b)=>b.rank-a.rank);
 const best=found[0];
 if(!best)throw issue('HEAD_BOX_REQUIRED','사진에서 머리를 찾기 어려워요. 머리 영역을 직접 지정해 주세요.');
 const other=found.find(f=>Math.hypot(f.cx-best.cx,f.cy-best.cy)>Math.max(f.bw,best.bw)*.70);
 if(other&&other.rank>best.rank*.82){
  const error=issue('HEAD_BOX_REQUIRED','여러 사람이 보여요. 모델로 쓸 사람의 머리를 지정해 주세요.');
  error.ambiguous=true;throw error;
 }
 return best;
}
async function locate(image){
 const best=await locateFace(image);
 return {x:best.cx-best.bw*.66,y:best.cy-best.bh*.95,width:best.bw*1.32,height:best.bh*1.55};
}
// The detector's first two landmarks are the eyes, followed by the nose tip.
export async function portraitFace(image){
 let face;
 try{face=await locateFace(image,true);}catch(e){if(e.code==='HEAD_BOX_REQUIRED')return null;throw e;}
 const {hit,rect}=face;
 if(!hit.keypoints||hit.keypoints.length<3)return null;
 const [a,b,nose]=hit.keypoints.map(k=>({x:rect.x+k.x*rect.width,y:rect.y+k.y*rect.height}));
 const [left,right]=a.x<b.x?[a,b]:[b,a],dx=right.x-left.x,dy=right.y-left.y;
 const span=Math.hypot(dx,dy),x=(left.x+right.x)/2,y=(left.y+right.y)/2,roll=Math.atan2(dy,dx);
 const yaw=((nose.x-x)*dx+(nose.y-y)*dy)/(span*span);
 if(!(span>=8&&span/face.bw>.24&&span/face.bw<.65&&Math.abs(roll)<.55&&Math.abs(yaw)<.28))return null;
 return {x,y,span,roll,yaw};
}
function boundedRect(rect,w,h){
 const x=clamp(rect.x,0,w),y=clamp(rect.y,0,h),r=clamp(rect.x+rect.width,0,w),b=clamp(rect.y+rect.height,0,h);
 if(!Number.isFinite(x+y+r+b)||r-x<8||b-y<8)throw issue('HEAD_BOX_REQUIRED','머리 전체가 들어가도록 조금 넓게 지정해 주세요.');
 return {x,y,width:r-x,height:b-y};
}
function connected(alpha,size,cx,cy){
 const seen=new Uint8Array(size*size),q=new Int32Array(size*size);
 let start=-1,dist=Infinity;
 for(let i=0;i<alpha.length;i++)if(alpha[i]>.6){
  const d=(i%size-cx)**2+(Math.floor(i/size)-cy)**2;
  if(d<dist){dist=d;start=i;}
 }
 if(start<0)return seen;
 let read=0,write=1;q[0]=start;seen[start]=1;
 while(read<write){
  const i=q[read++],x=i%size;
  for(const k of [x?i-1:-1,x<size-1?i+1:-1,i-size,i+size]){
   if(k>=0&&k<seen.length&&!seen[k]&&alpha[k]>.24){seen[k]=1;q[write++]=k;}
  }
 }
 // Keep the soft edge adjacent to solid head pixels without letting faint
 // bridges connect a shirt collar, chair or another person's hair.
 const feather=seen.slice();
 for(let i=0;i<alpha.length;i++)if(!seen[i]&&alpha[i]>.025){
  const x=i%size;
  if((x&&seen[i-1])||(x<size-1&&seen[i+1])||seen[i-size]||seen[i+size])feather[i]=1;
 }
 return feather;
}
// Manual headBox is the whole head, including a worn hat and ears, from the
// crown down to the chin (or the hairline at the nape in a rear photo).
export async function extractHead(image,{headBox,angle='front'}={}){
 const [w,h]=dimensions(image),manual=!!headBox;
 if(!manual&&angle==='back')throw issue('HEAD_BOX_REQUIRED','뒷모습은 정수리부터 목덜미까지 머리 영역을 지정해 주세요.');
 const head=boundedRect(headBox||await locate(image),w,h);
 const center=head.x+head.width/2,midY=head.y+head.height*.57;
 const span=Math.max(head.height*2.38,head.width*2.75),roi={x:center-span/2,y:midY-span*.46,width:span,height:span};
 const size=384,photo=cropFrame(image,roi,size),model=await parser();
 const scale=span/size,px=(x)=>(x-roi.x)/scale,py=(y)=>(y-roi.y)/scale;
 const alpha=new Float32Array(size*size),face=new Float32Array(size*size);
 model.segment(photo,result=>{
  const masks=result.confidenceMasks.map(m=>m.getAsFloat32Array()),mw=result.confidenceMasks[0].width,mh=result.confidenceMasks[0].height;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=y*size+x,k=Math.min(mh-1,Math.floor((y+.5)*mh/size))*mw+Math.min(mw-1,Math.floor((x+.5)*mw/size));
   const u=(roi.x+(x+.5)*scale-head.x)/head.width,v=(roi.y+(y+.5)*scale-head.y)/head.height;
   if(u<-.12||u>1.12||v<-.16||v>1.11)continue;
   const fg=1-masks[0][k],skin=masks[3][k];face[i]=skin;
   const crown=clamp((.52-v)*9,0,1)*clamp((.68-Math.abs(u-.5))*15,0,1);
   const neck=clamp((.38-Math.abs(u-.5))*17,0,1)*clamp((v-.59)*13,0,1);
   const profileFace=angle==='side'?clamp((v-.30)*11,0,1)*clamp((1.01-v)*28,0,1):0;
   const headClasses=masks[1][k]+skin+masks[5][k]*Math.max(profileFace,clamp((.73-v)*12,0,1));
   const score=Math.min(fg,headClasses+Math.max(crown,profileFace)*masks[4][k]+neck*masks[2][k]);
   const bottom=clamp(((manual?1.015:1.085)-v)*28,0,1);
   const sides=clamp((.62-Math.abs(u-.5))*24,0,1);
   alpha[i]=clamp((score-.18)/.62,0,1)*bottom*sides;
  }
 });
 const keep=connected(alpha,size,px(center),py(midY));
 const xmin=px(head.x),hpx=head.height/scale,wpx=head.width/scale,scalar=photo.getContext('2d',{willReadFrequently:true}).getImageData(0,0,size,size).data;
 let l=size,r=-1,t=size,b=-1;
 const chin=[],sideSkin=[],tones=[[],[],[]];
 for(let i=0;i<alpha.length;i++){
  if(!keep[i]){alpha[i]=0;continue;}
  const x=i%size,y=Math.floor(i/size),u=(x-xmin)/wpx,v=(y-py(head.y))/hpx;
  if(alpha[i]>.2){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
  if(face[i]>.75&&Math.abs(u-.5)<(angle==='side'?.51:.27)&&v>.67)chin.push(y);
  if(angle==='side'&&face[i]>.7&&v>.38&&v<1.05)sideSkin.push({x,y});
  if(face[i]>.92&&Math.abs(u-.5)<.23&&v>.52&&v<.86&&scalar[i*4+3]>240){
   for(let c=0;c<3;c++)tones[c].push(scalar[i*4+c]);
  }
 }
 if(r-l<wpx*.23||b-t<hpx*.31)throw issue('HEAD_BOX_REQUIRED','머리 윤곽을 읽기 어려워요. 얼굴과 머리 전체를 다시 지정해 주세요.');
 const mask=surface(size,size),ctx=mask.getContext('2d'),md=ctx.createImageData(size,size);
 for(let i=0;i<alpha.length;i++)md.data[i*4+3]=Math.round(alpha[i]*255);
 ctx.putImageData(md,0,0);
 const crop=boundedRect({x:Math.floor(roi.x+(l-2)*scale),y:Math.floor(roi.y+(t-2)*scale),width:Math.ceil((r-l+5)*scale),height:Math.ceil((b-t+5)*scale)},w,h);
 const outScale=Math.min(1,720/Math.max(crop.width,crop.height));
 const canvas=surface(Math.max(1,Math.round(crop.width*outScale)),Math.max(1,Math.round(crop.height*outScale))),g=canvas.getContext('2d');
 g.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,canvas.width,canvas.height);
 g.globalCompositeOperation='destination-in';
 g.drawImage(mask,px(crop.x),py(crop.y),crop.width/scale,crop.height/scale,0,0,canvas.width,canvas.height);
 const quantile=(arr,p)=>{arr.sort((a,b)=>a-b);return arr[Math.floor((arr.length-1)*p)]};
 const bottom=roi.y+(b+1)*scale;
 const jawY=manual?head.y+head.height:(chin.length?roi.y+quantile(chin,.985)*scale:Math.min(bottom,head.y+head.height));
 const skin=tones[0].length>=8?tones.map(v=>quantile(v,.53)):null;
 let jawX=center,facing=null;
 if(sideSkin.length>8){
  const middle=quantile(sideSkin.map(p=>p.x),.50);
  facing=middle<px(center)?'left':'right';
  const base=quantile(sideSkin.map(p=>p.y),.95);
  const chinEdge=sideSkin.filter(p=>p.y>=base-hpx*.055).map(p=>p.x);
  jawX=roi.x+quantile(chinEdge,facing==='left'?.26:.74)*scale;
 }
 return {canvas,crop,headBox:head,jaw:[jawX,Math.min(bottom,jawY)],crown:roi.y+t*scale,skin,facing};
}
