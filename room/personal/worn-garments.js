import {wornMaterial} from './worn-materials.js';
import {neutralItems} from './garment-textures.js';
import {loadBitmap} from '../photo-cutout.js';
import {trouserFabric,mapTrousers} from './trouser-fit.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const blend=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const p=(x,y)=>({x,y});
const mid=(a,b,t=.5)=>p(blend(a.x,b.x,t),blend(a.y,b.y,t));
const add=(a,n,k)=>p(a.x+n.x*k,a.y+n.y*k);
const len=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const dir=(a,b)=>{const d=len(a,b)||1;return p((b.x-a.x)/d,(b.y-a.y)/d)};
const dot=(a,b,n)=>(a.x-b.x)*n.x+(a.y-b.y)*n.y;
const sideOf=n=>p(n.y,-n.x);
function surface(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}

function skeleton(person,angle){
 const w=person.canvas.width,h=person.canvas.height,flip=angle==='side'&&person.facing==='right';
 const points=person.landmarks.map(l=>({...l,x:(flip?1-l.x:l.x)*w,y:l.y*h}));
 const skin=person.skin.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const photo=person.canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 function opacity(pixels,q){
  const x=Math.round(flip?w-1-q.x:q.x),y=Math.round(q.y);
  return x<0||y<0||x>=w||y>=h?0:pixels[(y*w+x)*4+3];
 }
 const sides=[0,1].map(i=>({shoulder:points[11+i],elbow:points[13+i],wrist:points[15+i],
  hip:points[23+i],knee:points[25+i],ankle:points[27+i],fingers:mid(points[17+i],points[19+i])}));
 if(angle==='side')sides.sort((a,b)=>a.shoulder.z-b.shoulder.z);
 else sides.sort((a,b)=>a.shoulder.x-b.shoulder.x);
 const shoulder=mid(sides[0].shoulder,sides[1].shoulder),hip=mid(sides[0].hip,sides[1].hip);
 const length=len(shoulder,hip);
 if(!Number.isFinite(length)||length<20||hip.y<=shoulder.y+length*.65)return null;
 // Resolve the end of a long photographed sleeve against visible skin.
 // This keeps the original hand just beyond its cuff even on loose outerwear.
 for(const s of sides){
  const axis=dir(s.elbow,s.wrist),cross=sideOf(axis),rows=[];
  for(let t=-length*.045;t<=length*.24;t+=1){
   let n=0,x=0;for(let a=-length*.105;a<=length*.105;a+=1){
    if(opacity(skin,add(add(s.wrist,axis,t),cross,a))>=156){n++;x+=a;}
   }
   if(n>=length*.022)rows.push({t,across:x/n,count:n});
  }
  const first=rows[0];
  if(first&&first.t>1){
   const contact=rows.filter(row=>row.t<=first.t+length*.052);
   const center=contact.reduce((sum,row)=>sum+row.across*row.count,0)/contact.reduce((sum,row)=>sum+row.count,0);
   s.wrist={...s.wrist,...add(add(s.wrist,axis,first.t+length*.017),cross,center)};
  }
 }
 const knee=mid(sides[0].knee,sides[1].knee),spine=dir(shoulder,hip),cross=sideOf(spine);
 // The native photograph already contains the wearer's neck. Its lowest
 // visible central skin gives the crewneck/collar a genuine point of contact.
 const necks=[];
 for(let u=-.067*length;u<=.067*length;u+=1){
  let last;
  for(let v=-.47*length;v<=.035*length;v+=1){
   const q=add(add(shoulder,cross,u),spine,v);
   if(opacity(skin,q)>157)last=v;
  }
  if(last!==undefined)necks.push(last);
 }
 necks.sort((a,b)=>a-b);
 const neckDepth=necks.length?necks[Math.floor((necks.length-1)*.4)]:-length*.15;
 let thickness=0;
 if(angle==='side'){
  for(const t of [.34,.50,.65]){
   const c=mid(shoulder,hip,t);
   for(const sign of [-1,1]){
    let last=0;for(let i=0;i<length*.58;i++){
     if(opacity(photo,add(c,cross,sign*i))>=120)last=i;else if(last>0)break;
    }
    thickness+=last/3;
   }
  }
 }
 return {w,h,flip,sides,shoulder,hip,knee,spine,cross,length,thickness,angle,points,neckDepth,photo,skin,feet:person.feet};
}
function familiarPose(t,upper){
 const {sides,length,angle}=t;
 if(upper){
  // A photographed arm down the side cannot provide the missing chest in
  // a crossed-arm or overhead pose. The pose-specific flat garment handles it.
  const checked=angle==='side'?[sides[0]]:sides;
  return checked.every(s=>s.elbow.visibility>.25&&s.wrist.visibility>.22&&s.wrist.y>s.shoulder.y+length*.32
   &&s.elbow.y>s.shoulder.y+length*.06&&len(s.shoulder,s.wrist)>length*.63
   &&(angle==='side'||(s.wrist.x-t.shoulder.x)*(s.shoulder.x-t.shoulder.x)>=-length*length*.015));
 }
 if(angle==='side'&&len(sides[0].ankle,sides[1].ankle)>length*.48)return false;
 return (angle==='side'?[sides[0]]:sides).every(s=>s.knee.y>s.hip.y+length*.26&&s.ankle.y>s.knee.y+length*.14);
}

