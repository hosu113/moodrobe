import {garmentTexture,neutralItems,matchPhotographedItem} from './garment-textures.js';
import {dressFeet} from './fitted-footwear.js';
import {sourceUnderlay} from './source-underlay.js';
import {wornGarments} from './worn-garments.js';
import {standingPose,photographedOutfit,registerOutfit} from './standing-outfit.js';
import {neckBase,joinNeck} from './standing-neck.js';
import {drawFittingHead,measuredHeadBounds} from './registration-neck.js';
import {joinGarmentSeams,neckUnderlay,registerCollar} from './garment-seams.js';
import {wearHat,clearBrows,photographedHeadwear,profileCapSpan,isKnitHat} from '../headwear.js';
import {loadBitmap} from '../photo-cutout.js';
import {drawGeneratedLimb} from './generated-views.js';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const mix=(a,b,t)=>a+(b-a)*t;
const point=(x,y)=>({x,y});
const mid=(a,b,t=.5)=>point(mix(a.x,b.x,t),mix(a.y,b.y,t));
const offset=(p,n,s)=>point(p.x+n.x*s,p.y+n.y*s);
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const unit=(a,b)=>{const len=distance(a,b)||1;return point((b.x-a.x)/len,(b.y-a.y)/len)};
const normal=v=>point(v.y,-v.x);
const smooth=t=>t*t*(3-2*t);
const clothSurface=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};

// Each photograph owns its geometry. A joint's z is used only for painter's
// order when the two arms or legs cross in the image.
export function measure(person){
 const {canvas,landmarks}=person,w=canvas.width,h=canvas.height;
 const pts=landmarks.map(p=>({x:p.x*w,y:p.y*h,z:p.z||0,visibility:p.visibility??1}));
 const origin=mid(pts[11],pts[12]),hips=mid(pts[23],pts[24]),spine=unit(origin,hips);
 let across=normal(spine);if(across.x<0)across=point(-across.x,-across.y);
 const length=distance(origin,hips),ears=distance(pts[7],pts[8]);
 const b=person.headBox;
 let face=b?{x:b.x*w,y:b.y*h,w:b.width*w,h:b.height*h}:{
  x:pts[0].x-Math.max(ears,length*.27)*.65,y:pts[0].y-length*.30,w:Math.max(ears,length*.27)*1.3,h:length*.45
 };
 if(person.fitBounds)face=person.fitBounds;
 else if(person.head)face=measuredHeadBounds(person.head.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h),face);
 const headWidth=clamp(face.w,length*.21,length*.56);
 const raw=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const skin=person.skin.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const alpha=(data,x,y)=>{
  const col=Math.round(x),row=Math.round(y);
  return col>=0&&row>=0&&col<w&&row<h?data[(row*w+col)*4+3]:0;
 };
 // Measure perpendicular to the actual limb, limiting spill into an
 // adjoining torso when one side of a sleeve has no separate silhouette.
 function breadth(p,axis,expected){
  const n=normal(axis),ray=sign=>{
   for(let d=0;d<expected*1.7;d+=Math.max(.8,expected/14))
    if(alpha(raw,p.x+n.x*sign*d,p.y+n.y*sign*d)<108)return d;
   return expected*1.7;
  };
  const a=ray(-1),b=ray(1),measured=Math.min(a,b)*.76+Math.max(a,b)*.24;
  return mix(expected,clamp(measured,expected*.65,expected*1.23),.52);
 }
 function exposed(a,b){
  let visible=0;
  for(const t of [.24,.38,.52,.66,.8]){
   const p=mid(a,b,t);
   if(alpha(skin,p.x,p.y)>110)visible++;
  }
  return visible>=3;
 }
 const sides=[0,1].map(i=>({
  shoulder:pts[11+i],elbow:pts[13+i],wrist:pts[15+i],
  fingers:[pts[17+i],pts[19+i],pts[21+i]],hip:pts[23+i],knee:pts[25+i],
  ankle:pts[27+i],heel:pts[29+i],toe:pts[31+i]
 }));
 // The on-device estimate often puts the wrist several pixels inside a
 // loose sleeve. Follow the real hand's first visible skin up to its cuff.
 for(const s of sides){
  const arm=unit(s.elbow,s.wrist),cross=normal(arm),flesh=[];
  for(let t=-.06*length;t<.30*length;t+=1)for(let u=-.12*length;u<=.12*length;u+=1){
   const test=offset(offset(s.wrist,arm,t),cross,u);
   if(alpha(skin,test.x,test.y)>175)flesh.push({t,u});
  }
  if(flesh.length<6)continue;
  const join=flesh[Math.floor(flesh.length*.17)].t;
  if(join>length*.005){
   const slice=flesh.filter(p=>Math.abs(p.t-join)<length*.028);
   const side=slice.reduce((v,p)=>v+p.u,0)/Math.max(1,slice.length);
   s.wrist=offset(offset(s.wrist,arm,Math.min(join+1,length*.24)),cross,side);
  }
 }
 for(const s of sides)s.sign=(s.shoulder.x-origin.x)*across.x+(s.shoulder.y-origin.y)*across.y<0?-1:1;
 if(sides[0].sign===sides[1].sign){sides[0].sign=1;sides[1].sign=-1}
 return {w,h,raw,skin,alpha,origin,hips,spine,across,length,headWidth,face,sides,breadth,exposed,pts};
}

