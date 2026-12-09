import {extractHead,personParser,visionFileset,modelBytes} from './head-extraction.js';
import {profileFeet} from './profile-silhouette.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const unit=value=>clamp(value,0,1);
function surface(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function failure(code,message){const e=new Error(message);e.code=code;return e;}
const incomplete=()=>failure('FULL_BODY_REQUIRED','머리부터 양발까지 보이는 전신 사진을 올려 주세요. 실제 다리와 발 위치가 보여야 옷을 맞출 수 있어요.');
const tasks=new Map();
function poseModel(textures){
 if(!tasks.has(textures))tasks.set(textures,import('./vision/vision.js').then(async({PoseLandmarker})=>PoseLandmarker.createFromOptions(visionFileset(),{
  baseOptions:{modelAssetBuffer:await modelBytes('pose.bin'),delegate:textures?'GPU':'CPU'},runningMode:'IMAGE',numPoses:4,
  minPoseDetectionConfidence:.42,minPosePresenceConfidence:.48,outputSegmentationMasks:textures
 })).catch(e=>{tasks.delete(textures);throw e}));
 return tasks.get(textures);
}
// Only normalize a newly generated front or rear portrait with a clear,
// nearly frontal pose. A profile's nose is naturally ahead of its shoulders.
export async function centerRegistrationPose(canvas,angle){
 if(angle==='side')return;
 const {width:w,height:h}=canvas,scan=surface(w,h),sc=scan.getContext('2d');
 sc.fillStyle='#e8e6e2';sc.fillRect(0,0,w,h);sc.drawImage(canvas,0,0);
 let correction;
 const inspect=async gpu=>(await poseModel(gpu)).detect(scan,result=>{
  if(result.landmarks.length===1)correction=registrationOffset(result.landmarks[0],w,h);
 });
 // Keep the generated portrait if this device cannot measure the pose.
 try{await inspect(false);}catch{try{await inspect(true);}catch{return;}}
 if(!correction)return;
 const {shift,chin,shoulder}=correction;
 // Keep every pixel above the chin on an integer grid. Only the short
 // transition between chin and shoulders needs fractional sampling.
 const original=surface(w,shoulder),oc=original.getContext('2d');
 const ctx=canvas.getContext('2d'),pixels=ctx.getImageData(0,0,w,shoulder);
 oc.putImageData(pixels,0,0);
 const moved=surface(w,shoulder),mc=moved.getContext('2d');
 mc.drawImage(original,0,0,w,chin,shift,0,w,chin);
 for(let y=chin;y<shoulder;y++){
  const t=(y-chin)/(shoulder-chin),dx=shift*(1-t*t*(3-2*t));
  mc.drawImage(original,0,y,w,1,dx,y,w,1);
 }
 ctx.putImageData(mc.getImageData(0,0,w,shoulder),0,0);
}
export function registrationOffset(p,w,h){
 const marks=[2,5,7,8,9,10,11,12].map(i=>p[i]);
 if(marks.some(v=>!v||!Number.isFinite(v.x+v.y)||v.visibility<.65))return null;
 const middle=(a,b,key)=>(p[a][key]+p[b][key])/2;
 const span=Math.abs(p[11].x-p[12].x)*w,shoulder=Math.round(middle(11,12,'y')*h);
 const eyes=middle(2,5,'y')*h,mouth=middle(9,10,'y')*h,chin=Math.ceil(mouth+(mouth-eyes)*.94);
 if(span<h*.08||mouth<=eyes||chin<=0||shoulder>=h||shoulder-chin<h*.022)return null;
 const centers=[[2,5],[7,8],[9,10]].map(([a,b])=>middle(a,b,'x')*w).sort((a,b)=>a-b);
 if(centers[2]-centers[0]>span*.1)return null;
 const delta=middle(11,12,'x')*w-centers[1];
 if(Math.abs(delta)<Math.max(2,span*.024))return null;
 const limit=Math.min(span*.19,(shoulder-chin)*.65);
 const shift=Math.round(clamp(delta,-limit,limit));
 return {shift,chin,shoulder};
}
function bilinear(values,w,h,x,y){
 x=clamp(x,0,w-1);y=clamp(y,0,h-1);
 const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),dx=x-x0,dy=y-y0;
 return (values[y0*w+x0]*(1-dx)+values[y0*w+x1]*dx)*(1-dy)+(values[y1*w+x0]*(1-dx)+values[y1*w+x1]*dx)*dy;
}
function instancePixels(mask){
 if(!mask.hasWebGLTexture()){
  const data=mask.getAsFloat32Array();
  return data.some(v=>v>.55)?data.slice():null;
 }
 // Some WebGL drivers can sample a one-channel float texture but cannot read
 // it back directly. Convert the native per-person mask to portable RGBA8.
 const gl=mask.canvas?.getContext('webgl2');
 if(!gl)return null;
 const w=mask.width,h=mask.height,texture=mask.getAsWebGLTexture(),fbo=gl.createFramebuffer(),color=gl.createTexture();
 const old={draw:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read:gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),program:gl.getParameter(gl.CURRENT_PROGRAM),viewport:gl.getParameter(gl.VIEWPORT),unit:gl.getParameter(gl.ACTIVE_TEXTURE),vao:gl.getParameter(gl.VERTEX_ARRAY_BINDING),color:gl.getParameter(gl.COLOR_WRITEMASK)};
 gl.activeTexture(gl.TEXTURE0);const oldTexture=gl.getParameter(gl.TEXTURE_BINDING_2D);
 const switches=[gl.BLEND,gl.SCISSOR_TEST,gl.DEPTH_TEST,gl.CULL_FACE];const enabled=switches.map(k=>gl.isEnabled(k));
 const program=gl.createProgram(),vertex=gl.createShader(gl.VERTEX_SHADER),fragment=gl.createShader(gl.FRAGMENT_SHADER);
 const vao=gl.createVertexArray();
 try{
  gl.shaderSource(vertex,'#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}');
  gl.shaderSource(fragment,'#version 300 es\nprecision highp float;uniform sampler2D tex;out vec4 color;void main(){float v=texelFetch(tex,ivec2(gl_FragCoord.xy),0).r;color=vec4(v,v,v,1.);}');
  gl.compileShader(vertex);gl.compileShader(fragment);gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
  gl.bindTexture(gl.TEXTURE_2D,color);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return null;
  for(const k of switches)gl.disable(k);
  gl.colorMask(true,true,true,true);gl.viewport(0,0,w,h);gl.useProgram(program);gl.bindVertexArray(vao);
  gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(gl.getUniformLocation(program,'tex'),0);gl.drawArrays(gl.TRIANGLES,0,3);
  const out=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,out);
  const floats=new Float32Array(w*h);let hits=0;
  for(let i=0;i<floats.length;i++){floats[i]=out[i*4]/255;if(out[i*4]>140)hits++;}
  return hits>20?floats:null;
 }finally{
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,old.draw);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,old.read);gl.useProgram(old.program);gl.bindVertexArray(old.vao);gl.viewport(...old.viewport);gl.colorMask(...old.color);
  for(let i=0;i<switches.length;i++)if(enabled[i])gl.enable(switches[i]);else gl.disable(switches[i]);
  gl.bindTexture(gl.TEXTURE_2D,oldTexture);gl.activeTexture(old.unit);
  gl.deleteFramebuffer(fbo);gl.deleteTexture(color);gl.deleteProgram(program);gl.deleteShader(vertex);gl.deleteShader(fragment);gl.deleteVertexArray(vao);
 }
}
function choosePose(points,head,w,h){
 if(!points.length)throw incomplete();
 const x=(head.x+head.width/2)/w,y=(head.y+head.height*.57)/h;
 const ranked=points.map((j,index)=>{
  const dx=(j[0].x-x)*w/head.width,dy=(j[0].y-y)*h/head.height;
  return {index,distance:Math.hypot(dx,dy)};
 }).sort((a,b)=>a.distance-b.distance);
 if(ranked[0].distance>1.35)throw failure('FULL_BODY_REQUIRED','선택한 머리와 연결된 몸 전체를 찾기 어려워요. 같은 사람의 머리와 발이 함께 보이는 사진을 올려 주세요.');
 return ranked[0].index;
}
function checkLegs(j,w,h,angle){
 const visible=(p,threshold)=>p.visibility>=threshold&&p.x>.003&&p.x<.997&&p.y>.003&&p.y<.997;
 const length=(a,b)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
 const torso=(length(j[11],j[23])+length(j[12],j[24]))/2;
 const leg=(hip,knee,ankle,heel,toe)=>{
  const foot=visible(j[toe],.28)||visible(j[heel],.28);
  return visible(j[knee],.28)&&visible(j[ankle],.33)&&foot&&length(j[hip],j[knee])>torso*.40&&length(j[knee],j[ankle])>torso*.38;
 };
 const a=leg(23,25,27,29,31),b=leg(24,26,28,30,32);
 if(torso<12||!(angle==='side'?a||b:a&&b))throw incomplete();
}
function posedBounds(mask,j,w,h){
 let l=w,t=h,r=-1,b=-1;
 for(let y=0;y<mask.height;y++)for(let x=0;x<mask.width;x++){
  if(mask.data[y*mask.width+x]<.56)continue;
  const px=x*w/mask.width,py=y*h/mask.height;
  l=Math.min(l,px);t=Math.min(t,py);r=Math.max(r,px);b=Math.max(b,py);
 }
 if(r<=l||b<=t)throw incomplete();
 const pad=Math.max(5,(b-t)*.045);
 for(const p of j){if(p.visibility>.55){l=Math.min(l,p.x*w);r=Math.max(r,p.x*w);t=Math.min(t,p.y*h);b=Math.max(b,p.y*h);}}
 l=Math.max(0,Math.floor(l-pad));t=Math.max(0,Math.floor(t-pad));
 r=Math.min(w,Math.ceil(r+pad));b=Math.min(h,Math.ceil(b+pad));
 return {x:l,y:t,width:r-l,height:b-t};
}
function landmarkEnvelope(points,head,w,h){
 // On browsers without floating-point WebGL textures, the same 33-landmark
 // detector runs on CPU. A pose-local envelope disambiguates the selected
 // subject; the semantic portrait mask then follows actual photographic edges.
 const s=Math.min(1,640/Math.max(w,h)),cw=Math.max(1,Math.round(w*s)),ch=Math.max(1,Math.round(h*s));
 const c=surface(cw,ch),g=c.getContext('2d'),p=points.map(j=>[j.x*cw,j.y*ch]);
 const dist=(a,b)=>Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]);
 const torso=(dist(11,23)+dist(12,24))/2,spread=Math.max(dist(11,12),torso*.54);
 g.strokeStyle='#fff';g.fillStyle='#fff';g.lineCap='round';g.lineJoin='round';
 const chain=(ids,width)=>{g.lineWidth=width;g.beginPath();g.moveTo(...p[ids[0]]);for(const i of ids.slice(1))g.lineTo(...p[i]);g.stroke()};
 const torsoPath=[11,12,24,23];g.beginPath();g.moveTo(...p[11]);for(const k of torsoPath.slice(1))g.lineTo(...p[k]);g.closePath();g.fill();g.lineWidth=spread*.58;g.stroke();
 for(const [sh,el,wr,a,b,hip,knee,ankle,heel,toe] of [[11,13,15,17,19,23,25,27,29,31],[12,14,16,18,20,24,26,28,30,32]]){
  chain([sh,el],spread*.58);chain([el,wr],spread*.50);chain([wr,a,b],spread*.34);
  chain([hip,knee],spread*.75);chain([knee,ankle],spread*.64);chain([ankle,heel,toe],spread*.44);
 }
 g.beginPath();g.ellipse((head.x+head.width*.5)*cw/w,(head.y+head.height*.5)*ch/h,head.width*.67*cw/w,head.height*.7*ch/h,0,0,Math.PI*2);g.fill();
 const d=g.getImageData(0,0,cw,ch).data,values=new Float32Array(cw*ch);
 for(let i=0;i<values.length;i++)values[i]=d[i*4+3]/255;
 return {data:values,width:cw,height:ch,approximate:true};
}
function localClasses(image,model){
 let result;
 model.segment(image,r=>{
  const m=r.confidenceMasks,fg=m[0].getAsFloat32Array(),body=m[2].getAsFloat32Array(),face=m[3].getAsFloat32Array();
  const flesh=new Float32Array(fg.length),subject=new Float32Array(fg.length);
  for(let i=0;i<fg.length;i++){flesh[i]=face[i]+body[i];subject[i]=1-fg[i];}
  result={w:m[0].width,h:m[0].height,flesh,subject};
 });
 return result;
}
function smoothEdges(alpha,pixels,w,h){
 // Follow the photograph at the silhouette edge. Working exclusively on the
 // alpha channel leaves opaque original skin and fabric pixels byte-identical.
 const out=alpha.slice(),step=Math.max(1,Math.round(h/460));
 for(let y=step;y<h-step;y++)for(let x=step;x<w-step;x++){
  const i=y*w+x,p=alpha[i];if(p<.015||p>.985)continue;
  let sum=p*2,weight=2;
  for(const dy of [-step,0,step])for(const dx of [-step,0,step]){
   if(!dx&&!dy)continue;
   const j=(y+dy)*w+x+dx;
   const diff=Math.abs(pixels[i*4]-pixels[j*4])+Math.abs(pixels[i*4+1]-pixels[j*4+1])+Math.abs(pixels[i*4+2]-pixels[j*4+2]);
   const a=1/(1+(diff/37)**2);
   sum+=alpha[j]*a;weight+=a;
  }
  out[i]=sum/weight;
 }
 return out;
}
function pixelAlpha(original,w,h,alpha){
 const c=surface(w,h),ctx=c.getContext('2d'),data=ctx.createImageData(w,h);
 data.data.set(original);
 for(let i=0;i<alpha.length;i++)data.data[i*4+3]=Math.round(Math.min(original[i*4+3],alpha[i]*255));
 ctx.putImageData(data,0,0);return c;
}
function median(values){values.sort((a,b)=>a-b);return values[Math.floor(values.length/2)];}
function cleanBackdrop(data,w,h){
 const border=[],stride=Math.max(1,Math.round(Math.min(w,h)/64));
 for(let x=0;x<w;x+=stride)border.push(x,(h-1)*w+x);
 for(let y=0;y<h;y+=stride)border.push(y*w,y*w+w-1);
 if(border.filter(i=>data[i*4+3]<10).length>border.length*.92)return i=>data[i*4+3]/255;
 const bg=[0,1,2].map(k=>median(border.map(i=>data[i*4+k])));
 const distance=i=>Math.max(Math.abs(data[i*4]-bg[0]),Math.abs(data[i*4+1]-bg[1]),Math.abs(data[i*4+2]-bg[2]));
 const even=border.filter(i=>distance(i)<9).length>=border.length*.92;
 if(even&&Math.min(...bg)<242)return i=>unit((distance(i)-3)/18);
 // Studio floors often have a faint, smoothly shaded contact shadow. Count
 // restrained variation across the border and ignore that shadow outside
 // the person, while retaining white fabric supported by the person mask.
 if(!even&&(border.filter(i=>distance(i)<20).length<border.length*.96||border.filter(i=>distance(i)<8).length<border.length*.74))return null;
 const minimum=even?22:33,studio=i=>unit((distance(i)-minimum)/17);
 studio.softStudio=true;
 studio.color=bg;
 return studio;
}
function studioContours(layers,matte,raw,w,h,bg){
 const pixels=layers.map(c=>c.getContext('2d').getImageData(0,0,w,h)),step=Math.max(1,Math.round(h/800));
 for(let y=step;y<h-step;y++)for(let x=step;x<w-step;x++){
  const i=y*w+x,k=i*4;
  if(matte[i]<.05){
   for(const image of pixels)image.data[k+3]=0;
   continue;
  }
  let nx=0,ny=0,edges=0;
  for(const dy of [-step,0,step])for(const dx of [-step,0,step]){
   if(matte[(y+dy)*w+x+dx]>.5)continue;
   nx-=dx;ny-=dy;edges++;
  }
  const length=Math.hypot(nx,ny);
  if(!edges||!length)continue;
  const ix=clamp(Math.round(x+nx/length*step*2),0,w-1),iy=clamp(Math.round(y+ny/length*step*2),0,h-1);
  const inner=iy*w+ix;
  if(matte[inner]<.97)continue;
  const dx=raw[inner*4]-bg[0],dy=raw[inner*4+1]-bg[1],dz=raw[inner*4+2]-bg[2];
  const rx=raw[k]-bg[0],ry=raw[k+1]-bg[1],rz=raw[k+2]-bg[2],den=dx*dx+dy*dy+dz*dz;
  if(den<1800)continue;
  const a=(rx*dx+ry*dy+rz*dz)/den;
  if(a<.12||a>.94||Math.hypot(rx-a*dx,ry-a*dy,rz-a*dz)>18)continue;
  // Undo the camera's blend against the white background only at its real
  // outermost edge. The source colours in the interior stay untouched.
  for(const image of pixels){
   const data=image.data;
   if(!data[k+3])continue;
   data[k+3]=Math.min(data[k+3],Math.round(a*255));
   data[k]=bg[0]+rx/a;data[k+1]=bg[1]+ry/a;data[k+2]=bg[2]+rz/a;
  }
 }
 for(let i=0;i<layers.length;i++)layers[i].getContext('2d').putImageData(pixels[i],0,0);
}
function recoverPlainSilhouette(matte,w,h,j,background){
 if(!background)return false;
 const mask=new Float32Array(w*h),seen=new Uint8Array(w*h),queue=new Int32Array(w*h);
 for(let i=0;i<mask.length;i++)mask[i]=background(i);
 const torso=[11,12,23,24].map(i=>j[i]),mx=torso.reduce((s,p)=>s+p.x*w,0)/4,my=torso.reduce((s,p)=>s+p.y*h,0)/4;
 let seed=-1,dist=Infinity;
 for(let i=0;i<mask.length;i++)if(mask[i]>.65&&matte[i]>.60){
  const d=(i%w-mx)**2+(Math.floor(i/w)-my)**2;if(d<dist){seed=i;dist=d;}
 }
 if(seed<0)return false;
 let n=1,read=0,native=0;queue[0]=seed;seen[seed]=1;
 while(read<n){const i=queue[read++],x=i%w;if(matte[i]>.45)native++;
  for(const k of [x?i-1:-1,x+1<w?i+1:-1,i-w,i+w])if(k>=0&&k<mask.length&&!seen[k]&&mask[k]>.09){queue[n++]=k;seen[k]=1;}
 }
 if(n<w*h*.05||native<n*.59)return false;
 if(background.softStudio){
  // The white face of a sneaker can match the sweep exactly. Connect the
  // exterior from the frame, leaving enclosed colour-matched highlights
  // and confidently interior light garments opaque.
  const exterior=new Uint8Array(w*h),inner=new Uint8Array(w*h);
  const step=Math.max(2,Math.round(h*.008));
  for(let y=step;y<h-step;y++)for(let x=step;x<w-step;x++){
   const i=y*w+x;
   if(matte[i]>.97&&matte[i-step]>.95&&matte[i+step]>.95&&matte[i-step*w]>.95&&matte[i+step*w]>.95)inner[i]=1;
  }
  read=0;n=0;
  const visit=i=>{if(!exterior[i]&&!inner[i]&&(!seen[i]||mask[i]<.14)){exterior[i]=1;queue[n++]=i;}};
  for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}
  for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
  while(read<n){
   const i=queue[read++],x=i%w;
   if(x)visit(i-1);if(x+1<w)visit(i+1);if(i>=w)visit(i-w);if(i+w<mask.length)visit(i+w);
  }
  for(let i=0;i<matte.length;i++){
   if(exterior[i])matte[i]=0;
   else if(seen[i]||inner[i]||matte[i]>.55)matte[i]=1;
   else matte[i]=0;
  }
  return true;
 }
 for(let i=0;i<matte.length;i++){
  if(seen[i])matte[i]=mask[i];
  else if(mask[i]<.05&&matte[i]>.97)matte[i]=.98;
  else matte[i]=0;
 }
 return true;
}
function handSkin(prob,matte,raw,w,h,j,headTone,plain){
 const at=i=>({x:j[i].x*w,y:j[i].y*h});
 const refs=headTone?[headTone]:[];
 const windows=[];
 for(const [a,b,c] of [[15,17,19],[16,18,20]]){
  if(j[a].visibility<.28)continue;
  const wrist=at(a),t1=at(b),t2=at(c),dx=(t1.x+t2.x)/2-wrist.x,dy=(t1.y+t2.y)/2-wrist.y;
  const len=Math.max(3,Math.hypot(dx,dy)),radius=Math.max(2.5,Math.min(h*.034,Math.max(h*.013,len*.63)));
  const points=[];
  for(let y=Math.max(0,Math.floor(wrist.y-len*2-radius));y<Math.min(h,wrist.y+len*2+radius);y++)
   for(let x=Math.max(0,Math.floor(wrist.x-len*2-radius));x<Math.min(w,wrist.x+len*2+radius);x++){
    const proj=((x-wrist.x)*dx+(y-wrist.y)*dy)/(len*len);
    if(proj<-.32||proj>1.92)continue;
    const off=Math.hypot(x-wrist.x-dx*proj,y-wrist.y-dy*proj);
    if(off>radius*(1-.23*Math.max(0,proj-1)))continue;
    const i=y*w+x;
    if(matte[i]>.30)points.push(i);
   }
  const reliable=points.filter(i=>prob[i]>.88&&matte[i]>.80);
  if(reliable.length>6)refs.push([0,1,2].map(ch=>median(reliable.map(i=>raw[i*4+ch]))));
  windows.push({points,side:a===15?0:1,wrist,dx,dy,len,radius});
 }
 if(!refs.length)return;
 const signature=(r,g,b)=>{const m=Math.max(32,(r+g+b)/3);return [(r-g)/m,(g-b)/m,m]};
 const tones=refs.map(c=>signature(...c));
 for(const {points:window,wrist,dx,dy,len,radius,side} of windows){
  const recovered=new Set();
  for(const i of window){
   const [a,b,v]=signature(raw[i*4],raw[i*4+1],raw[i*4+2]);
   if(!tones.some(([r,g,m])=>v>m*.34&&v<m*1.72&&Math.hypot(a-r,b-g)<.184&&a>r*.25-.02))continue;
   recovered.add(i);prob[i]=1;
  }
  // Preserve the darker creases between connected fingers.
  for(const i of window)if(!recovered.has(i)){
   const neighbors=[i-w-1,i-w,i-w+1,i-1,i+1,i+w-1,i+w,i+w+1];
   if(neighbors.filter(k=>recovered.has(k)).length>=4)prob[i]=Math.max(prob[i],.95);
  }
  if(recovered.size<5)continue;
  const pending=new Set(window.filter(i=>prob[i]>.48&&matte[i]>.3));
  const parts=[];
  while(pending.size){
   const stack=[pending.values().next().value],part=[];pending.delete(stack[0]);
   while(stack.length){
    const i=stack.pop();part.push(i);
    for(const k of [i-1,i+1,i-w-1,i-w,i-w+1,i+w-1,i+w,i+w+1])if(pending.delete(k))stack.push(k);
   }
   parts.push(part);
  }
  const hand=parts.sort((a,b)=>b.length-a.length)[0];
  if(!hand?.length)continue;
  const blob=new Set(hand),byRow=new Map();
  for(const i of hand){const row=Math.floor(i/w),x=i%w,span=byRow.get(row)||[x,x];span[0]=Math.min(span[0],x);span[1]=Math.max(span[1],x);byRow.set(row,span);}
  for(const i of window)if(!blob.has(i)&&![i-1,i+1,i-w,i+w].some(k=>blob.has(k)))prob[i]=0;
  // A relaxed, exposed fist hanging outside the hip has a real gap to the
  // torso. Keep that gap even when a dark jacket or another person is behind it.
  if(plain||dy<len*.52)continue;
  const hip=at(side===0?23:24),other=at(side===0?24:23),shoulders=Math.abs(at(11).x-at(12).x);
  const direction=hip.x<other.x?-1:1,endOfBody=hip.x+direction*shoulders*.23;
  if((wrist.x-endOfBody)*direction<radius*.72||shoulders<w*.15)continue;
  const rows=[...byRow.keys()].sort((a,b)=>a-b),first=rows.find(y=>byRow.get(y)[1]-byRow.get(y)[0]>=radius*.65);
  if(first===undefined)continue;
  const last=rows.at(-1),outer=wrist.x+direction*(radius*2.6+Math.abs(dx)*1.65);
  const top=first-Math.ceil(len*1.15),wristSpan=byRow.get(first),mid=(wristSpan[0]+wristSpan[1])*.5;
  for(let y=Math.max(0,top);y<=Math.min(h-1,last+Math.ceil(radius*1.15));y++){
   let span=byRow.get(y);
   if(y<first){
    const center=mid+clamp((y-first)*dx/dy,-radius*.68,radius*.68),half=Math.max(radius*.88,(wristSpan[1]-wristSpan[0])*.56+1)+(first-y)*.11;
    span=[center-half,center+half];
   }
   const strength=y<first?unit((y-top)/Math.max(2,radius*.90)):1;
   for(let x=Math.max(0,Math.ceil(Math.min(endOfBody,outer)));x<=Math.min(w-1,Math.floor(Math.max(endOfBody,outer)));x++){
    const fromHand=span?unit((Math.max(span[0]-x,x-span[1])-.85)/1.5):1;
    const awayFromBody=unit((x-endOfBody)*direction/2.7);
    matte[y*w+x]*=1-strength*fromHand*awayFromBody;
   }
  }
 }
}
function cleanSkinIslands(mask,w,h,j){
 const seen=new Uint8Array(mask.length),queue=new Int32Array(mask.length),hands=[15,16,17,18,19,20].map(i=>[j[i].x*w,j[i].y*h]);
 const minimum=Math.max(5,h*h*.00048);
 for(let seed=0;seed<mask.length;seed++){
  if(seen[seed]||mask[seed]<.06)continue;
  let n=1,read=0,hand=false;queue[0]=seed;seen[seed]=1;
  while(read<n){const i=queue[read++],x=i%w,y=Math.floor(i/w);
   if(!hand&&hands.some(([hx,hy])=>(hx-x)**2+(hy-y)**2<(h*.05)**2))hand=true;
   for(const k of [x?i-1:-1,x+1<w?i+1:-1,i-w,i+w])if(k>=0&&k<mask.length&&!seen[k]&&mask[k]>=.06){queue[n++]=k;seen[k]=1;}
  }
  if(n<(hand?Math.max(2,h*h*.000035):minimum))for(let i=0;i<n;i++)mask[queue[i]]=0;
 }
}
function trimHandClothing(skin,body,raw,w,h,j){
 const initial=skin.slice(),step=Math.max(1,Math.round(h/650));
 const directions=[[-1,0],[1,0],[0,-1],[0,1],[-.707,-.707],[.707,-.707],[-.707,.707],[.707,.707]];
 const valid=(x,y)=>x>=0&&x<w&&y>=0&&y<h;
 for(const [wrist,pinky,index] of [[15,17,19],[16,18,20]]){
  if(j[wrist].visibility<.28)continue;
  const points=[wrist,pinky,index].map(k=>({x:j[k].x*w,y:j[k].y*h}));
  const margin=h*.035;
  const x0=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x))-margin)),x1=Math.min(w-1,Math.ceil(Math.max(...points.map(p=>p.x))+margin));
  const y0=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y))-margin)),y1=Math.min(h-1,Math.ceil(Math.max(...points.map(p=>p.y))+margin));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const i=y*w+x;
   if(initial[i]<.02||body[i]<.62)continue;
   let near=Infinity,keep=1;
   for(const [dx,dy] of directions){
    // Only use an observed garment edge next to the hand. A finger crease
    // inside solid skin or the outer silhouette needs no additional trim.
    for(let k=step;k<=Math.min(4*step,near+step*.4);k+=step){
     const xx=Math.round(x+k*dx),yy=Math.round(y+k*dy);
     if(!valid(xx,yy))break;
     const o=yy*w+xx;
     if(body[o]<.70)break;
     if(initial[o]>.09)continue;
     const bx=Math.round(x-dx*(k+2*step)),by=Math.round(y-dy*(k+2*step));
     if(!valid(bx,by)||initial[by*w+bx]<.78)break;
     const inside=(by*w+bx)*4,out=o*4,p=i*4;
     const fr=raw[inside]-raw[out],fg=raw[inside+1]-raw[out+1],fb=raw[inside+2]-raw[out+2];
     const r=raw[p]-raw[out],g=raw[p+1]-raw[out+1],b=raw[p+2]-raw[out+2],d=fr*fr+fg*fg+fb*fb;
     if(d<3200)break;
     const a=(r*fr+g*fg+b*fb)/d;
     const residual=(r-a*fr)**2+(g-a*fg)**2+(b-a*fb)**2;
     // A hand can cast a narrow contact shadow on adjacent trousers, which
     // makes the first cloth pixel darker than the unobstructed sample.
     const min=k<=2*step?-.64:-.14;
     if(a<min||a>1.10||residual>Math.min(720,d*.075+45))break;
     if(k<near){near=k;keep=1;}
     keep=Math.min(keep,unit((a-.43)/.49));
     break;
    }
   }
   skin[i]*=keep;
  }
  // A small fleck can remain outside a newly cleared trouser edge.
  // Retain every contour joined to the hand and remove only isolated dots.
  const neighbours=i=>[i-w,i-1,i+1,i+w].filter(k=>skin[k]>.32);
  const flecks=[];
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const i=y*w+x;
   if(skin[i]<=.32||![i-w,i-1,i+1,i+w].some(k=>initial[k]-skin[k]>.35))continue;
   const part=new Set([i]),limit=3*step*step;
   for(const k of part){
    for(const n of neighbours(k))part.add(n);
    if(part.size>limit)break;
   }
   if(part.size<=limit)flecks.push(...part);
  }
  for(const i of flecks)skin[i]=0;
 }
}
function trimNeckline(skin,body,raw,w,h,j,box,angle){
 const hh=box.height*h,hw=box.width*w,cx=(box.x+box.width/2)*w;
 const eyes=(j[2].y+j[5].y)*h/2,mouth=(j[9].y+j[10].y)*h/2;
 const chin=angle==='back'?(box.y+box.height*.92)*h:mouth+Math.max(hh*.14,mouth-eyes)*.96;
 const top=Math.max(0,Math.ceil(chin)),shoulder=(j[11].y+j[12].y)*h/2;
 const bottom=Math.min(h-1,Math.ceil(Math.min(shoulder+hh*.45,chin+hh*.74)));
 const band=Math.max(2,Math.round(hh*.075));
 for(let x=Math.max(0,Math.floor(cx-hw*.51));x<Math.min(w,cx+hw*.51);x++){
  let edge=bottom;
  while(edge>top&&skin[edge*w+x]<.04)edge--;
  if(edge<=top||edge+band>=h)continue;
  const inside=[],outside=[];
  const inward=Math.sign(cx-x);
  for(let y=Math.max(top,edge-band*3);y<=edge-band*.55;y++)for(let dx=0;dx<=Math.ceil(band*.70);dx++){
   const i=y*w+x+dx*inward;if(skin[i]>.67)inside.push(i);
  }
  for(let y=edge+1;y<=edge+band;y++){
   const i=y*w+x;if(body[i]>.88&&skin[i]<.17)outside.push(i);
  }
  if(inside.length<2||outside.length<2)continue;
  const channels=[0,1,2],sample=(list,k)=>median(list.map(i=>raw[i*4+k]));
  const cloth=channels.map(k=>sample(outside,k)),flesh=channels.map(k=>sample(inside,k)-cloth[k]);
  const distance=flesh.reduce((sum,v)=>sum+v*v,0);
  if(distance<2500)continue;
  // At a contrasting neckline the photographed edge contains both fabric
  // and skin. Keep the skin side of that transition in the reusable matte.
  for(let y=Math.max(top,edge-band*2);y<=edge;y++){
   const i=y*w+x;
   if(!skin[i])continue;
   const a=channels.reduce((sum,k)=>sum+(raw[i*4+k]-cloth[k])*flesh[k],0)/distance;
   if(a<.45&&skin[i]<.045){skin[i]=0;continue;}
   if(a>.95)continue;
   const error=channels.reduce((s,k)=>s+(raw[i*4+k]-cloth[k]-a*flesh[k])**2,0);
   if(error<distance*.10+90)skin[i]*=unit((a-.73)/.22);
  }
 }
}
function restoreCoveredFace(head,skin,raw,matte,box,j,angle){
 if(angle==='back')return;
 const w=head.width,h=head.height,hw=box.width*w,hh=box.height*h;
 const eyes=(j[2].y+j[5].y)*h/2,mouth=(j[9].y+j[10].y)*h/2;
 const depth=mouth-eyes;
 if(depth<hh*.13||depth>hh*.56)return;
 const faceX=(j[9].x+j[10].x)*w/2,headX=(box.x+box.width*.5)*w;
 const cx=faceX*.36+headX*.64,top=Math.max(0,Math.floor(eyes));
 const bottom=Math.min(h-1,Math.ceil(Math.min((box.y+box.height*1.04)*h,mouth+depth*1.04)));
 const x0=Math.max(0,Math.floor(cx-hw*.61)),x1=Math.min(w-1,Math.ceil(cx+hw*.61));
 if(x1<=x0||bottom<=top)return;
 const hc=head.getContext('2d'),sc=skin.getContext('2d');
 const hd=hc.getImageData(x0,top,x1-x0+1,bottom-top+1),sd=sc.getImageData(x0,top,hd.width,hd.height);
 let inside=0,missing=0;
 const colours=[[],[],[]];
 for(let y=top;y<=bottom;y++)for(let x=x0;x<=x1;x++){
  if(y<mouth-depth*.26||y>mouth+depth*.37||Math.abs(x-faceX)>hw*.17)continue;
  const i=y*w+x,a=((y-top)*hd.width+x-x0)*4+3;
  if(matte[i]<.85)continue;
  inside++;
  if(hd.data[a]<155&&sd.data[a]<155){
   missing++;
   for(let k=0;k<3;k++)colours[k].push(raw[i*4+k]);
  }
 }
 if(inside<5||missing/inside<.28)return;
 const covering=colours.map(median);
 // A face covering can be labelled as clothing. At a confirmed interior
 // gap, keep the original silhouette from the eyes through the anatomical
 // chin, including the fabric and its real curved boundary against skin.
 for(let y=top;y<=bottom;y++){
  const v=unit((y-eyes)/Math.max(1,bottom-eyes)),half=hw*(.59-.22*v*v);
  for(let x=x0;x<=x1;x++){
   const i=y*w+x,amount=unit((half-Math.abs(x-cx))/Math.max(1,hw*.035));
   const a=Math.round(matte[i]*amount*raw[i*4+3]);
   if(a<3)continue;
   const k=((y-top)*hd.width+x-x0)*4;
   const rgb=raw.subarray(i*4,i*4+3);
   const skinTone=rgb[0]>rgb[1]*1.055&&rgb[1]>rgb[2]*1.015;
   const belowCover=y>mouth+depth*.16&&(sd.data[k+3]>125||skinTone)&&Math.hypot(rgb[0]-covering[0],rgb[1]-covering[1],rgb[2]-covering[2])>86;
   for(const out of belowCover?[sd.data]:[hd.data,sd.data]){
    if(out[k+3]>=a)continue;
    out[k]=raw[i*4];out[k+1]=raw[i*4+1];out[k+2]=raw[i*4+2];out[k+3]=a;
   }
  }
 }
 hc.putImageData(hd,x0,top);sc.putImageData(sd,x0,top);
}
function trimCrossingLegs(matte,raw,w,h,j,angle){
 if(angle==='side')return;
 const at=i=>({x:j[i].x*w,y:j[i].y*h});
 const horiz=Math.abs(at(11).x-at(12).x);if(horiz<w*.12)return;
 for(const [hip,knee,ankle,other] of [[23,25,27,24],[24,26,28,23]]){
  const H=at(hip),K=at(knee),A=at(ankle),dir=H.x<at(other).x?-1:1;
  if(A.y<H.y+h*.2)continue;
  const tracks=[];let track=[];
  const fingers=Math.max(...[17,18,19,20].map(i=>at(i).y));
  for(let y=Math.max(0,Math.ceil(H.y+(K.y-H.y)*.19));y<Math.min(h,K.y+(A.y-K.y)*.82);y++){
   const from=y<K.y?H:K,to=y<K.y?K:A,cx=from.x+(to.x-from.x)*(y-from.y)/Math.max(1,to.y-from.y);
   const core=[];
   for(let x=Math.ceil(cx-horiz*.065);x<=Math.floor(cx+horiz*.065);x++)if(x>=0&&x<w&&matte[y*w+x]>.68)core.push(y*w+x);
   if(core.length<3)continue;
   const color=[0,1,2].map(ch=>median(core.map(i=>raw[i*4+ch])));
   const maxDist=Math.min(horiz*.75,dir<0?cx:w-1-cx),minDist=Math.max(3,horiz*.13);
   const mismatch=x=>Math.hypot(raw[(y*w+x)*4]-color[0],raw[(y*w+x)*4+1]-color[1],raw[(y*w+x)*4+2]-color[2]);
   const col=d=>Math.round(cx+dir*d);
   const band=Math.max(3,Math.round(horiz*.058));let match;
   for(let d=minDist;d<maxDist-band;d++){
    if(mismatch(col(d))<85||mismatch(col(d-2))>76)continue;
    let stable=true;for(let k=1;k<band;k++)if(mismatch(col(d+k))<80){stable=false;break;}
    if(!stable)continue;
    const x=col(d),guard=col(d+band);
    match={y,x,edge:col(maxDist),outside:matte[y*w+guard]<.3,
     color:[0,1,2].map(k=>raw[(y*w+guard)*4+k])};break;
   }
   if(!match)continue;
   const prev=track.at(-1);
   if(prev&&(y-prev.y>4||Math.abs(match.x-prev.x)>4+Math.abs(y-prev.y)||Math.hypot(...match.color.map((v,k)=>v-prev.color[k]))>86)){tracks.push(track);track=[];}
   track.push(match);
  }
  tracks.push(track);
  for(const run of tracks){
   // Follow an actual clothing edge through the occlusion. It must connect
   // to several rows where the same contrasting patch is outside the native
   // person mask. This preserves contrasting stripes inside the trousers.
   if(run.length<Math.max(8,h*.02)||run.filter(row=>row.outside).length<3)continue;
   for(let k=0;k<run.length;k++){
    const row=run[k],next=run[k+1]||row;
    for(let y=row.y;y<=row.y+Math.min(3,Math.max(0,next.y-row.y-1));y++){
     const start=Math.round(row.x+(next.x-row.x)*(y-row.y)/Math.max(1,next.y-row.y));
     const stop=y<fingers+h*.012?Math.round(start+dir*horiz*.14):row.edge;
     for(let x=start;dir<0?x>=stop:x<=stop;x+=dir){
      if(x<0||x>=w)break;
      matte[y*w+x]*=x===start?.24:0;
     }
    }
   }
  }
 }
}
function alignFeet(j,matte,w,h,angle){
 const soles=[];
 for(const [a,heel,toe,other] of [[27,29,31,28],[28,30,32,27]]){
  const p=j[a],t=j[toe],side=j[other],gap=(side.x-p.x)*w,mid=(side.x+p.x)*w/2;
  const reach=Math.max(Math.hypot((p.x-t.x)*w,(p.y-t.y)*h),h*.047),margin=angle==='side'?1.25:.68,left=Math.min(p.x,t.x)*w-reach*margin,right=Math.max(p.x,t.x)*w+reach*margin;
  const start=Math.max(0,Math.floor(p.y*h-reach*.24)),end=Math.min(h,Math.ceil(Math.max(t.y,p.y)*h+reach*1.18));
  let l=w,r=-1,last=-1;
  for(let y=start;y<end;y++){
   let hits=0,lo=w,hi=-1;
   for(let x=Math.max(0,Math.floor(left));x<Math.min(w,right);x++){
    if(angle!=='side'&&Math.abs(gap)>reach*.58&&(gap>0?x>=mid:x<mid))continue;
    if(matte[y*w+x]<.58)continue;hits++;lo=Math.min(lo,x);hi=Math.max(hi,x);
   }
   if(hits>=Math.max(2,reach*.13)){last=y;l=Math.min(l,lo);r=Math.max(r,hi);}
  }
  if(last<0){soles.push(null);continue;}
  const delta=clamp(last-h*.012-t.y*h,0,reach*.66);
  j[toe].y+=delta/h;j[heel].y+=delta*.70/h;j[a].y+=delta*.70/h;
  if(angle==='side'&&r>l&&Math.abs(t.x-p.x)*w>reach*.30)j[toe].x=(t.x<p.x?l+(r-l)*.06:r-(r-l)*.06)/w;
  soles.push({x:l/w,y:start/h,width:(r-l+1)/w,height:(last-start+1)/h});
 }
 return soles;
}
async function inferProfileHead(scan,ow,oh,angle){
 const w=scan.width,h=scan.height;
 let found;
 const inspect=async textures=>(await poseModel(textures)).detect(scan,result=>{
  const people=result.landmarks.filter(j=>angle==='side'
   ?Math.max(j[11].visibility,j[12].visibility)>.3
   :Math.min(j[11].visibility,j[12].visibility)>.3);
  if(people.length!==1)return;
  const j=people[0],ears=[j[7],j[8]],nose=j[0],shx=(j[11].x+j[12].x)*w/2;
  const shoulders=Math.hypot((j[11].x-j[12].x)*w,(j[11].y-j[12].y)*h);
  const torso=(Math.hypot((j[11].x-j[23].x)*w,(j[11].y-j[23].y)*h)+Math.hypot((j[12].x-j[24].x)*w,(j[12].y-j[24].y)*h))*.5;
  const headH=Math.max(torso*.48,shoulders*.50),headW=Math.max(torso*(angle==='side'?.50:.41),shoulders*.39);
  const cx=(ears[0].x+ears[1].x)*w*.50,cy=nose.y*h;
  let top=cy-headH*.56,left=cx-headW*.50,right=cx+headW*.50;
  const original=result.landmarks.indexOf(j),m=result.segmentationMasks?.[original],pixels=m&&instancePixels(m);
  if(pixels){
   let extents=[];
   for(let y=Math.max(0,Math.floor((cy-headH*1.05)*m.height/h));y<Math.min(m.height,(cy+headH*.27)*m.height/h);y++){
    let a=Infinity,b=-Infinity;
    for(let x=Math.max(0,Math.floor((cx-headW*.82)*m.width/w));x<Math.min(m.width,(cx+headW*.82)*m.width/w);x++)if(pixels[y*m.width+x]>.58){a=Math.min(a,x*w/m.width);b=Math.max(b,x*w/m.width);}
    if(b-a>headW*.15)extents.push([y*h/m.height,a,b]);
   }
   if(extents.length){top=extents[0][0];left=Math.min(...extents.map(v=>v[1]));right=Math.max(...extents.map(v=>v[2]));}
  }
  if(!Number.isFinite(left+right+top)||headH<11||Math.abs(cx-shx)>torso*1.1)return;
  found={x:left*ow/w,y:Math.max(0,top)*oh/h,width:(right-left)*ow/w,height:(Math.max(cy+headH*.44,top+headH*.82)-top)*oh/h};
 });
 try{await inspect(true)}catch{/* CPU can still measure this photograph. */}
 if(!found)await inspect(false);
 if(!found)throw failure('HEAD_BOX_REQUIRED','모델로 쓸 사람의 머리 영역을 지정해 주세요.');
 return found;
}
// Registration already produced a transparent, isolated person. Profile face
// detectors enclose the features facing the camera and may omit the entire
// back of the skull. Use the original keyed silhouette down to the jaw, then
// transition to the semantic mask before the sweatshirt collar.
function registeredProfileHead(photo,head,points){
 const width=photo.naturalWidth||photo.width,height=photo.naturalHeight||photo.height;
 const eye=(points[2].y+points[5].y)*height/2;
 const mouth=(points[9].y+points[10].y)*height/2;
 const shoulder=(points[11].y+points[12].y)*height/2;
 if(!(mouth>eye&&shoulder>mouth))return head;
 const jaw=Math.round(mouth+Math.min((mouth-eye)*.75,(shoulder-mouth)*.40));
 const fade=Math.max(3,Math.round((mouth-eye)*.30));
 const bottom=Math.min(height,Math.max(jaw+fade,Math.ceil(head.crop.y+head.crop.height)));
 const canvas=surface(width,bottom),ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(photo,0,0);
 const original=ctx.getImageData(0,0,width,bottom);
 ctx.clearRect(0,0,width,bottom);
 ctx.drawImage(head.canvas,head.crop.x,head.crop.y,head.crop.width,head.crop.height);
 const parsed=ctx.getImageData(0,0,width,bottom).data;
 const box=mergeProfileSilhouette(original,parsed,jaw,fade,eye);
 if(!box)return head;
 ctx.putImageData(original,0,0);
 const x=Math.max(0,Math.floor(Math.min(box.x-2,head.crop.x)));
 const y=Math.max(0,Math.floor(Math.min(box.y-2,head.crop.y)));
 const end=Math.min(width,Math.ceil(Math.max(box.x+box.width+2,head.crop.x+head.crop.width)));
 const crop={x,y,width:end-x,height:bottom-y};
 const cut=surface(crop.width,crop.height);
 cut.getContext('2d').drawImage(canvas,-x,-y);
 const direction=points[0].x-(points[7].x+points[8].x)/2;
 const facing=Math.abs(direction*width)>box.width*.1?(direction<0?'left':'right'):head.facing;
 return {...head,canvas:cut,crop,headBox:box,crown:box.y,facing,profileCutout:true};
}