const key=(side,name)=>side+name[0].toUpperCase()+name.slice(1);
function sourceFrame(material,angle){
 const j=material.joints||{},side=angle==='side';
 const at=(name,x,y)=>{const a=j[name];return Array.isArray(a)?p(a[0],a[1]):a?.x!==undefined?p(a.x,a.y):p(x,y)};
 const sides=['left','right'].map((s,i)=>{
  const xx=(l,r)=>side?(l+r)/2:i?r:l;
  return {shoulder:at(key(s,'shoulder'),xx(144,416),316),elbow:at(key(s,'elbow'),xx(99,461),549),
   wrist:at(key(s,'wrist'),xx(99,461),763),hip:at(key(s,'hip'),xx(212,348),699),
   knee:at(key(s,'knee'),xx(199,360),1020),ankle:at(key(s,'ankle'),xx(198,362),1338)};
 });
 const shoulder=mid(sides[0].shoulder,sides[1].shoulder),hip=mid(sides[0].hip,sides[1].hip);
 const length=len(shoulder,hip),spine=dir(shoulder,hip),cross=sideOf(spine);
 const frame={sides,shoulder,hip,length,spine,cross,neck:at('neck',shoulder.x,shoulder.y-length*.22)};
 const tex=chart(material),[x0,y0,bw,bh]=material.box;
 function opaque(q){
  const x=Math.floor((q.x-x0)/bw*tex.w),y=Math.floor((q.y-y0)/bh*tex.h);
  return x>=0&&x<tex.w&&y>=0&&y<tex.h&&tex.rgba[(y*tex.w+x)*4+3]>115;
 }
 for(const S of sides){
  const axis=dir(S.elbow,S.wrist),n=sideOf(axis);let end,started=false,missing=0;
  // The anatomy annotation is the actual wrist. A photographed cuff can
  // finish higher (or lower). Measure the fabric edge independently of
  // fingers or coat panels beyond this cuff, then attach it to the wearer.
  for(let v=-length*.23;v<=length*.12;v++){
   const sample=add(S.wrist,axis,v);let solid=0;
   for(let a=-4;a<=4;a++)if(opaque(add(sample,n,a*length*.009)))solid++;
   if(solid>=4){end=v;started=true;missing=0}else if(started&&++missing>3)break;
  }
  if(end!==undefined&&end>-.175*length){
   const q=add(S.wrist,axis,end-length*.030),edges=[];
   for(const sign of [-1,1]){
    let reach=0;
    for(let a=0;a<length*.12;a++)if(opaque(add(q,n,sign*a)))reach=a;else if(reach>0)break;
    edges.push(reach);
   }
   const center=clamp((edges[1]-edges[0])*.5,-length*.046,length*.046);
   S.wrist=add(add(S.wrist,axis,end),n,center);
  }
  // Some long cargo cuffs finish above the generic studio ankle marker.
  // Use their real photographed hem so the transplanted trouser still meets
  // the wearer's ankle. A short or skirt has no material in this window.
  const leg=dir(S.knee,S.ankle),across=sideOf(leg);let hem;
  for(let v=-length*.14;v<=length*.08;v++){
   const q=add(S.ankle,leg,v);
   let hit=0;for(let a=-3;a<=3;a++)if(opaque(add(q,across,a*length*.012)))hit++;
   if(hit>=4)hem=v;
  }
  if(hem!==undefined)S.ankle=add(S.ankle,leg,hem-length*.021);
 }
 const center=at('neck',shoulder.x,shoulder.y),col=[];
 for(let y=y0;y<y0+bh;y+=1)if(opaque(p(center.x,y)))col.push(y);
 if(col.length){frame.fabricTop=col[0];frame.fabricHem=col[col.length-1];}
 return frame;
}