// A shared raster surface gives adjacent triangles exactly the same edge.
// Separately antialiased Canvas clip() calls leave a light grid on dark coats.
const materialPixels=new WeakMap(),painted=new WeakMap();
function finishMesh(ctx){
 const entry=painted.get(ctx);
 if(entry){
  entry.layer.getContext('2d').putImageData(entry.frame,0,0);
  ctx.drawImage(entry.layer,0,0,ctx.canvas.width,ctx.canvas.height);painted.delete(ctx);
 }
}
function triangle(ctx,img,s,d){
 let entry=painted.get(ctx);
 if(!entry){
  const factor=ctx.canvas.height<620?2:1,layer=clothSurface(ctx.canvas.width*factor,ctx.canvas.height*factor);
  entry={layer,factor,frame:layer.getContext('2d').createImageData(layer.width,layer.height)};painted.set(ctx,entry);
 }
 const [a,b,c]=s,[p,q,r]=entry.factor===1?d:d.map(v=>point(v.x*entry.factor,v.y*entry.factor));
 const qx=q.x-p.x,qy=q.y-p.y,rx=r.x-p.x,ry=r.y-p.y,det=qx*ry-qy*rx;
 if(Math.abs(det)<.01)return;
 const frame=entry.frame;
 let cloth=materialPixels.get(img);
 if(!cloth){cloth=img.getContext('2d',{willReadFrequently:true}).getImageData(0,0,img.width,img.height);materialPixels.set(img,cloth)}
 const src=cloth.data,dst=frame.data,sw=img.width,sh=img.height,dw=frame.width;
 const left=Math.max(0,Math.ceil(Math.min(p.x,q.x,r.x)-.5)),right=Math.min(dw-1,Math.floor(Math.max(p.x,q.x,r.x)-.5));
 const top=Math.max(0,Math.ceil(Math.min(p.y,q.y,r.y)-.5)),bottom=Math.min(frame.height-1,Math.floor(Math.max(p.y,q.y,r.y)-.5));
 for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
  const dx=x+.5-p.x,dy=y+.5-p.y,wb=(dx*ry-dy*rx)/det,wc=(qx*dy-qy*dx)/det;
  if(wb<-.0001||wc<-.0001||wb+wc>1.0001)continue;
  const u=clamp(a.x+wb*(b.x-a.x)+wc*(c.x-a.x)-.5,0,sw-1),v=clamp(a.y+wb*(b.y-a.y)+wc*(c.y-a.y)-.5,0,sh-1);
  const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy,i=(iy*sw+ix)*4,j=i+(ix<sw-1?4:0),k=i+(iy<sh-1?sw*4:0),m=k+j-i;
  const weights=[(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy],at=(y*dw+x)*4;
  const alpha=(src[i+3]*weights[0]+src[j+3]*weights[1]+src[k+3]*weights[2]+src[m+3]*weights[3])/255;
  if(alpha<.007)continue;
  const under=dst[at+3]/255*(1-alpha),total=alpha+under;
  for(let n=0;n<3;n++){
   const rgb=src[i+n]*weights[0]+src[j+n]*weights[1]+src[k+n]*weights[2]+src[m+n]*weights[3];
   dst[at+n]=(rgb*alpha+dst[at+n]*under)/total;
  }
  dst[at+3]=255*total;
 }
}
function grid(ctx,img,rows,cols,from,to){
 let prev=[];
 for(let j=0;j<=rows;j++){
  const v=j/rows,next=[];
  for(let i=0;i<=cols;i++){
   const u=i/cols,src=from(u,v),dst=to(u,v);next.push([point(src.x*img.width,src.y*img.height),dst]);
   if(j&&i){
    const corners=[prev[i-1],prev[i],next[i],next[i-1]];
    for(const ids of [[0,1,2],[0,2,3]])triangle(ctx,img,ids.map(k=>corners[k][0]),ids.map(k=>corners[k][1]));
   }
  }
  prev=next;
 }
}
function seamWidth(pose){
 const shoulder=distance(pose.sides[0].shoulder,pose.sides[1].shoulder);
 const hip=distance(pose.sides[0].hip,pose.sides[1].hip);
 return {shoulder:Math.max(shoulder*.56,pose.headWidth*.72,pose.length*.25),
  hip:Math.max(hip*.65,pose.headWidth*.72,pose.length*.24)};
}
const outlineCache=new WeakMap();
const legsCache=new WeakMap();
function legEdges(image){
 let rows=legsCache.get(image);if(rows)return rows;
 const w=image.width,h=image.height,a=image.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 rows=Array.from({length:h},(_,y)=>{
  const spans=[[1,0],[1,0]];
  for(let x=0;x<w;x++){
   if(a[(y*w+x)*4+3]<95)continue;
   const s=spans[x<w/2?0:1];s[0]=Math.min(s[0],x/w);s[1]=Math.max(s[1],x/w);
  }
  return spans;
 });legsCache.set(image,rows);return rows;
}
function outline(image){
 let bounds=outlineCache.get(image);if(bounds)return bounds;
 const w=image.width,h=image.height,a=image.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 bounds=Array.from({length:h},(_,y)=>{
  let l=w,r=-1;for(let x=0;x<w;x++)if(a[(y*w+x)*4+3]>86){l=Math.min(l,x);r=x}
  return [l/w,r/w];
 });
 outlineCache.set(image,bounds);return bounds;
}
function ribbon(ctx,img,source,stations){
 // Share the same bisecting cross-section on both sides of each joint.
 // The cloth then turns around a bent elbow/knee without a cut across it.
 let priorNormal;
 const spans=stations.map(([p,r],i)=>{
  const prior=stations[Math.max(0,i-1)][0],next=stations[Math.min(stations.length-1,i+1)][0];
  let n=normal(unit(prior,next));
  if(priorNormal?priorNormal.x*n.x+priorNormal.y*n.y<0:n.x<0)n=point(-n.x,-n.y);
  priorNormal=n;
  return [offset(p,n,-r),offset(p,n,r)];
 });
 for(let j=0;j<spans.length-1;j++){
  const t0=stations[j][2],t1=stations[j+1][2];
  grid(ctx,img,1,3,(u,t)=>source(u,mix(t0,t1,t)),(u,t)=>mid(mid(spans[j][0],spans[j][1],u),mid(spans[j+1][0],spans[j+1][1],u),t));
 }
}
function sleeveSource(texture,sign){
 const zone=(sign<0?texture.zones?.sleeveLeft:texture.zones?.sleeveRight)||
  (sign<0?[.02,.12,.25,.85]:[.73,.12,.25,.85]);
 const rows=outline(texture.image);
 return (u,t)=>{
  const y=clamp(zone[1]+zone[3]*mix(.04,.93,t),.005,.995),bounds=rows[Math.round(y*(rows.length-1))];
  // Select fabric directly beside the outer contour. For a relaxed product
  // the inner sleeve sometimes touches the torso and has no alpha valley.
  const sw=mix(zone[2]*.62,zone[2]*.54,t);
  const x=sign<0?Math.max(zone[0],bounds[0]+.008):Math.min(zone[0]+zone[2],bounds[1]-.008)-sw;
  return point(clamp(x+u*sw,.002,.998),y);
 };
}
function sleeve(ctx,pose,s,texture,outer=false){
 const length=pose.length,short=texture.sleeve==='short';
 if(texture.sleeve==='none')return;
 const start=s.shoulder,midArm=s.elbow,wrist=s.wrist;
 const axis=unit(start,midArm),forearm=unit(midArm,wrist),thick=outer?1.11:1;
 const shoulder=Math.min(seamWidth(pose).shoulder*.35,length*.135)*thick;
 const elbow=pose.breadth(mid(start,midArm,.72),axis,length*.094)*thick;
 const cuff=pose.breadth(mid(midArm,wrist,.79),forearm,length*.071)*thick;
 const stop=short?mid(start,midArm,.72):mid(midArm,wrist,.98);
 const collar=offset(offset(pose.origin,pose.across,s.sign*seamWidth(pose).shoulder*.43),pose.spine,-length*.14);
 const cap=[[collar,shoulder*.16,0],[mid(collar,start,.55),shoulder*.68,.05],[start,shoulder,.13]];
 const path=short?[...cap,[mid(start,stop,.45),shoulder*1.04,.50],[stop,elbow*1.10,1]]:
  [...cap,[mid(start,midArm,.42),shoulder*1.02,.31],[midArm,elbow,.56],[mid(midArm,wrist,.65),mix(elbow,cuff,.50),.83],[stop,cuff,1]];
 ribbon(ctx,texture.image,sleeveSource(texture,s.sign),path);
}
function upper(ctx,pose,texture,item,outer=false,angle='front'){
 const panelTexture=angle!=='front'&&texture.panel;
 const shirt=panelTexture||texture.image,z=panelTexture?[0,0,1,1]:texture.zones?.torso||[.24,.01,.52,.98];
 const {shoulder,hip}=seamWidth(pose),l=pose.length,open=!!texture.openFront&&angle!=='back';
 const sleeveOrder=[...pose.sides].sort((a,b)=>b.shoulder.z-a.shoulder.z);
 const near=angle==='side'?sleeveOrder.at(-1):null;
 for(const s of sleeveOrder)if(s!==near)sleeve(ctx,pose,s,texture,outer);
 const coat=/코트|트렌치|coat/i.test(item?.name||item?.kind||'');
 const cropped=/크롭|cropped/i.test(item?.name||'');
 const hem=coat?1.70:cropped?.92:outer?1.14:1.09,fullness=outer?1.07:1;
 const yTop=clamp(z[1],0,.12),yBottom=clamp(z[1]+z[3],.78,.995);
 const sideWidths=new Map();
 function profile(t){
  const key=clamp(t,.16,1.03);
  if(sideWidths.has(key))return sideWidths.get(key);
  const pt=mid(pose.origin,pose.hips,key),measure=sign=>{
   let edge=0;
   for(let b=0;b<l*.57;b+=1){
    const q=offset(pt,pose.across,b*sign);
    if(pose.alpha(pose.raw,q.x,q.y)>108)edge=b;
    else if(edge>0)break;
   }
   return clamp(edge,l*.12,l*.42);
  };
  const bounds=[measure(-1),measure(1)];sideWidths.set(key,bounds);return bounds;
 }
 function dest(u,v){
  const s=u*2-1;
  const topRise=(.18-.15*Math.pow(Math.abs(s),1.5))*l;
  const t=v*hem,knees=mid(pose.sides[0].knee,pose.sides[1].knee);
  const base=t<=1?mid(pose.origin,pose.hips,t):offset(pose.hips,unit(pose.hips,knees),(t-1)*l);
  const center=offset(base,pose.spine,-topRise*(1-v)+l*.015*(1-s*s)*v*v);
  if(angle==='side'){
   const bounds=profile(t),edge=s<0?bounds[0]:bounds[1];
   return offset(center,pose.across,s*(edge+(outer?l*.017:0)));
  }
  const chest=shoulder*(.96+.08*Math.sin(Math.PI*clamp(v/.6,0,1)));
  const width=mix(chest,hip*1.14,smooth(v))*fullness;
  return offset(center,pose.across,s*width);
 }
 function panel(lo,hi){
  const bottom=angle==='front'||panelTexture?yBottom:Math.min(.956,yBottom);
  grid(ctx,shirt,8,6,(u,v)=>point(z[0]+mix(lo,hi,u)*z[2],mix(yTop,bottom,v)),(u,v)=>{
   let s=mix(lo,hi,u);
   if(open){
    const gap=(angle==='side'?.045:.11)*(1-.2*v);
    if(hi<=.5)s*=1-2*gap;else s=.5+gap+(s-.5)*(1-2*gap);
   }
   return dest(s,v);
  });
 }
 if(open){panel(0,.5);panel(.5,1)}else panel(0,1);
 if(near)sleeve(ctx,pose,near,texture,outer);
 // Transparent product collars are retained by the UV projection. The
 // source-person neck is restored from its matte in the final pass.
}
function lower(ctx,pose,texture,item,angle){
 const {image}=texture,{hip}=seamWidth(pose),l=pose.length;
 const kind=(texture.kind||item.kind||'')+' '+(item.name||'');
 const shorts=/쇼츠|반바지|short/i.test(kind),skirt=/치마|스커트|skirt/i.test(kind);
 const wide=/와이드|wide|cargo/i.test(kind)?1.12:1;
 const waist=offset(pose.hips,pose.spine,-.12*l);
 if(skirt){
  let knees=mid(pose.sides[0].knee,pose.sides[1].knee),ankles=mid(pose.sides[0].ankle,pose.sides[1].ankle);
  const end=mid(knees,ankles,.80);
  grid(ctx,image,8,6,(u,v)=>point(u,v),(u,v)=>offset(mid(waist,end,v),pose.across,(u*2-1)*hip*mix(1.04,1.5,v)));
  return;
 }
 const sorted=[...pose.sides].sort((a,b)=>b.hip.z-a.hip.z);
 const crotch=mid(pose.hips,mid(sorted[0].knee,sorted[1].knee),.29);
 const whole=outline(image),halves=legEdges(image);
 const legUV=(sign,u,y)=>{
  const row=Math.round(y*(whole.length-1));
  const [lo,hi]=texture.singleLeg?whole[row]:halves[row][sign<0?0:1];
  return point(mix(lo+.003,hi-.003,u),y);
 };
 if(angle==='side'){
  // A profile has one continuous outer waist; the two hip landmarks can
  // project to almost the same point. Keep the measured front/back depth
  // while allowing the knees and feet to separate in a walking pose.
  const waistSpan=sign=>{
   let width=0;
   for(let t=0;t<l*.46;t++){
    const q=offset(waist,pose.across,t*sign);
    if(pose.alpha(pose.raw,q.x,q.y)>115)width=t;else if(width)break;
   }
   return clamp(width,l*.09,l*.30)*.95;
  };
  const startRow=[offset(waist,pose.across,-waistSpan(-1)),offset(waist,pose.across,waistSpan(1))];
  for(const s of sorted){
   const sideRow=(center,a,b,expected)=>{
    const dir=unit(a,b),n=normal(dir),r=pose.breadth(center,dir,expected)*wide;
    return [offset(center,n,-r),offset(center,n,r)];
   };
   const thigh=mid(s.hip,s.knee,.47);
   const rows=[[startRow,.025],[sideRow(thigh,s.hip,s.knee,l*.16),shorts?.56:.38]];
   if(shorts)rows.push([sideRow(mid(s.hip,s.knee,.82),s.hip,s.knee,l*.15),.975]);
   else rows.push([sideRow(s.knee,s.hip,s.ankle,l*.128),.60],
    [sideRow(mid(s.knee,s.ankle,.62),s.knee,s.ankle,l*.116),.83],
    [sideRow(offset(s.ankle,unit(s.knee,s.ankle),l*.075),s.knee,s.ankle,l*.113),.985]);
   const sign=s.hip.x<pose.hips.x?-1:1;
   for(let j=1;j<rows.length;j++){
    const [a,y0]=rows[j-1],[b,y1]=rows[j];
    grid(ctx,image,3,4,(u,v)=>legUV(sign,u,mix(y0,y1,v)),(u,v)=>mid(mid(a[0],a[1],u),mid(b[0],b[1],u),v));
   }
  }
  return;
 }
 for(const s of sorted){
  const sign=s.hip.x<pose.hips.x?-1:1;
  const axis=unit(s.hip,s.knee),n=normal(axis),side=n.x<0?point(-n.x,-n.y):n;
  const thigh=pose.breadth(mid(s.hip,s.knee,.43),unit(s.hip,s.knee),l*.156)*wide;
  const knee=pose.breadth(s.knee,unit(s.hip,s.ankle),l*.123)*wide;
  const hemWidth=clamp(pose.breadth(mid(s.knee,s.ankle,.76),unit(s.knee,s.ankle),l*.114)*wide,l*.078,l*.18);
  const edge=offset(mid(s.hip,s.knee,.34),side,sign*thigh),waistEdge=offset(waist,pose.across,sign*hip*.98);
  const split=shorts?.54:.33,near=(u)=>sign<0?u:1-u;
  // One waistband branches into two legs at a shared crotch vertex. There
  // is no separate square hip patch or second waistband over the thighs.
  grid(ctx,image,5,4,(u,v)=>legUV(sign,u,mix(.025,split,v)),(u,v)=>{
   const inside=near(u),outer=mid(waistEdge,edge,v);
   return mid(outer,mid(waist,crotch,v),inside);
  });
  const stop=shorts?mid(s.hip,s.knee,.84):offset(s.ankle,unit(s.knee,s.ankle),l*.083);
  const row=(p,r,n)=>[offset(p,n,-r),offset(p,n,r)];
  function axisRow(center,r,start,end){
   let norm=normal(unit(start,end));if(norm.x<0)norm=point(-norm.x,-norm.y);
   return row(center,r,norm);
  }
  const stations=[[sign<0?[edge,crotch]:[crotch,edge],split]];
  if(shorts)stations.push([axisRow(stop,thigh*.93,s.hip,s.knee),.982]);
  else stations.push(
   [axisRow(mid(s.hip,s.knee,.62),mix(thigh,knee,.43),s.hip,s.knee),.48],
   [axisRow(s.knee,knee,s.hip,s.ankle),.62],
   [axisRow(mid(s.knee,s.ankle,.62),mix(knee,hemWidth,.55),s.knee,s.ankle),.83],
   [axisRow(stop,hemWidth,s.knee,s.ankle),.984]);
  for(let i=1;i<stations.length;i++){
   const [a,y0]=stations[i-1],[b,y1]=stations[i];
   grid(ctx,image,2,4,(u,v)=>legUV(sign,u,mix(y0,y1,v)),(u,v)=>mid(mid(a[0],a[1],u),mid(b[0],b[1],u),v));
  }
 }
}
function bagOnPerson(ctx,pose,bag,item,angle){
 const name=(item.kind||'')+' '+item.name,img=bag.image,l=pose.length;
 const chosen=[...pose.sides].sort((a,b)=>angle==='side'?a.shoulder.z-b.shoulder.z:b.wrist.x-a.wrist.x)[0];
 const shoulderBag=/백팩|배낭|backpack|크로스|cross.?body|숄더|shoulder/i.test(name);
 const tall=l*(shoulderBag?.92:.65),w=Math.min(l*.56,tall*img.width/img.height),h=w*img.height/img.width;
 let x,y;
 if(shoulderBag){
  x=mix(chosen.shoulder.x,pose.hips.x,.45)-w/2;
  y=chosen.shoulder.y+l*.11;
 }else{
  const knuckles=mid(chosen.fingers[0],chosen.fingers[1]);
  x=knuckles.x-w/2;y=knuckles.y-h*.11;
 }
 x=clamp(x,0,Math.max(0,pose.w-w));y=clamp(y,0,Math.max(0,pose.h-h));
 ctx.drawImage(img,x,y,w,h);
}
// Measure the skull above eye level. A mask, nose or ponytail below the
// temples must not increase the size of the crown or shift its centre.
function skullOutline(head,face){
 const {width:w,height:h}=head;
 const x0=Math.max(0,Math.floor(face.x-face.w*.18)),y0=Math.max(0,Math.floor(face.y-face.h*.18));
 const x1=Math.min(w,Math.ceil(face.x+face.w*1.18)),y1=Math.min(h,Math.ceil(face.y+face.h*.66));
 const bw=x1-x0,bh=y1-y0;
 if(bw<2||bh<2)return {left:face.x,right:face.x+face.w,top:face.y};
 const px=head.getContext('2d',{willReadFrequently:true}).getImageData(x0,y0,bw,bh).data;
 const rows=[];
 for(let y=0;y<bh;y++){
  let l=0,r=bw-1;
  while(l<=r&&px[4*(y*bw+l)+3]<140)l++;
  while(r>=l&&px[4*(y*bw+r)+3]<140)r--;
  if(r-l>=face.w*.12)rows.push({y:y+y0,l:l+x0,r:r+x0});
 }
 const top=rows[0]?.y??face.y;
 const temples=rows.filter(row=>row.y>=top+face.h*.24&&row.y<=top+face.h*.42);
 if(!temples.length)return {left:face.x,right:face.x+face.w,top};
 const mid=Math.floor(temples.length/2);
 const scalp=rows.filter(row=>row.y<=top+face.h*.045);
 const apex=scalp.reduce((sum,r)=>sum+(r.l+r.r)/2,0)/scalp.length;
 return {left:temples.map(r=>r.l).sort((a,b)=>a-b)[mid],right:temples.map(r=>r.r).sort((a,b)=>a-b)[mid]+1,top,apex,rows};
}
// In the rear view the dome and the folded cuff have different widths.
// Follow each temple separately so the knitted ribs turn smoothly into the cuff.
function drawRearKnit(ctx,cloth,alpha,skull,center,box){
 const {width:w,height:h}=cloth,headWidth=skull.right-skull.left;
 const crown=Math.max(0,Math.floor(box[1])),hem=Math.min(h,Math.ceil(box[1]+box[3]));
 const fitEnd=Math.min(hem-1,Math.floor(box[1]+box[3]*.90));
 const ease=Math.max(1,headWidth*.014);
 const left=new Float32Array(h).fill(1),right=new Float32Array(h).fill(1);
 for(const row of skull.rows||[]){
  const y=row.y;
  if(y<crown)continue;
  if(y>fitEnd)break;
  let lo=0,hi=w-1;
  while(lo<=hi&&alpha[4*(y*w+lo)+3]<80)lo++;
  while(hi>=lo&&alpha[4*(y*w+hi)+3]<80)hi--;
  const fold=clamp(((y-box[1])/box[3]-.57)/.12,0,1);
  const margin=ease*(1+fold);
  if(center-lo>headWidth*.14)left[y]=clamp((center-row.l+margin)/(center-lo),1,1.32);
  if(hi-center>headWidth*.14)right[y]=clamp((row.r-center+margin)/(hi-center),1,1.32);
 }
 for(const scale of [left,right]){
  scale.fill(scale[fitEnd]||1,Math.max(0,fitEnd+1));
  const raw=scale.slice(),radius=Math.max(2,Math.round(headWidth*.025));
  for(let y=crown;y<hem;y++){
   let total=0;
   for(let dy=-radius;dy<=radius;dy++)total+=raw[clamp(y+dy,crown,hem-1)];
   scale[y]=Math.max(raw[y],total/(radius*2+1));
  }
 }
 for(let y=crown;y<hem;y++){
  const lw=center*left[y],rw=(w-center)*right[y];
  ctx.drawImage(cloth,0,y,center,1,center-lw,y,lw,1);
  ctx.drawImage(cloth,center,y,w-center,1,center,y,rw,1);
 }
}
// Measure the material on the wearer's own pixel grid. Only the fabric
// changes shape. Ears and hair that remain visible keep their original pixels.
function fitKnitToScalp(ctx,image,part,box,headTransform,pose,skull,eye,angle,mirror){
 const width=skull.right-skull.left,center=clamp(Math.round((skull.left+skull.right)/2),1,pose.w-1);
 const w=pose.w,h=Math.min(pose.h,Math.ceil(Math.max(eye.y+pose.face.h*.30,box[1]+box[3]+2)));
 const cloth=clothSurface(w,h),g=cloth.getContext('2d');
 g.setTransform(headTransform.inverse().multiply(ctx.getTransform()));
 wearHat(g,image,part,box,angle);
 const alpha=g.getImageData(0,0,w,h).data;
 if(angle==='back'){
  ctx.save();ctx.setTransform(headTransform);
  drawRearKnit(ctx,cloth,alpha,skull,center,box);
  ctx.restore();return;
 }
 let rearScale=1;
 const fringe=new Float32Array(h).fill(1);
 for(const row of skull.rows||[]){
  if(row.y>=Math.min(h,eye.y-pose.face.h*.085))break;
  let l=0,r=w-1;
  while(l<w&&alpha[(row.y*w+l)*4+3]<80)l++;
  while(r>=l&&alpha[(row.y*w+r)*4+3]<80)r--;
  const ls=center-l>width*.20?(center-row.l+width*.015)/(center-l):1;
  const rs=r-center>width*.20?(row.r-center+width*.015)/(r-center):1;
  rearScale=Math.max(rearScale,mirror?ls:rs);
  fringe[row.y]=clamp(mirror?rs:ls,1,1.12);
 }
 ctx.save();ctx.setTransform(headTransform);
 // A high tuft needs room in the dome, not a wider cuff at the eyebrows.
 // Taper each local adjustment into the surrounding rows.
 const radius=Math.max(2,Math.round(width*.055));
 rearScale=Math.min(rearScale,1.32);
 for(let y=0;y<h;y++){
  let ease=1;
  for(let dy=-radius;dy<=radius;dy++){
   const nearby=fringe[clamp(y+dy,0,h-1)];
   ease=Math.max(ease,1+(nearby-1)*(1-Math.abs(dy)/radius));
  }
  const lw=center*(mirror?rearScale:ease),rw=(w-center)*(mirror?ease:rearScale);
  ctx.drawImage(cloth,0,y,center,1,center-lw,y,lw,1);
  ctx.drawImage(cloth,center,y,w-center,1,center,y,rw,1);
 }
 ctx.restore();
}
let hatDetails;
// Trace the photographed rear panel on the wearer's pixel grid. The panel
// curves inward below its widest point, beyond the end of the crown guide.
function tuckProfileCapHair(ctx,image,box,headTransform,pose,person,headOnly,skull,mirror){
 const w=pose.w,h=Math.min(pose.h,Math.ceil(skull.top+pose.face.h));
 const layer=clothSurface(w,h),g=layer.getContext('2d');
 g.setTransform(headTransform.inverse().multiply(ctx.getTransform()));
 g.drawImage(image,...box);
 const alpha=g.getImageData(0,0,w,h).data,dir=mirror?-1:1;
 const width=skull.right-skull.left,center=(skull.left+skull.right)/2;
 const start=mirror?0:w-1,edge=[];
 for(let y=Math.max(0,Math.floor(skull.top));y<h;y++){
  let x=start;
  while((x-center)*dir>width*.27&&alpha[4*(y*w+x)+3]<110)x-=dir;
  if((x-center)*dir<=width*.27){if(edge.length)break;continue;}
  edge.push([x-dir*.6,y+.5]);
 }
 if(edge.length<3)return;
 const [lastX,lastY]=edge.at(-1);
 const napeY=Math.min(h-1,Math.round(lastY+Math.max(4,pose.face.h*.18)));
 const nape=person.head.getContext('2d').getImageData(0,napeY,w,1).data;
 let napeX=start;
 while((napeX-center)*dir>0&&nape[napeX*4+3]<100)napeX-=dir;
 const endX=(napeX-center)*dir>width*.20?napeX+dir:lastX;
 ctx.save();ctx.setTransform(headTransform);ctx.beginPath();
 ctx.moveTo(start+dir,edge[0][1]);for(const [x,y] of edge)ctx.lineTo(x,y);
 ctx.quadraticCurveTo(lastX,(lastY+napeY)/2,endX,napeY);
 ctx.lineTo(start+dir,napeY);ctx.closePath();ctx.clip();
 if(headOnly)ctx.clearRect(0,0,w,h);
 else{ctx.globalCompositeOperation='destination-out';ctx.drawImage(person.head,0,0);}
 ctx.restore();
}
async function headwear(ctx,pose,person,item,texture,angle,erasePrevious=false,headOnly=false,legacyKnit=false){
 const {image}=texture;
 const usesGuide=texture.hatTemplate||texture.source==='worn-headwear';
 const assets=usesGuide&&await (hatDetails??=fetch('/room/portraits/index.json').then(r=>r.json()).catch(e=>{hatDetails=null;throw e}));
 const current=photographedHeadwear(texture,assets?.headwear,item.id,angle);
 if(!current)return;
 const part=erasePrevious&&current.previousFit?current.previousFit:current;
 const skull=skullOutline(person.head||person.skin,pose.face);
 const {left,right,top,apex}=skull;
 const width=right-left,depth=pose.face.h,center=(left+right)/2;
 const eyes=[pose.pts[2],pose.pts[5]].sort((a,b)=>a.x-b.x);
 const eye=mid(...eyes),ear=mid(pose.pts[7],pose.pts[8]);
 const profile=angle==='side',front=angle==='front';
 const mirror=profile&&(Math.abs(pose.pts[0].x-ear.x)>width*.13?pose.pts[0].x>ear.x:person.facing==='right');
 const directed=profile&&Number.isFinite(texture.capCenter);
 const cap=item.kind==='cap'||item.id==='g25'||texture.hatTemplate==='g25'||Number.isFinite(texture.capCenter);
 const knit=isKnitHat(item);
 const previousRearKnit=angle==='back'&&legacyKnit==='pre92';
 const fittedKnit=(profile&&(!legacyKnit||legacyKnit==='pre99')||previousRearKnit)&&knit&&!erasePrevious&&!person.fitStudioHat;
 const profileKnit=profile&&fittedKnit;
 const liftFrontBand=profileKnit&&legacyKnit!=='pre99';
 // Use the measured bill offset for an uploaded profile and the fitted
 // guide for each catalog view. Both are anchored at the photographed temples.
 const [leftOffset,widthScale,,rearDepth]=usesGuide||directed?part.placement:
  (cap||knit?[-.5075,1.015,0,.58]:[-.5425,1.085,0,.65]);
 const [x,wide]=profile&&cap&&!erasePrevious?
  profileCapSpan(left,right,mirror?2*center-pose.pts[0].x:pose.pts[0].x,leftOffset,widthScale,mirror?2*center-eye.x:eye.x,part.crown):
  profileKnit?[left-width*.012,width*1.033]:[center+leftOffset*width,width*widthScale];
 let crownEase=.085;
 if(cap)crownEase={front:.008,side:-.007,back:.052}[angle];
 else if(knit)crownEase=.027;
 if(erasePrevious&&cap)crownEase=angle==='front'?.022:.034;
 const y=top-depth*crownEase;
 const reflect=p=>({x:mirror?2*center-p.x:p.x,y:p.y});
 // A masked profile can place both pose landmarks below the visible eyelid.
 // Bound the front rim by the photographed crown as well as those landmarks.
 const browLimit=top+depth*.47;
 const localEyes=eyes.map(p=>reflect(liftFrontBand?{x:p.x,y:Math.min(p.y,browLimit)}:p));
 let height;
 if(angle==='back')height=depth*(usesGuide?rearDepth+crownEase:rearDepth);
 else{
  const sample=clamp((reflect(eye).x-x)/wide,0,1);
  const rim=part.hem[Math.round(sample*(part.hem.length-1))];
  const clearance=profile&&cap&&!erasePrevious?.10:fittedKnit?.055:.083;
  height=clamp((eye.y-depth*clearance-y)/Math.max(.45,rim),depth*.34,depth*.76);
 }
 const ease=angle==='back'&&knit&&!erasePrevious&&!legacyKnit?wide*.025:0;
 let box=[x-ease,y,wide+2*ease,height];
 const headTransform=ctx.getTransform();
 ctx.save();
 if(mirror){ctx.translate(2*center,0);ctx.scale(-1,1);}
 let pitch=0;
 if(profile&&cap&&!erasePrevious)pitch=-.058;
 if(profileKnit)pitch=liftFrontBand?.045:-.045;
 if(pitch||front&&eyes[1].x-eyes[0].x>width*.18){
  const pivot=pitch?reflect(ear):eye;
  const roll=pitch||clamp(Math.atan2(eyes[1].y-eyes[0].y,eyes[1].x-eyes[0].x),-.32,.32);
  ctx.translate(pivot.x,pivot.y);ctx.rotate(roll);ctx.translate(-pivot.x,-pivot.y);
  for(const p of localEyes){
   const dx=p.x-pivot.x,dy=p.y-pivot.y;
   p.x=pivot.x+Math.cos(roll)*dx+Math.sin(roll)*dy;p.y=pivot.y-Math.sin(roll)*dx+Math.cos(roll)*dy;
  }
 }
 if(front||profile){
  const safe=clearBrows(box,part.hem,localEyes,depth);
  // Keep the top seated. Shorten the knit at the band if it nears an eye.
  if(fittedKnit)box[3]-=box[1]-safe[1];
  else box=safe;
 }
 if(profileKnit){
  // Seat the ribbed band at the temples and align the peak separately.
  // The photographed knit leans back; the wearer's own crown sets its angle.
  const [bx,by,bw,bh]=box;
  const peak=part.crown.reduce((a,b)=>a[1]<b[1]?a:b);
  const target=mirror?2*center-(apex??center):apex??center;
  const shift=clamp(target-(bx+peak[0]*bw),-width*.14,width*.14);
  const shear=shift/(bh*(Math.min(peak[1],.75)-1));
  ctx.transform(1,0,shear,1,-shear*(by+bh),0);
 }
 if(erasePrevious){
  const [x,y,w,h]=box;
  ctx.globalCompositeOperation='destination-out';ctx.fillStyle=ctx.strokeStyle='#000';
  ctx.lineJoin='round';ctx.lineWidth=Math.max(4,w*.025);ctx.beginPath();
  part.crown.forEach(([u,v],i)=>ctx[i?'lineTo':'moveTo'](x+u*w,y+v*h));
  for(let i=part.hem.length-1;i>=0;i--)ctx.lineTo(x+i*w/(part.hem.length-1),y+part.hem[i]*h);
  ctx.closePath();ctx.fill();ctx.stroke();
 }else{
  if(fittedKnit){
   fitKnitToScalp(ctx,image,part,box,headTransform,pose,skull,eye,angle,mirror);
   ctx.restore();return;
  }
  if(!legacyKnit&&(!profile&&cap||angle==='back'&&knit)&&person.head){
   // Keep the photographed nape and the hair seen through the rear strap.
   // Only tuck hair above and outside the cap's actual crown contour.
   const [bx,by,bw,bh]=box,lx=bx-depth*.24,rx=bx+bw+depth*.24;
   const ly=by+part.hem[1]*bh,ry=by+part.hem.at(-2)*bh;
   ctx.save();ctx.beginPath();ctx.moveTo(lx,by-depth*.4);ctx.lineTo(rx,by-depth*.4);
   ctx.lineTo(rx,ry+depth*.06);ctx.quadraticCurveTo(bx+bw,ry+depth*.03,bx+bw,ry);
   for(let i=part.crown.length-1;i>=0;i--){const [u,v]=part.crown[i];ctx.lineTo(bx+u*bw,by+v*bh+.7);}
   ctx.lineTo(bx,ly);ctx.quadraticCurveTo(bx,ly+depth*.03,lx,ly+depth*.06);
   ctx.closePath();ctx.clip();ctx.setTransform(headTransform);
   if(headOnly)ctx.clearRect(0,0,pose.w,pose.h);
   else {ctx.globalCompositeOperation='destination-out';ctx.drawImage(person.head,0,0);}
   ctx.restore();
  }
  if(profile&&cap&&person.head){
   // Hair above the fitted crown goes inside the cap. Restrict the cut to
   // the photographed head so a raised collar behind it remains intact.
   const [bx,by,bw,bh]=box;
   const trimRight=Math.max(right+width*.12,bx+bw);
   const rearHem=by+part.crown.at(-1)[1]*bh;
   ctx.save();ctx.beginPath();ctx.moveTo(bx,by-depth*.44);ctx.lineTo(trimRight,by-depth*.44);
   ctx.lineTo(trimRight,rearHem);ctx.lineTo(bx+bw,rearHem);
   for(let i=part.crown.length-1;i>=0;i--){
    const [u,v]=part.crown[i];ctx.lineTo(bx+u*bw,by+v*bh+.5);
   }
   ctx.closePath();ctx.clip();ctx.globalCompositeOperation='destination-out';
   ctx.setTransform(headTransform);
   if(headOnly)ctx.clearRect(0,0,pose.w,pose.h);
   else ctx.drawImage(person.head,0,0);
   ctx.restore();
   if(!legacyKnit)tuckProfileCapHair(ctx,image,box,headTransform,pose,person,headOnly,skull,mirror);
  }
  wearHat(ctx,image,part,box,angle,cap);
 }
 ctx.restore();
}
export async function eraseSavedCap(ctx,pad,person,pose,angle,hat){
 const item=await matchPhotographedItem(hat,angle),texture=await garmentTexture(item,angle);
 ctx.save();ctx.translate(pad,0);
 await headwear(ctx,pose,person,item,texture,angle,true);
 ctx.restore();
}
const handLayers=new WeakMap();
function hands(ctx,person,pose){
 if(handLayers.has(person)){ctx.drawImage(handLayers.get(person),0,0);return;}
 const {w,h,length:l,raw}=pose,layer=clothSurface(w,h),handCtx=layer.getContext('2d');
 const skin=person.skin.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const frame=handCtx.createImageData(w,h),dest=frame.data;
 for(const [index,s] of pose.sides.entries()){
  if(pose.pts[15+index].visibility<.24)continue;
  const wrist=pose.pts[15+index],along=unit(s.elbow,wrist),across=normal(along);
  const base=offset(s.wrist,along,-l*.024),tip=offset(wrist,along,l*.53),width=l*.17;
  const x0=Math.max(0,Math.floor(Math.min(base.x,tip.x)-width)),y0=Math.max(0,Math.floor(Math.min(base.y,tip.y)-width));
  const x1=Math.min(w,Math.ceil(Math.max(base.x,tip.x)+width)),y1=Math.min(h,Math.ceil(Math.max(base.y,tip.y)+width));
  const bw=x1-x0,bh=y1-y0,reach=distance(base,tip);if(bw<=0||bh<=0)continue;
  const allowed=new Uint8Array(bw*bh),queue=new Int32Array(bw*bh);
  let tail=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
   const dx=x-base.x,dy=y-base.y,depth=dx*along.x+dy*along.y;
   if(depth<0||depth>reach||Math.abs(dx*across.x+dy*across.y)>width)continue;
   const k=4*(y*w+x),i=(y-y0)*bw+x-x0,r=raw[k],g=raw[k+1],b=raw[k+2];
   const flesh=r>44&&r>g*1.065&&r-b>12&&g>b*.95;
   if(raw[k+3]<6||skin[k+3]<18&&!flesh)continue;
   allowed[i]=1;
   if(skin[k+3]>85&&s.fingers.some(f=>Math.hypot(x-f.x,y-f.y)<l*.055)){
    allowed[i]=2;queue[tail++]=i;
   }
  }
  // Only the skin connected to the photographed palm can cover the cuff
  // or the pants. A thigh next to a hand is a separate component.
  for(let read=0;read<tail;read++){
   const i=queue[read],x=i%bw,y=Math.floor(i/bw),k=4*((y+y0)*w+x+x0);
   dest.set(raw.subarray(k,k+4),k);
   for(let ny=Math.max(0,y-1);ny<=Math.min(bh-1,y+1);ny++)for(let nx=Math.max(0,x-1);nx<=Math.min(bw-1,x+1);nx++){
    const j=ny*bw+nx;if(allowed[j]===1){allowed[j]=2;queue[tail++]=j;}
   }
  }
 }
 handCtx.putImageData(frame,0,0);handLayers.set(person,layer);ctx.drawImage(layer,0,0);
}
function photographedLimb(ctx,person,pose,start,joint,end,radius,photo=person.canvas){
 const cross=normal(unit(start,end));
 const section=(center,width)=>[offset(center,cross,-width),offset(center,cross,width)];
 const a=section(start,radius),b=section(joint,radius),c=section(end,radius*.78);
 const points=[a[0],b[0],c[0],c[1],b[1],a[1]];
 ctx.save();ctx.beginPath();points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p.x,p.y));
 ctx.closePath();ctx.clip();ctx.drawImage(photo,0,0);ctx.restore();
}
function preserveFace(ctx,person,pose,angle,hat,pad=0,head=person.head,neck){
 if(angle==='back'||!person.head||!person.headBox)return;
 const b=person.headBox,w=pose.w,h=pose.h;
 const eyes=[pose.pts[2],pose.pts[5]],mouth=mid(pose.pts[9],pose.pts[10]),nose=pose.pts[0],depth=pose.face.h;
 const features=[...eyes,nose,mouth],fx=features.map(p=>p.x),fy=features.map(p=>p.y);
 const x=Math.max(0,Math.floor(Math.min((b.x+b.width*.17)*w,Math.min(...fx)-depth*.09)));
 const y=Math.max(0,Math.floor(Math.min((b.y+b.height*.42)*h,Math.min(...fy)-depth*.05)));
 const width=Math.min(w-x,Math.ceil(Math.max((b.x+b.width*.84)*w,Math.max(...fx)+depth*.09))-x);
 const height=Math.min((neck?.joinY??h)-y,Math.ceil(Math.max((b.y+b.height*.92)*h,Math.max(...fy)+depth*.05))-y);
 if(width<=0||height<=0)return;
 ctx.save();ctx.resetTransform();
 const src=head.getContext('2d').getImageData(x,y,width,height).data,pix=ctx.getImageData(x+pad,y,width,height);
 const ear=mid(pose.pts[7],pose.pts[8]),nearFace=angle==='side'?mid(nose,ear,.43):nose;
 const oval=(px,py,a,rx,ry)=>((px-a.x)/rx)**2+((py-a.y)/ry)**2<1;
 for(let i=0;i<src.length;i+=4){
  if(src[i+3]<244)continue;
  if(hat){
   const px=x+(i/4)%width,py=y+Math.floor(i/(width*4));
   if(py<Math.min(...eyes.map(p=>p.y))-depth*.05)continue;
   const feature=eyes.some(e=>oval(px,py,e,depth*.087,depth*.049))
    ||oval(px,py,nose,depth*.083,depth*.085)||oval(px,py,mouth,depth*.103,depth*.055);
   const belowEyes=py>=Math.max(...eyes.map(p=>p.y))+depth*.045;
   const r=src[i],g=src[i+1],b=src[i+2];
   const flesh=r>38&&r>g*1.03&&r>b*1.065;
   if(!feature&&!belowEyes&&(!flesh||Math.abs(px-nearFace.x)>depth*(angle==='side'?.26:.41)))continue;
  }
  // Copy the photographed face once at its original coordinates. Repeated
  // alpha blending and colour conversion can otherwise slightly blur it.
  pix.data[i]=src[i];pix.data[i+1]=src[i+1];pix.data[i+2]=src[i+2];pix.data[i+3]=255;
 }
 ctx.putImageData(pix,x+pad,y);
 ctx.restore();
}

