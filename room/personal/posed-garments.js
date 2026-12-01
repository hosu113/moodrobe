import {garmentTexture,neutralItems} from './garment-textures.js';
import {sourceUnderlay} from './source-underlay.js';
import {wornGarments} from './worn-garments.js';
import {joinGarmentSeams,neckUnderlay,registerCollar} from './garment-seams.js';
import {wearHat} from '../headwear.js';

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
function measure(person){
 const {canvas,landmarks}=person,w=canvas.width,h=canvas.height;
 const pts=landmarks.map(p=>({x:p.x*w,y:p.y*h,z:p.z||0,visibility:p.visibility??1}));
 const origin=mid(pts[11],pts[12]),hips=mid(pts[23],pts[24]),spine=unit(origin,hips);
 let across=normal(spine);if(across.x<0)across=point(-across.x,-across.y);
 const length=distance(origin,hips),ears=distance(pts[7],pts[8]);
 const b=person.headBox;
 let face=b?{x:b.x*w,y:b.y*h,w:b.width*w,h:b.height*h}:{
  x:pts[0].x-Math.max(ears,length*.27)*.65,y:pts[0].y-length*.30,w:Math.max(ears,length*.27)*1.3,h:length*.45
 };
 if(person.head){
  const head=person.head.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
  let left=w,right=0,top=h,bottom=0;
  for(let y=Math.max(0,Math.floor(face.y-face.h*.16));y<Math.min(h,face.y+face.h*1.1);y++)
   for(let x=Math.max(0,Math.floor(face.x-face.w*.12));x<Math.min(w,face.x+face.w*1.12);x++){
    if(head[(y*w+x)*4+3]<150)continue;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   }
  if(right>left&&bottom>top)face={x:left,y:top,w:right-left+1,h:bottom-top+1};
 }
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
 return {w,h,raw,alpha,origin,hips,spine,across,length,headWidth,face,sides,breadth,exposed,pts};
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
function footwear(ctx,pose,s,texture,person,original,angle){
 const {image}=texture,l=pose.length,nose=s.toe,heel=s.heel;
 const span=distance(s.ankle,nose),size=clamp(Math.max(span,l*.19),l*.16,l*.42);
 const center=mid(mid(heel,nose),s.ankle,.20);
 if(original){
  const pad=l*.33,left=Math.min(nose.x,heel.x)-pad,right=Math.max(nose.x,heel.x)+pad,y=s.ankle.y;
  // Preserve the entire photographed toe and heel. Exclude the old
  // trouser cuff at the top of the foot without a horizontal cut line.
  ctx.save();ctx.beginPath();ctx.moveTo(s.ankle.x-l*.074,y);ctx.lineTo(s.ankle.x+l*.074,y);
  ctx.quadraticCurveTo(s.ankle.x+l*.085,y+l*.09,right,y+l*.21);
  ctx.lineTo(right,pose.h);ctx.lineTo(left,pose.h);ctx.lineTo(left,y+l*.21);
  ctx.quadraticCurveTo(s.ankle.x-l*.085,y+l*.09,s.ankle.x-l*.074,y);
  ctx.closePath();ctx.clip();ctx.drawImage(person.canvas,0,0);ctx.restore();return;
 }
 const bounds={x:Infinity,y:Infinity,r:0,b:0};
 const wide=angle==='side'?Math.max(Math.abs(nose.x-heel.x)*.66,l*.18):l*.168;
 const top=Math.min(s.ankle.y,heel.y,nose.y)+l*(texture.kind==='boots'?-.065:.042);
 const bottom=Math.max(nose.y,heel.y,s.ankle.y)+l*.17;
 const xLeft=angle==='side'?Math.min(nose.x,heel.x)-l*.22:center.x-wide;
 const xRight=angle==='side'?Math.max(nose.x,heel.x)+l*.22:center.x+wide;
 for(let y=Math.max(0,Math.floor(top));y<Math.min(pose.h,bottom);y++)
  for(let x=Math.max(0,Math.floor(xLeft));x<Math.min(pose.w,xRight);x++){
   if(pose.alpha(pose.raw,x,y)<118)continue;
   bounds.x=Math.min(bounds.x,x);bounds.r=Math.max(bounds.r,x);bounds.y=Math.min(bounds.y,y);bounds.b=Math.max(bounds.b,y);
  }
 if(bounds.b<=bounds.y||bounds.r<=bounds.x){bounds.x=center.x-size*.53;bounds.r=center.x+size*.53;bounds.y=top;bounds.b=bottom;}
 // Low shoes show part of the wearer's own ankle or sock. Trace it between
 // the photographed shin and instep so a higher trouser hem stays connected.
 const shin=unit(s.ankle,s.knee),across=normal(shin);
 const ankleWidth=pose.breadth(s.ankle,shin,l*.062);
 const shinEnd=offset(s.ankle,shin,l*.13),instep=mid(s.ankle,mid(heel,nose),.47);
 const bridge=[offset(shinEnd,across,-ankleWidth),offset(shinEnd,across,ankleWidth),
  offset(instep,across,ankleWidth*.78),offset(instep,across,-ankleWidth*.78)];
 ctx.save();ctx.beginPath();bridge.forEach((q,i)=>ctx[i?'lineTo':'moveTo'](q.x,q.y));
 ctx.closePath();ctx.clip();ctx.drawImage(person.canvas,0,0);ctx.restore();
 if(angle==='side'){
  const extent=Math.max(bounds.r-bounds.x,distance(s.knee,s.ankle)*.50);
  if(nose.x<heel.x){bounds.r=Math.max(bounds.r,heel.x+l*.035);bounds.x=bounds.r-extent}
  else{bounds.x=Math.min(bounds.x,heel.x-l*.035);bounds.r=bounds.x+extent}
  bounds.y=Math.min(bounds.y,bounds.b-extent*image.height/image.width);
 }
 const dx=nose.x-heel.x,flip=texture.toeDirection==='right'?dx<0:dx>0;
 ctx.save();ctx.translate(flip?bounds.r:bounds.x,bounds.y);
 if(flip)ctx.scale(-1,1);
 ctx.drawImage(image,0,0,bounds.r-bounds.x+1,bounds.b-bounds.y+1);ctx.restore();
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
let hatDetails;
async function headwear(ctx,pose,person,item,texture,angle){
 const f=pose.face,eye=mid(pose.pts[2],pose.pts[5]),head=person.head||person.skin;
 const pixels=head.getContext('2d',{willReadFrequently:true}).getImageData(0,0,pose.w,pose.h).data;
 let left=pose.w,right=-1,top=pose.h,bottom=-1;
 for(let y=Math.max(0,Math.floor(f.y-f.h*.2));y<Math.min(pose.h,f.y+f.h*1.17);y++)
  for(let x=Math.max(0,Math.floor(f.x-f.w*.15));x<Math.min(pose.w,f.x+f.w*1.15);x++){
   if(pixels[(y*pose.w+x)*4+3]<125)continue;
   top=Math.min(top,y);bottom=Math.max(bottom,y);
   if(y>eye.y+f.h*.13)continue;
   left=Math.min(left,x);right=Math.max(right,x);
  }
 if(left>=right||top>=bottom){left=f.x;right=f.x+f.w;top=f.y;bottom=f.y+f.h;}
 const depth=bottom-top,width=right-left,center=(left+right)/2,mirror=angle==='side'&&person.facing==='right';
 const assets=await(hatDetails??=fetch('/room/portraits/index.json').then(r=>r.json()).catch(e=>{hatDetails=null;throw e}));
 const part=assets.headwear?.[item.id]?.[angle];
 let height=depth*.50,wide=width*1.03;
 if(part){wide=width*part.placement[1];height=depth*part.placement[3];}
 const y=top-depth*.026;
 // The crown is registered to the photo's real temples, with its centre
 // brim just above the eyes even if the original photograph includes a cap.
 if(angle==='front')height=clamp((eye.y-depth*.165-y)/(part?.hem?.[Math.floor(part.hem.length/2)]||.72),depth*.34,depth*.68);
 const x=angle==='side'&&part?center+part.placement[0]*width:center-wide/2;
 ctx.save();
 if(mirror){ctx.translate(center*2,0);ctx.scale(-1,1);}
 if(part)wearHat(ctx,texture.image,part,[x,y,wide,height],angle);
 else ctx.drawImage(texture.image,x,y,wide,height);
 ctx.restore();
}
function skinDetails(ctx,person,pose,hat){
 // Keep face, hair and hand texture from this camera's photograph. Only
 // the corresponding skin mask can occlude the replacement sleeves.
 const f=pose.face,eye=mid(pose.pts[2],pose.pts[5]);
 ctx.save();ctx.beginPath();
 const top=hat?Math.min(eye.y-.09*f.h,f.y+f.h*.65):Math.max(0,f.y-f.h*.12);
 ctx.rect(f.x-f.w*.14,top,f.w*1.28,f.y+f.h*1.15-top);
 ctx.clip();ctx.drawImage(person.skin,0,0);ctx.restore();
 for(const s of pose.sides){
  const along=unit(s.elbow,s.wrist),across=normal(along),l=pose.length;
  const q=offset(s.wrist,along,-l*.024);
  const band=[offset(q,across,-l*.17),offset(q,across,l*.17),
   offset(offset(q,along,l*.53),across,l*.17),offset(offset(q,along,l*.53),across,-l*.17)];
  ctx.save();ctx.beginPath();band.forEach((v,i)=>ctx[i?'lineTo':'moveTo'](v.x,v.y));ctx.closePath();
  ctx.clip();ctx.drawImage(person.skin,0,0);ctx.restore();
 }
}
function photographedLimb(ctx,person,pose,start,joint,end,radius){
 const cross=normal(unit(start,end));
 const section=(center,width)=>[offset(center,cross,-width),offset(center,cross,width)];
 const a=section(start,radius),b=section(joint,radius),c=section(end,radius*.78);
 const points=[a[0],b[0],c[0],c[1],b[1],a[1]];
 ctx.save();ctx.beginPath();points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p.x,p.y));
 ctx.closePath();ctx.clip();ctx.drawImage(person.canvas,0,0);ctx.restore();
}
function preserveFace(ctx,person,pose,angle,hat){
 if(angle==='back'||!person.head||!person.headBox)return;
 const b=person.headBox,w=pose.w,h=pose.h;
 const eyes=[pose.pts[2],pose.pts[5]],mouth=mid(pose.pts[9],pose.pts[10]),nose=pose.pts[0],depth=pose.face.h;
 const features=[...eyes,nose,mouth],fx=features.map(p=>p.x),fy=features.map(p=>p.y);
 const x=Math.max(0,Math.floor(Math.min((b.x+b.width*.17)*w,Math.min(...fx)-depth*.09)));
 const y=Math.max(0,Math.floor(Math.min((b.y+b.height*.42)*h,Math.min(...fy)-depth*.05)));
 const width=Math.min(w-x,Math.ceil(Math.max((b.x+b.width*.84)*w,Math.max(...fx)+depth*.09))-x);
 const height=Math.min(h-y,Math.ceil(Math.max((b.y+b.height*.92)*h,Math.max(...fy)+depth*.05))-y);
 if(width<=0||height<=0)return;
 const src=person.head.getContext('2d').getImageData(x,y,width,height).data,pix=ctx.getImageData(x,y,width,height);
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
 ctx.putImageData(pix,x,y);
}