function limb(q,source,target,widthScale){
 const [a,b,c]=source,[A,B,C]=target;
 const candidates=[[a,b,A,B],[b,c,B,C]].map(([p0,p1,t0,t1],i)=>{
  const axis=dir(p0,p1),length=len(p0,p1),raw=dot(q,p0,axis)/length;
  const value=clamp(raw,i?0:-.32,i?1.17:1),from=mid(p0,p1,value),to=mid(t0,t1,value);
  return {i,value,from,to,axis,bone:dir(t0,t1),distance:len(q,from)};
 });
 const pick=candidates[0].distance<=candidates[1].distance?candidates[0]:candidates[1];
 const along=pick.i+pick.value;
 // The normal turns continuously around the elbow/knee. Its shared
 // orientation on both sides of the joint preserves quilting and stripes.
 const turn=smooth((along-.76)/.48),d=mid(dir(a,b),dir(b,c),turn),D=mid(dir(A,B),dir(B,C),turn);
 const n=sideOf(dir(p(0,0),d)),N=sideOf(dir(p(0,0),D));
 return {point:add(pick.to,N,dot(q,pick.from,n)*widthScale),distance:pick.distance,along};
}
function mapping(material,t,upper,innerTop){
 const s=sourceFrame(material,t.angle),ys=t.length/s.length,side=t.angle==='side';
 if(!upper&&material.trouser)return mapTrousers(material,t,s);
 const width=(S,T)=>clamp(len(T[0],T[1])/Math.max(1,len(S[0],S[1])),ys*.69,ys*1.43);
 const sideScale=ys*clamp(t.thickness/(t.length*.48),.75,1.20);
 const sh=side?sideScale:width(s.sides.map(a=>a.shoulder),t.sides.map(a=>a.shoulder));
 const hp=side?sideScale:width(s.sides.map(a=>a.hip),t.sides.map(a=>a.hip));
 const limbs=s.sides.map((S,i)=>{
  const T=t.sides[i],ks=upper?['shoulder','elbow','wrist']:['hip','knee','ankle'];
  return [ks.map(k=>S[k]),ks.map(k=>T[k])];
 });
 let neckLift=0,hemDrop=0;
 if(innerTop&&s.fabricTop!==undefined){
  const originalTop=(s.fabricTop-s.shoulder.y)*ys;
  // An intentionally open back sits below the shoulder line. Keep its
  // photographed scoop instead of stretching its center up toward the nape.
  if(t.angle!=='back'||originalTop<t.length*.04)
   neckLift=clamp(t.neckDepth-originalTop-1,-t.length*.19,t.length*.1);
  const originalEnd=(s.fabricHem-s.shoulder.y)*ys;
  // A shirt photographed tucked high must still overlap the uploaded
  // person's waistband even when it is worn inside another photographed coat.
  hemDrop=clamp(t.length*.925-originalEnd,0,t.length*.25);
 }
 return q=>{
  const v=dot(q,s.shoulder,s.spine)/s.length,x=dot(q,mid(s.shoulder,s.hip,v),s.cross);
  let center=v<=1?mid(t.shoulder,t.hip,v):add(t.hip,dir(t.hip,t.knee),(v-1)*t.length);
  const lateral=blend(sh,hp,smooth(v));
  let body=add(center,t.cross,x*lateral);
  if(innerTop){
   const across=Math.abs(x)/Math.max(1,len(s.sides[0].shoulder,s.sides[1].shoulder)*.50,s.length*.26);
   const nearNeck=Math.exp(-across*across*2.0)*smooth((.33-v)/.39);
   body=add(body,t.spine,neckLift*nearNeck+hemDrop*smooth((v-.13)/.50));
  }
  if(!upper&&v<1.02)return body;
  const ids=side?[0]:[0,1],choices=ids.map(i=>{
   const angle=upper?ys*.44+sh*.56:ys*.38+hp*.62;
   return {...limb(q,...limbs[i],angle),i};
  });
  const choice=choices.sort((a,b)=>a.distance-b.distance)[0];
  if(!upper){
   const w=smooth((v-.99)/.36);
   return mid(body,choice.point,w);
  }
  const slack=material.armRadius||s.length*(material.cat==='아우터'?.17:.135);
  const radius=slack*blend(1.08,.74,smooth(choice.along/2));
  let weight=smooth((1.64-choice.distance/radius)/.85)*smooth((choice.along+.16)/.47);
  if(!side){
   const sourceWidth=len(s.sides[0].shoulder,s.sides[1].shoulder);
   weight*=smooth((Math.abs(x)/Math.max(1,sourceWidth*.5)-.61)/.33);
   // Below the elbow the sleeve and the body panels can touch in the
   // catalog shot. Anchor the latter to the wearer's waist, otherwise their
   // hem follows the lower wrist and splits into two downward wings.
   const arm=s.sides[choice.i],near=choice.along<1?arm.shoulder:arm.elbow;
   const far=choice.along<1?arm.elbow:arm.wrist;
   const u=clamp((q.y-near.y)/(far.y-near.y||1),0,1);
   const sleeveX=blend(near.x,far.x,u),inward=choice.i?-1:1;
   const towardCenter=(q.x-sleeveX)*inward/s.length;
   const inSleeve=smooth((.090-towardCenter)/.047);
   weight*=blend(1,inSleeve,smooth((v-.44)/.31));
  }
  return mid(body,choice.point,weight);
 };
}

