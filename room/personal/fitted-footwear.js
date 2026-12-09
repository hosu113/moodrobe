import {loadBitmap,surface} from '../photo-cutout.js';
import {garmentTexture} from './garment-textures.js';
import {exampleFootwear,brownDerbyUpper} from './example-footwear.js';

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const mix=(a,b,t)=>a+(b-a)*t;
const photos={front:'정면',side:'옆면',back:'뒷면'};
let library;

function stock(item,angle){
 const product=item.id+'.webp',detail=item.id+'-detail.webp';
 const original=src=>!src||[product,detail,'/room/closet/'+product,'/room/closet/'+detail].includes(src);
 return original(item.img)&&!(item.photos||[]).some(v=>(v.role===photos.front||v.role===photos[angle])&&!original(v.src));
}
function registeredShoes(){
 return library??=Promise.all([
  fetch('/room/personal/worn/shoe-pairs.json').then(r=>{if(!r.ok)throw Error('착용 신발 사진을 불러오지 못했어요.');return r.json()}),
  loadBitmap('/room/personal/worn/shoe-pairs.webp')
 ]).catch(e=>{library=null;throw e});
}
function tile(source,rect,flip=false,brownLeather=false){
 const [x,y,w,h]=rect,c=surface(w,h),g=c.getContext('2d',{willReadFrequently:true});
 if(flip){g.translate(w,0);g.scale(-1,1);}
 g.drawImage(source,x,y,w,h,0,0,w,h);
 const frame=g.getImageData(0,0,w,h),data=frame.data;
 if(brownLeather){brownDerbyUpper(frame);g.putImageData(frame,0,0);}
 function center(top,bottom){
  let sum=0,n=0;
  for(let y=Math.floor(top*h);y<Math.ceil(bottom*h);y++)for(let x=0;x<w;x++)if(data[4*(y*w+x)+3]>130){sum+=x+.5;n++;}
  return n?sum/n/w:.5;
 }
 return {image:c,w,h,ankleX:center(.04,.19),toeX:center(.83,.97)};
}
const prepared=new Map();
function uploadedPair(source,angle,paired){
 const w=source.width,h=source.height,alpha=source.getContext('2d').getImageData(0,0,w,h).data;
 if(angle==='side'&&!paired)return [tile(source,[0,0,w,h])];
 let cut=-1,width=0,start=-1;
 let saddle=Math.floor(w/2),least=Infinity;
 for(let x=Math.floor(w*.25);x<Math.ceil(w*.75);x++){
  let visible=0;for(let y=0;y<h;y++)if(alpha[(y*w+x)*4+3]>115)visible++;
  if(paired&&x>w*.39&&x<w*.61){
   const score=visible+Math.abs(x-w*.5)*.15;
   if(score<least){least=score;saddle=x;}
  }
  if(visible<h*.015){if(start<0)start=x;continue;}
  if(start>=0&&x-start>width){cut=Math.floor((start+x)/2);width=x-start;}start=-1;
 }
 // A photographed pair can touch along the two soles without leaving an
 // entirely transparent column. Only split a touching pair if labelled.
 if(cut<0&&paired)cut=saddle;
 if(cut>0){
  const halves=[[0,cut],[cut,w]].map(([begin,end])=>{
   let l=end,r=-1,t=h,b=-1;
   for(let y=0;y<h;y++)for(let x=begin;x<end;x++)if(alpha[4*(y*w+x)+3]>80){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
   return r>=l&&b>t?tile(source,[l,t,r-l+1,b-t+1]):null;
  });
  if(halves.every(Boolean))return halves;
 }
 return [tile(source,[0,0,w,h]),tile(source,[0,0,w,h],true)];
}
async function footwearPhotos(item,angle){
 const example=exampleFootwear(item,angle);
 if(example||stock(item,angle)){
  const [index,sheet]=await registeredShoes(),rects=index[example?.id||item.id]?.[angle];
  if(rects){
   const id=(example?item.img:item.id)+'/'+angle;
   if(!prepared.has(id))prepared.set(id,rects.map(r=>tile(sheet,r,false,example?.brownLeather)));
   return prepared.get(id);
  }
 }
 const texture=await garmentTexture(item,angle);
 const frontPair=item.pairedFront&&(angle==='front'||texture.inferred);
 return uploadedPair(texture.image,angle,frontPair);
}
function register(person,pose,side,i,plate,angle,boot){
 const {w,h,length}=pose,A=side.ankle,T=side.toe,H=side.heel,profile=angle==='side';
 const m=person.feet?.[i],valid=m&&m.width>0&&m.height>0;
 const left=valid?m.x*w:Math.min(A.x,T.x,H.x)-length*.105;
 const right=valid?(m.x+m.width)*w:Math.max(A.x,T.x,H.x)+length*.105;
 const floor=valid?(m.y+m.height)*h-1:Math.min(h-1,Math.max(A.y,T.y,H.y)+length*.035);
 const leg=Math.hypot(A.x-side.knee.x,A.y-side.knee.y);
 const width=profile?clamp((right-left)*.95,leg*.32,leg*.82):clamp((right-left)*.84,length*.155,length*.262);
 const offset=clamp(floor-A.y,length*.09,length*.34),ratio=plate.h/plate.w;
 const height=clamp(width*ratio*(profile?1:.94),Math.max(length*.10,offset*(boot?1.13:.77)),offset+(boot?length*.15:length*.046));
 const top=floor-height,reverse=profile&&person.facing==='right';
 const l=Math.max(0,Math.floor(left)),r=Math.min(w-1,Math.ceil(right));
 let sum=0,n=0;
 for(let y=Math.max(0,Math.floor(floor-height*.13));y<Math.min(h,Math.ceil(floor));y++)for(let x=l;x<=r;x++){
  if(pose.raw[(y*w+x)*4+3]>130){sum+=x;n++;}
 }
 const bottomX=n?sum/n:T.x;
 const anchor=profile?clamp(mix(A.x,H.x,.22),left+width*.12,right-width*.12):mix(A.x,H.x,.12);
 const nativeAnkle=reverse?1-plate.ankleX:plate.ankleX;
 const nativeToe=reverse?1-plate.toeX:plate.toeX;
 let x,shift;
 if(profile){
  const footEnd=reverse?right:left;
  x=reverse?footEnd-width:footEnd;
  shift=clamp(anchor-(x+width*(reverse?.24:.76)),-width*.09,width*.09);
 }else{
  x=bottomX-nativeToe*width;
  shift=clamp(anchor-(x+width*nativeAnkle),-width*.30,width*.30);
 }
 const clearTop=Math.min(A.y-length*.062,top+height*.30);
 return {side,plate,width,height,top,floor,x,shift,anchor,reverse,left,right,clearTop,nativeAnkle,profile};
}
let stocking;
async function hosiery(){
 if(!stocking){
  stocking=loadBitmap('/room/studio-fit/worn-g23-front.webp').then(src=>{
   const c=surface(29,30),g=c.getContext('2d');g.drawImage(src,26,3,29,20,0,0,29,30);
   return c;
  }).catch(e=>{stocking=null;throw e});
 }
 return stocking;
}
function calfContact(pixels,pose,f){
 const {length,w,h}=pose,K=f.side.knee,A=f.side.ankle;
 const radius=clamp(f.width*(f.profile?.26:.47),length*.083,length*.17);
 const rows=[];
 for(let y=clamp(Math.floor(f.clearTop-1),0,h-1);y>Math.max(0,A.y-length*.29);y--){
  if(rows.length&&rows[0].y-y>length*.044)break;
  const u=clamp((y-K.y)/(A.y-K.y||1),0,1),center=mix(K.x,A.x,u),spans=[];
  let first=-1;
  const l=Math.max(0,Math.floor(center-radius)),r=Math.min(w-1,Math.ceil(center+radius));
  for(let x=l;x<=r+1;x++){
   if(x<=r&&pixels[(y*w+x)*4+3]>154){if(first<0)first=x;continue;}
   if(first>=0&&x-first>length*.027)spans.push([first,x-1]);first=-1;
  }
  if(!spans.length)continue;
  const best=spans.sort((a,b)=>Math.abs((a[0]+a[1])/2-center)-Math.abs((b[0]+b[1])/2-center))[0];
  rows.push({x:(best[0]+best[1])*.5,y,half:(best[1]-best[0]+1)*.50});
 }
 if(!rows.length)return null;
 const base=rows[0].y;
 rows.sort((a,b)=>a.half-b.half);
 const stable=rows.slice(Math.floor(rows.length*.45));
 return {y:base,x:stable.reduce((n,row)=>n+row.x,0)/stable.length,half:stable.reduce((n,row)=>n+row.half,0)/stable.length};
}
function ankle(ctx,f,knit,length,boot){
 const leg=f.contact,top=leg?leg.y-Math.max(2,length*.021):Math.min(f.clearTop-length*.036,f.top+f.height*.09);
 const end=f.top+f.height*.56;if(end<=top)return;
 const atShoe=f.x+f.shift*.83+f.width*(f.profile?(f.reverse?.24:.76):f.nativeAnkle);
 const upperX=leg?leg.x:f.anchor;
 const half=clamp(f.width*(f.profile?.13:.22),length*.042,length*.087);
 const upper=leg?clamp(leg.half,length*.026,length*.115):half*.87;
 const lowerX=clamp(mix(atShoe,f.anchor,.18),upperX-upper*.46,upperX+upper*.46);
 const lw=half*.92,cuff=length*.012;
 ctx.save();
 ctx.beginPath();
 ctx.moveTo(upperX-upper,top+cuff);
 ctx.quadraticCurveTo(upperX,top-cuff*.24,upperX+upper,top);
 ctx.bezierCurveTo(upperX+upper*.88,mix(top,end,.32),lowerX+lw*.84,mix(top,end,.61),lowerX+lw,end);
 ctx.lineTo(lowerX-lw,end);
 ctx.bezierCurveTo(lowerX-lw*.89,mix(top,end,.72),upperX-upper*.87,mix(top,end,.34),upperX-upper,top+cuff);
 ctx.closePath();ctx.clip();
 const l=Math.min(upperX-upper,lowerX-lw),r=Math.max(upperX+upper,lowerX+lw);
 ctx.drawImage(knit,l,top-cuff*.25,r-l,end-top+cuff*.25);
 const shade=ctx.createLinearGradient(l,0,r,0);
 const edge=boot?.69:.39;
 shade.addColorStop(0,'rgba(18,19,22,'+edge+')');shade.addColorStop(.43,boot?'rgba(24,25,28,.40)':'rgba(24,25,28,.09)');shade.addColorStop(1,'rgba(18,19,22,'+edge+')');
 ctx.fillStyle=shade;ctx.fillRect(l,top-1,r-l,end-top+2);ctx.restore();
}
export async function dressFeet(ctx,person,pose,item,angle,bareLegs=false){
 const [plates,knit]=await Promise.all([footwearPhotos(item,angle),hosiery()]);
 const boot=/boot|부츠|워커/i.test((item.kind||'')+' '+item.name);
 const left=pose.sides.length===1||pose.sides[0].ankle.x<pose.sides[1].ankle.x?0:1;
 const feet=pose.sides.map((s,i)=>register(person,pose,s,i,plates[angle==='side'||i===left?0:1],angle,boot));
 if(bareLegs){
  const lower=ctx.getImageData(0,0,pose.w,pose.h).data;
  for(const f of feet)f.contact=calfContact(lower,pose,f);
 }
 // Lower-leg photography and semantic skin can both contain an old shoe,
 // including a bare toe in an open slipper. Clear both original feet before
 // painting either replacement, so overlapping legs cannot restore it.
 ctx.save();ctx.globalCompositeOperation='destination-out';
 for(const f of feet){
  const pad=pose.length*.075;
  ctx.fillRect(f.left-pad,Math.floor(f.clearTop),f.right-f.left+pad*2,Math.ceil(f.floor-f.clearTop+pad+3));
 }
 ctx.restore();
 const inDepth=[...feet].sort((a,b)=>b.side.ankle.z-a.side.ankle.z);
 const same=angle==='side'&&feet.length===2&&Math.abs(feet[0].x-feet[1].x)<Math.min(feet[0].width,feet[1].width)*.21
  &&Math.abs(feet[0].floor-feet[1].floor)<Math.min(feet[0].height,feet[1].height)*.39;
 const visible=same?[feet.reduce((a,b)=>a.floor>b.floor?a:b)]:inDepth;
 for(const f of visible){
  ankle(ctx,f,knit,pose.length,boot);
  // Anchor the ankle and sole separately. The photographed left/right toe
  // box, lacing, highlights and outsole retain their individual perspective.
  ctx.save();ctx.translate(f.x+f.shift,f.top);
  ctx.transform(1,0,-f.shift/f.height,1,0,0);
  if(f.reverse){ctx.translate(f.width,0);ctx.scale(-1,1);}
  ctx.drawImage(f.plate.image,0,0,f.width,f.height);ctx.restore();
 }
}