export async function photographedHead(person,pose,angle,hat,legacyKnit=false){
 if(!hat)return person.head;
 hat=await matchPhotographedItem(hat,angle);
 const head=clothSurface(pose.w,pose.h),ctx=head.getContext('2d');
 ctx.drawImage(person.head,0,0);
 const texture=await garmentTexture(hat,angle);
 if(texture.source==='worn-headwear'&&person.fitStudioHat&&await person.fitStudioHat(ctx,hat.id))return head;
 await headwear(ctx,pose,person,hat,texture,angle,false,true,legacyKnit);
 return head;
}

const detailFigures=new WeakMap();
// A small registration photo sets the camera geometry, not the resolution
// of the photographed clothes. Fit those assets directly to a desktop-sized
// canvas. Keep the stored original and all archive alignment coordinates.
function detailedFront(person,pose){
 const scale=Math.min(3,Math.floor(1536/pose.h),Math.floor(1536/pose.w));
 if(scale<2||!person.fitBounds)return person;
 if(detailFigures.has(person))return detailFigures.get(person);
 const layers={};
 for(const key of ['canvas','skin','head']){
  const layer=clothSurface(pose.w*scale,pose.h*scale),g=layer.getContext('2d',{willReadFrequently:true});
  // Linear interpolation preserves the photographed feature centres on
  // an odd scale, without sharpening the eyes or redrawing the mask.
  g.imageSmoothingQuality='low';g.drawImage(person[key],0,0,layer.width,layer.height);layers[key]=layer;
 }
 const fitBounds=Object.fromEntries(Object.entries(person.fitBounds).map(([k,v])=>[k,v*scale]));
 const result={...person,...layers,fitBounds,fitPadding:Math.ceil(pose.length*.45)*scale};
 detailFigures.set(person,result);return result;
}
export async function dressPerson(person,items=[],angle='front',limbSource=''){
 items=await Promise.all(items.map(item=>matchPhotographedItem(item,angle)));
 let pose=measure(person);
 const canvas=clothSurface(pose.w,pose.h),ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 const entry=cat=>items.find(i=>i.cat===cat)||neutralItems.find(i=>i.cat===cat);
 const top=entry('상의'),bottom=entry('하의'),shoes=entry('신발'),outer=items.find(i=>i.cat==='아우터'),hat=items.find(i=>i.cat==='모자');
 const accessory=items.find(i=>i.cat==='가방');
 const upright=standingPose(pose,angle);
 if(upright){
  const body=await photographedOutfit([top,bottom,shoes,outer].filter(Boolean),angle);
  if(body){
   if(angle==='front'){
    const detailed=detailedFront(person,pose);
    if(detailed!==person){person=detailed;pose=measure(person);}
   }
   const head=await photographedHead(person,pose,angle,hat);
   const dressed=registerOutfit(person,pose,angle,body,head,outer||top,top);
   if(accessory)bagOnPerson(dressed.ctx,pose,await garmentTexture(accessory,angle),accessory,angle);
   preserveFace(dressed.ctx,person,pose,angle,!!hat,(dressed.canvas.width-pose.w)/2,head,dressed.neck);
   return dressed.canvas;
  }
 }
 const [[shirt,pants,jacket,cap,bag],worn]=await Promise.all([
  Promise.all([top,bottom,outer,hat,accessory].map(i=>i&&garmentTexture(i,angle))),
  wornGarments(person,items,angle).catch(()=>null)
 ]);
 const covered={upper:!!(worn?.covered.upper||worn?.overlayOuter),lower:!!worn?.covered.lower};
 const openShoulder=!jacket&&shirt.sleeve==='none';
 const hem=(pants.kind||bottom.kind||'')+' '+bottom.name;
 const bareLegs=/쇼츠|반바지|short|치마|스커트|skirt/i.test(hem);
 const bareArms=shirt.sleeve!=='long'&&!jacket;
 const limbImage=limbSource&&(bareLegs||bareArms)?await loadBitmap(limbSource):null;
 if(!covered.upper||!covered.lower)
  ctx.drawImage(sourceUnderlay(person,{top:shirt,bottom:pants,outer:jacket},covered),0,0);
 const skinEnd=bareLegs?pose.h:clamp(Math.ceil(pose.hips.y+pose.length*.05),1,pose.h);
 const neck=upright&&neckBase(person,pose,angle);
 ctx.save();
 if(neck?.joinY!=null){
  // A separate skin pass supplies arms and legs on this fitting path.
  // The cleaned neck owns the area previously covered by the crewneck.
  ctx.beginPath();ctx.rect(0,0,pose.w,skinEnd);
  ctx.rect(neck.x,neck.joinY,neck.canvas.width,neck.y+neck.canvas.height-neck.joinY);ctx.clip('evenodd');
 }
 ctx.drawImage(person.skin,0,0,pose.w,skinEnd,0,0,pose.w,skinEnd);
 ctx.restore();
 if(neck){
  ctx.drawImage(neck.canvas,neck.x,neck.y);
  if(person.head)drawFittingHead(ctx,person.head,neck);
 }else neckUnderlay(ctx,person,pose,openShoulder,angle);
 for(const s of [...pose.sides].sort((a,b)=>b.ankle.z-a.ankle.z)){
  if(bareLegs&&!pose.exposed(s.knee,s.ankle)){
   if(limbImage)drawGeneratedLimb(ctx,limbImage,'leg',s.sign<0,s.knee,s.ankle);
   else photographedLimb(ctx,person,pose,mid(s.hip,s.knee,.62),s.knee,s.ankle,pose.length*.185);
  }
 }
 await dressFeet(ctx,person,pose,shoes,angle,bareLegs);
 if(worn?.covered.lower){finishMesh(ctx);ctx.drawImage(worn.lower,0,0);}
 else lower(ctx,pose,pants,bottom,angle);
 if(bareArms){
  for(const s of pose.sides)if(s.elbow.visibility>.23){
   const exposed=pose.exposed(s.elbow,s.wrist);
   if(limbImage&&!exposed)drawGeneratedLimb(ctx,limbImage,'arm',s.sign<0,s.elbow,s.wrist);
   else photographedLimb(ctx,person,pose,s.shoulder,s.elbow,s.wrist,pose.length*.15,exposed?person.skin:person.canvas);
  }
 }
 if(worn?.covered.upper){finishMesh(ctx);ctx.drawImage(registerCollar(worn.upper,pose,angle,openShoulder),0,0);}
 else if(worn?.overlayOuter){
  const layer=clothSurface(pose.w,pose.h),flat=layer.getContext('2d');
  upper(flat,pose,shirt,top,false,angle);finishMesh(flat);
  finishMesh(ctx);ctx.drawImage(registerCollar(await worn.overlayOuter(layer),pose,angle,openShoulder),0,0);
 }
 else{
  upper(ctx,pose,shirt,top,false,angle);
  if(jacket)upper(ctx,pose,jacket,outer,true,angle);
 }
 finishMesh(ctx);
 if(bag)bagOnPerson(ctx,pose,bag,accessory,angle);
 hands(ctx,person,pose);
 if(person.head&&!neck)ctx.drawImage(person.head,0,0);
 joinGarmentSeams(ctx,person,pose,angle,!neck);
 if(neck)joinNeck(ctx,0,pose,neck);
 preserveFace(ctx,person,pose,angle,!!cap,0,person.head,neck);
 if(cap)await headwear(ctx,pose,person,hat,cap,angle);
 return canvas;
}