export async function dressPerson(person,items=[],angle='front'){
 const pose=measure(person),canvas=clothSurface(pose.w,pose.h),ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 const entry=cat=>items.find(i=>i.cat===cat)||neutralItems.find(i=>i.cat===cat);
 const top=entry('상의'),bottom=entry('하의'),shoes=entry('신발'),outer=items.find(i=>i.cat==='아우터'),hat=items.find(i=>i.cat==='모자');
 const accessory=items.find(i=>i.cat==='가방');
 const [[shirt,pants,foot,jacket,cap,bag],worn]=await Promise.all([
  Promise.all([top,bottom,shoes,outer,hat,accessory].map(i=>i&&garmentTexture(i,angle))),
  wornGarments(person,items,angle).catch(()=>null)
 ]);
 const covered={upper:!!(worn?.covered.upper||worn?.overlayOuter),lower:!!worn?.covered.lower};
 const openShoulder=!jacket&&shirt.sleeve==='none';
 if(!covered.upper||!covered.lower)
  ctx.drawImage(sourceUnderlay(person,{top:shirt,bottom:pants,outer:jacket},covered),0,0);
 ctx.drawImage(person.skin,0,0);
 neckUnderlay(ctx,person,pose,openShoulder||(!jacket&&angle!=='front'&&shirt.sleeve==='short'),angle);
 const hem=(pants.kind||bottom.kind||'')+' '+bottom.name;
 for(const s of [...pose.sides].sort((a,b)=>b.ankle.z-a.ankle.z)){
  if(/쇼츠|반바지|short|치마|스커트|skirt/i.test(hem)&&!pose.exposed(s.knee,s.ankle))
   photographedLimb(ctx,person,pose,mid(s.hip,s.knee,.62),s.knee,s.ankle,pose.length*.185);
  footwear(ctx,pose,s,foot,person,!items.some(i=>i.cat==='신발'),angle);
 }
 if(worn?.covered.lower){finishMesh(ctx);ctx.drawImage(worn.lower,0,0);}
 else lower(ctx,pose,pants,bottom,angle);
 if(shirt.sleeve!=='long'&&!jacket){
  for(const s of pose.sides)photographedLimb(ctx,person,pose,s.shoulder,s.elbow,s.wrist,pose.length*.15);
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
 skinDetails(ctx,person,pose,!!cap);
 if(person.head)ctx.drawImage(person.head,0,0);
 if(cap)await headwear(ctx,pose,person,hat,cap,angle);
 joinGarmentSeams(ctx,person,pose,angle);
 preserveFace(ctx,person,pose,angle,!!cap);
 return canvas;
}