const charts=new WeakMap();
function chart(material){
 const image=material.image;let data=charts.get(image);if(data)return data;
 const w=image.width,h=image.height,rgba=image.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 // A finer UV grid at the wrists and neckline avoids a kink in the fabric
 // when the wearer has a different shoulder slope from the product photo.
 const spacing=clamp(Math.round(Math.max(w,h)/52),8,19),cols=Math.ceil(w/spacing),rows=Math.ceil(h/spacing);
 const occupied=new Uint8Array(rows*cols);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(rgba[4*(y*w+x)+3]>1)
  occupied[Math.min(rows-1,Math.floor(y*rows/h))*cols+Math.min(cols-1,Math.floor(x*cols/w))]=1;
 data={w,h,rgba,cols,rows,occupied};charts.set(image,data);return data;
}
function paintTri(frame,cloth,uv,dest){
 const [a,b,c]=dest,[u,v,z]=uv,ab=p(b.x-a.x,b.y-a.y),ac=p(c.x-a.x,c.y-a.y);
 const det=ab.x*ac.y-ab.y*ac.x;if(Math.abs(det)<.015)return;
 const minX=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5)),maxX=Math.min(frame.width-1,Math.floor(Math.max(a.x,b.x,c.x)-.5));
 const minY=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5)),maxY=Math.min(frame.height-1,Math.floor(Math.max(a.y,b.y,c.y)-.5));
 const src=cloth.rgba,dst=frame.data,sw=cloth.w,sh=cloth.h;
 for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
  const xx=x+.5-a.x,yy=y+.5-a.y,f=(xx*ac.y-yy*ac.x)/det,g=(ab.x*yy-ab.y*xx)/det;
  if(f<-.00001||g<-.00001||f+g>1.00001)continue;
  const tx=clamp(u.x+f*(v.x-u.x)+g*(z.x-u.x)-.5,0,sw-1),ty=clamp(u.y+f*(v.y-u.y)+g*(z.y-u.y)-.5,0,sh-1);
  const ix=Math.floor(tx),iy=Math.floor(ty),rx=tx-ix,ry=ty-iy,k=(iy*sw+ix)*4,
   kr=k+(ix+1<sw?4:0),kd=k+(iy+1<sh?sw*4:0),kb=kr+kd-k;
  const w0=(1-rx)*(1-ry)*src[k+3],w1=rx*(1-ry)*src[kr+3],w2=(1-rx)*ry*src[kd+3],w3=rx*ry*src[kb+3];
  const alpha=w0+w1+w2+w3,at=(y*frame.width+x)*4;
  if(alpha<2||alpha<dst[at+3])continue;
  for(let ch=0;ch<3;ch++)dst[at+ch]=(w0*src[k+ch]+w1*src[kr+ch]+w2*src[kd+ch]+w3*src[kb+ch])/alpha;
  dst[at+3]=alpha;
 }
}
function warp(material,t,upper,innerTop=false,reference=material){
 const cloth=chart(material),{w,h,cols,rows}=cloth,project=mapping(reference,t,upper,innerTop);
 const scale=t.h<580?2:1,canvas=surface(t.w*scale,t.h*scale),ctx=canvas.getContext('2d'),pixels=ctx.createImageData(canvas.width,canvas.height);
 const [left,top,bw,bh]=material.box;
 const split=project.splitX===undefined?null:(project.splitX-left)/bw*w;
 function panel(x0,x1,y0,y1,part){
  const uv=[p(x0,y0),p(x1,y0),p(x1,y1),p(x0,y1)];
  const d=uv.map(v=>{const q=project(p(left+v.x/w*bw,top+v.y/h*bh),part);return p(q.x*scale,q.y*scale)});
  paintTri(pixels,cloth,[uv[0],uv[1],uv[2]],[d[0],d[1],d[2]]);
  paintTri(pixels,cloth,[uv[0],uv[2],uv[3]],[d[0],d[2],d[3]]);
 }
 let previous;
 for(let row=0;row<=rows;row++){
  const line=[],y=row*h/rows;
  for(let col=0;col<=cols;col++){
   const x=col*w/cols,to=project(p(left+x/w*bw,top+y/h*bh));
   line.push({uv:p(x,y),d:p((t.flip?t.w-to.x:to.x)*scale,to.y*scale)});
   if(!row||!col||!cloth.occupied[(row-1)*cols+col-1])continue;
   if(split!==null&&x-w/cols<=split&&split<=x){
    const lo=(col-1)*w/cols,hi=col*w/cols,y0=(row-1)*h/rows;
    if(split>lo)panel(lo,split,y0,y,0);
    if(hi>split)panel(split,hi,y0,y,1);
    continue;
   }
   const A=previous[col-1],B=previous[col],C=line[col],D=line[col-1];
   paintTri(pixels,cloth,[A.uv,B.uv,C.uv],[A.d,B.d,C.d]);paintTri(pixels,cloth,[A.uv,C.uv,D.uv],[A.d,C.d,D.d]);
  }
  previous=line;
 }
 ctx.putImageData(pixels,0,0);
 if(scale===1)return canvas;
 const out=surface(t.w,t.h);out.getContext('2d').drawImage(canvas,0,0,t.w,t.h);return out;
}
function meetNeck(photo,person,t){
 // Different collars and camera heights can leave a few background pixels
 // between the real neck and the lifted garment. Bring the actual cloth
 // edge up underneath the skin, with a short continuous stretch below it.
 const ctx=photo.getContext('2d',{willReadFrequently:true}),w=t.w,h=t.h;
 const skin=person.skin.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const frame=ctx.getImageData(0,0,w,h),original=frame.data.slice();
 const cx=t.flip?w-t.shoulder.x:t.shoulder.x,cy=t.shoulder.y+t.neckDepth;
 const r=t.length*.19,from=Math.max(0,Math.floor(cy-t.length*.12)),to=Math.min(h-1,Math.ceil(cy+t.length*.11));
 const lum=(a,k)=>a[k]*.30+a[k+1]*.58+a[k+2]*.12;
 for(let x=Math.max(0,Math.floor(cx-r));x<Math.min(w,cx+r);x++){
  let end=-1,edge=-1,maxLight=0;
  for(let y=from;y<=to;y++){
   const k=4*(y*w+x),light=lum(skin,k);
   if(skin[k+3]>178){maxLight=Math.max(maxLight,light);if(light>maxLight*.61)end=y;}
   if(edge<0&&original[k+3]>156)edge=y;
  }
  if(end<0||edge<0||edge<end||edge-end>t.length*.105)continue;
  const target=Math.max(from,end-.75),finish=Math.min(h-1,Math.ceil(edge+t.length*.16));
  for(let y=Math.ceil(target);y<finish;y++){
   const sy=edge+(y-target)*(finish-edge)/(finish-target),iy=Math.floor(sy),f=sy-iy;
   const k=4*(y*w+x),a=4*(iy*w+x),b=a+4*w;
   for(let ch=0;ch<4;ch++)frame.data[k+ch]=blend(original[a+ch],original[b+ch],f);
  }
 }
 ctx.putImageData(frame,0,0);return photo;
}
function registerFrontShoulders(layer,t){
 if(t.angle!=='front')return layer;
 const {w,h,photo,skin,length,shoulder}=t;
 const ctx=layer.getContext('2d',{willReadFrequently:true}),pixels=ctx.getImageData(0,0,w,h).data;
 const span=Math.abs(t.sides[1].shoulder.x-t.sides[0].shoulder.x)*.5;
 const ears=Math.abs(t.points[7].x-t.points[8].x),inner=clamp(ears*.54,length*.10,span*.63);
 const y0=Math.max(1,Math.floor(shoulder.y-length*.33)),y1=Math.min(h-1,Math.ceil(shoulder.y+length*.25));
 const x0=Math.max(0,Math.floor(shoulder.x-span*1.48)),x1=Math.min(w-1,Math.ceil(shoulder.x+span*1.48));
 const offsets=new Float32Array(w),top=Math.max(0,Math.floor(shoulder.y-length*.35));
 const end=Math.min(h,Math.ceil(shoulder.y+length*.46));
 for(let x=x0;x<=x1;x++){
  const u=Math.abs(x-shoulder.x);
  if(u<inner*.90)continue;
  let source=-1,cloth=-1;
  for(let y=y0;y<=y1;y++){
   const k=(y*w+x)*4;
   if(cloth<0&&pixels[k+3]>132)cloth=y;
   // Identify the photographed top-of-shoulder contour, excluding face
   // and neck skin, loose hair and the torso's interior.
   if(source<0&&photo[k+3]>135&&skin[k+3]<74&&photo[k-4*w+3]<139)source=y;
   if(source>=0&&cloth>=0)break;
  }
  if(source<0||cloth<0)continue;
  const feather=smooth((u-inner*.80)/(inner*.25))*smooth((span*1.48-u)/(span*.31));
  offsets[x]=clamp(cloth-source+.5,-length*.035,length*.12)*(end-top)/(end-cloth)*feather;
 }
 const out=surface(w,h),dest=out.getContext('2d');
 dest.drawImage(layer,0,end,w,h-end,0,end,w,h-end);
 for(let x=0;x<w;x++){
  let offset=0,weight=0;
  for(let j=-3;j<=3;j++){const k=4-Math.abs(j);offset+=(offsets[clamp(x+j,0,w-1)]||0)*k;weight+=k;}
  const lift=offset/weight;
  dest.drawImage(layer,x,0,1,top,x,0,1,top-lift);
  dest.drawImage(layer,x,top,1,end-top,x,top-lift,1,end-top+lift);
 }
 return out;
}
function shadeClothOnPerson(layer,t){
 const {w,h,length,photo,skin}=t,ctx=layer.getContext('2d',{willReadFrequently:true});
 const y0=Math.max(0,Math.floor(t.shoulder.y-length*.32));
 const y1=Math.min(h,Math.ceil(Math.max(t.hip.y+length*1.2,...t.sides.map(s=>s.wrist.y+length*.06))));
 if(y1<=y0)return layer;
 const color=ctx.getImageData(0,y0,w,y1-y0),dst=color.data;
 const stride=w+1,rows=y1-y0+1,sum=new Float64Array(rows*stride),count=new Float32Array(rows*stride);
 // Only a broad, colourless illumination field is taken from the uploaded
 // fabric. Its logos, print, trim and skin pixels cannot replace this item.
 for(let y=y0;y<y1;y++){
  let s=0,n=0;
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4,at=(y-y0+1)*stride+x+1;
   if(photo[i+3]>190&&skin[i+3]<72){s+=Math.log(16+photo[i]*.26+photo[i+1]*.60+photo[i+2]*.14);n++;}
   sum[at]=sum[at-stride]+s;count[at]=count[at-stride]+n;
  }
 }
 const value=(table,l,r,a,b)=>table[b*stride+r]-table[b*stride+l]-table[a*stride+r]+table[a*stride+l];
 const r=Math.max(4,Math.round(length*.071)),across=Math.max(r*3,Math.round(length*.46));
 for(let y=0;y<y1-y0;y++){
  const a=Math.max(0,y-r),b=Math.min(rows-1,y+r+1);
  const spine=mid(t.shoulder,t.hip,clamp((y+y0-t.shoulder.y)/(t.hip.y-t.shoulder.y),0,1));
  const center=t.flip?w-spine.x:spine.x,l=Math.max(0,Math.floor(center-across)),u=Math.min(w,Math.ceil(center+across));
  const weight=value(count,l,u,a,b);if(weight<(u-l)*(b-a)*.33)continue;
  const ambient=value(sum,l,u,a,b)/weight;
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4;if(!dst[i+3])continue;
   const lo=Math.max(0,x-r),hi=Math.min(w,x+r+1),n=value(count,lo,hi,a,b);
   const coverage=n/((hi-lo)*(b-a));if(coverage<.20)continue;
   const local=value(sum,lo,hi,a,b)/n;
   const gain=1+clamp((local-ambient)*.29,-.105,.075)*smooth((coverage-.20)/.56);
   for(let ch=0;ch<3;ch++)dst[i+ch]*=gain;
  }
 }
 ctx.putImageData(color,0,y0);return layer;
}
let studioIndex;
const extras=new Map();
async function auxiliary(file,box){
 if(!extras.has(file)){
  extras.set(file,loadBitmap('/room/studio-fit/'+file+'.webp').then(im=>{
   const image=surface(im.width,im.height);image.getContext('2d').drawImage(im,0,0);return {image,box};
  }).catch(error=>{extras.delete(file);throw error}));
 }
 return extras.get(file);
}
async function insideShell(top,shell,t,jacket,shirt,outerItem,topItem){
 const canvas=surface(t.w,t.h),ctx=canvas.getContext('2d');
 const data=await(studioIndex??=fetch('/room/studio-fit/index.json').then(r=>r.json()).catch(e=>{studioIndex=null;throw e}));
 const name=data.outers[jacket.templateId||outerItem.id],opening=data.shell[name]?.[t.angle]?.opening;
 if(jacket.openingImage||opening){
  // This is the photographed jacket's exact inner opening, including the
  // curved lapels. Warp the aperture using the same joints as its shell so
  // the shirt cannot peek around the shoulder or form a rectangle at the neck.
  const aperture=jacket.openingImage?{image:jacket.openingImage,box:jacket.box}:await auxiliary('opening-'+name+'-'+t.angle,opening);
  const cut=warp(aperture,t,true,false,jacket);
  ctx.drawImage(top,0,0);ctx.globalCompositeOperation='destination-in';ctx.drawImage(cut,0,0);ctx.globalCompositeOperation='source-over';
  // A lapel throws a narrow contact shadow on the shirt underneath. Follow
  // the real shell alpha, so both the open placket and a zipped collar use
  // their pictured shapes without a drawn outline around either garment.
  const {w,h,length}=t,radius=Math.max(2,Math.ceil(length*.040));
  const cloth=ctx.getImageData(0,0,w,h),d=cloth.data,s=shell.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
  for(let y=0;y<h;y++){
   for(const step of [1,-1]){
    let gap=radius;
    for(let x=step===1?0:w-1;x>=0&&x<w;x+=step){
     const i=(y*w+x)*4;if(s[i+3]>158){gap=0;continue;}
     if(++gap>=radius||!d[i+3])continue;
     const shade=1-.16*(1-gap/radius)**1.6;
     for(let c=0;c<3;c++)d[i+c]*=shade;
    }
   }
  }
  ctx.putImageData(cloth,0,0);
 }
 ctx.drawImage(shell,0,0);
 if(shirt&&(topItem.id==='g12'||shirt.templateId==='g12')&&data.hood[t.angle]){
  const hood=await auxiliary('hood-g12-'+t.angle,data.hood[t.angle].box);
  const source=surface(hood.image.width,hood.image.height),g=source.getContext('2d');
  // The body-worn hood's own silhouette and skin-free woven surface can sit
  // above an open collar, without transferring a donor neck or other jacket.
  const [x,y,w,h]=shirt.box,[left,top,width,height]=hood.box;
  g.drawImage(shirt.image,(x-left)*source.width/width,(y-top)*source.height/height,w*source.width/width,h*source.height/height);
  g.globalCompositeOperation='destination-in';g.drawImage(hood.image,0,0);
  ctx.drawImage(warp({image:source,box:hood.box},t,true,true,shirt),0,0);
 }
 return canvas;
}