export function mergeProfileSilhouette(original,parsed,jaw,fade,eye){
 const {width,height,data}=original;
 let left=width,right=-1,top=height;
 for(let y=0;y<height;y++){
  const keep=unit((jaw+fade-y)/fade);
  for(let x=0;x<width;x++){
   const i=(y*width+x)*4+3,alpha=data[i];
   if(y<=jaw&&alpha>=128){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);}
   data[i]=Math.min(alpha,Math.max(parsed[i],Math.round(alpha*keep)));
  }
 }
 // Opaque inputs (e.g. a legacy registration) have no usable silhouette.
 if(left<=0||right>=width-1||top>=eye||right<=left)return null;
 return {x:left,y:top,width:right-left+1,height:jaw-top+1};
}
// Both transparent canvases and all 33 pose landmarks share one photograph's
// crop. headBox input/crop output use source pixels. Landmark x/y and returned
// headBox use normalized output-canvas coordinates.
export async function extractPerson(image,{headBox,angle='front',profileCutout}={}){
 const ow=image.naturalWidth||image.videoWidth||image.width,oh=image.naturalHeight||image.videoHeight||image.height;
 if(!ow||!oh)throw incomplete();
 const photoScale=Math.min(1,1152/Math.max(ow,oh)),w=Math.round(ow*photoScale),h=Math.round(oh*photoScale);
 const scan=surface(w,h);scan.getContext('2d').drawImage(image,0,0,w,h);
 let head;
 try{head=await extractHead(image,{headBox,angle})}catch(e){
  if(headBox||e.ambiguous||e.code!=='HEAD_BOX_REQUIRED')throw e;
  head=await extractHead(image,{headBox:await inferProfileHead(scan,ow,oh,angle),angle});
 }
 const headOnScan={x:head.headBox.x*w/ow,y:head.headBox.y*h/oh,width:head.headBox.width*w/ow,height:head.headBox.height*h/oh};
 let points,instance;
 // Keep exceptions inside MediaPipe's result callback so it can release its
 // textures before retrying the same photograph with the CPU detector.
 const detect=async textures=>{
  let rejected;
  (await poseModel(textures)).detect(scan,r=>{try{
   const index=choosePose(r.landmarks,headOnScan,w,h);
   const candidate=r.landmarks[index].map(p=>({x:p.x,y:p.y,z:p.z,visibility:p.visibility??1}));
   checkLegs(candidate,w,h,angle);
   const m=r.segmentationMasks?.[index];
   const data=m&&instancePixels(m);
   instance=data?{data,width:m.width,height:m.height}:landmarkEnvelope(candidate,headOnScan,w,h);
   points=candidate;
  }catch(e){rejected=e;}});
  if(rejected)throw rejected;
 };
 try{await detect(true);}catch(e){
  if(e.code&&!profileCutout)throw e;
  await detect(false);
 }
 if(profileCutout)head=registeredProfileHead(profileCutout,head,points);
 const box=posedBounds(instance,points,w,h);
 if(instance.approximate){box.height=Math.min(h-box.y,box.height+Math.ceil(h*.10));}
 const parser=await personParser();
 const lower=angle==='side'&&profileFeet(scan,points,parser);
 if(lower){
  const margin=Math.ceil(h*.017),left=Math.max(0,Math.min(box.x,lower.left-margin));
  box.width=Math.min(w,Math.max(box.x+box.width,lower.right+margin+1))-left;box.x=left;
  box.height=Math.min(h,Math.max(box.y+box.height,lower.bottom+margin+1))-box.y;
 }
 // Include the clean, dedicated head matte even if low-resolution pose
 // segmentation trims the top of a hat or a loose strand.
 const l=Math.min(box.x,Math.floor(head.crop.x*w/ow)),t=Math.min(box.y,Math.floor(head.crop.y*h/oh));
 box.width=Math.max(box.x+box.width,Math.ceil((head.crop.x+head.crop.width)*w/ow))-l;
 box.height=Math.max(box.y+box.height,Math.ceil((head.crop.y+head.crop.height)*h/oh))-t;box.x=l;box.y=t;
 const cw=box.width,ch=box.height,crop={x:l*ow/w,y:t*oh/h,width:cw*ow/w,height:ch*oh/h};
 const cut=surface(cw,ch),g=cut.getContext('2d',{willReadFrequently:true});
 g.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,cw,ch);
 const raw=g.getImageData(0,0,cw,ch).data;
 // Keep aspect ratio during semantic parsing. A tight portrait fills more of
 // the segmenter's input than the original scene containing other people.
 const size=448,square=surface(size,size),side=Math.max(cw,ch),sx=(side-cw)/2,sy=(side-ch)/2;
 square.getContext('2d').drawImage(cut,sx*size/side,sy*size/side,cw*size/side,ch*size/side);
 const classes=localClasses(square,parser);
 const ap=new Float32Array(cw*ch),sp=new Float32Array(cw*ch);
 const normalized=points.map(p=>({x:(p.x*w-l)/cw,y:(p.y*h-t)/ch,z:p.z*w/cw,visibility:p.visibility}));
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
  const i=y*cw+x,ix=(x+l+.5)*instance.width/w-.5,iy=(y+t+.5)*instance.height/h-.5;
  const q=bilinear(instance.data,instance.width,instance.height,ix,iy);
  const ax=(x+sx+.5)*classes.w/side-.5,ay=(y+sy+.5)*classes.h/side-.5;
  const fg=bilinear(classes.subject,classes.w,classes.h,ax,ay),flesh=bilinear(classes.flesh,classes.w,classes.h,ax,ay);
  ap[i]=unit((q-.24)/.50)*(instance.approximate?unit((fg-.23)/.52):1);
  sp[i]=unit((flesh-.28)/.50);
 }
 const matte=smoothEdges(ap,raw,cw,ch),skinMatte=new Float32Array(ap.length);
 const backdrop=cleanBackdrop(raw,cw,ch),plain=recoverPlainSilhouette(matte,cw,ch,normalized,backdrop);
 if(!plain)trimCrossingLegs(matte,raw,cw,ch,normalized,angle);
 if(lower){
  for(const [i,[left,right]] of lower.rows.entries()){
   const y=lower.start+i-t;
   for(let x=Math.max(0,left-3-l);x<Math.min(cw,right+4-l);x++){
    const p=unit((lower.prob(x+l,y+t)-.34)/.42),k=y*cw+x;
    matte[k]=Math.max(matte[k],p);
   }
  }
  for(let i=25;i<=32;i++){
   const hip=normalized[23+(i-25)%2];
   normalized[i].y=hip.y+(normalized[i].y-hip.y)*lower.scale;
  }
 }
 handSkin(sp,matte,raw,cw,ch,normalized,head.skin,plain);
 const feet=alignFeet(normalized,matte,cw,ch,angle);
 for(let i=0;i<matte.length;i++)skinMatte[i]=matte[i]*sp[i];
 cleanSkinIslands(skinMatte,cw,ch,normalized);
 trimHandClothing(skinMatte,matte,raw,cw,ch,normalized);
 const normalizedHead={x:(head.headBox.x-crop.x)/crop.width,y:(head.headBox.y-crop.y)/crop.height,width:head.headBox.width/crop.width,height:head.headBox.height/crop.height};
 trimNeckline(skinMatte,matte,raw,cw,ch,normalized,normalizedHead,angle);
 const canvas=pixelAlpha(raw,cw,ch,matte),skin=pixelAlpha(raw,cw,ch,skinMatte),headLayer=surface(cw,ch);
 const hx=(head.crop.x-crop.x)*cw/crop.width,hy=(head.crop.y-crop.y)*ch/crop.height;
 for(const output of [canvas,skin,headLayer])output.getContext('2d').drawImage(head.canvas,hx,hy,head.crop.width*cw/crop.width,head.crop.height*ch/crop.height);
 restoreCoveredFace(headLayer,skin,raw,matte,normalizedHead,normalized,angle);
 if(plain&&backdrop.softStudio)studioContours([canvas,skin,headLayer],matte,raw,cw,ch,backdrop.color);
 return {canvas,skin,head:headLayer,sourceImage:image,landmarks:normalized,headBox:normalizedHead,crop,facing:head.facing,feet,maskSource:instance.approximate?'pose-and-semantics':'pose-instance',profileCutout:head.profileCutout===true};
}