// The returned canvases are transparent, carry clothing pixels only and
// share the uploaded person's exact crop. Consumers can insert a supported
// photographed trouser below an unsupported product-shirt mesh, for example.
export async function wornGarments(person,items=[],angle='front',{underlay}={}){
 if(!person?.landmarks||!person.skin||!person.canvas)return null;
 const t=skeleton(person,angle);if(!t)return null;
 const item=cat=>items.find(i=>i.cat===cat)||neutralItems.find(i=>i.cat===cat);
 const top=item('상의'),outer=item('아우터'),bottom=item('하의');
 const upperOK=familiarPose(t,true),lowerOK=familiarPose(t,false);
 const [shirt,jacket,pants]=await Promise.all([upperOK&&top&&wornMaterial(top,angle),upperOK&&outer&&wornMaterial(outer,angle),lowerOK&&bottom&&wornMaterial(bottom,angle).then(m=>trouserFabric(bottom,m,angle))]);
 const hasUpper=!!shirt&&(!outer||!!jacket),hasLower=!!pants,partial=!!jacket&&!shirt;
 if(!hasUpper&&!hasLower&&!partial)return null;
 const layer=surface(t.w,t.h),ctx=layer.getContext('2d');if(underlay)ctx.drawImage(underlay,0,0);
 if(hasLower){layer.lower=warp(pants,t,false);ctx.drawImage(layer.lower,0,0)}
 const shell=jacket&&warp(jacket,t,true);
 const fittedUpper=upper=>shadeClothOnPerson(registerFrontShoulders(upper,t),t);
 if(partial)layer.overlayOuter=async flatTop=>fittedUpper(await insideShell(flatTop,shell,t,jacket,null,outer,top));
 if(hasUpper){
  const fitted=warp(shirt,t,true,true);
  // The exposed upper back of a scoop-neck top is wider than the nape.
  // Raising just the central columns here would give it a square tab.
  const shirtLayer=angle==='front'?meetNeck(fitted,person,t):fitted;
  layer.upper=fittedUpper(jacket?await insideShell(shirtLayer,shell,t,jacket,shirt,outer,top):shirtLayer);ctx.drawImage(layer.upper,0,0);
 }
 layer.covered={upper:hasUpper,lower:hasLower};
 return layer;
}
