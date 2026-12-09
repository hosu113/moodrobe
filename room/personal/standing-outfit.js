import {hoodState} from '../garment.js';
import {pairedGarment,studioBody} from '../studio-wardrobe.js';
import {referenceFootwear} from '../studio-lower.js';
import {standingLayer} from './standing-layer.js';
import {wornMaterial} from './worn-materials.js';
import {neckBase,joinNeck} from './standing-neck.js';
import {drawFittingHead} from './registration-neck.js';
import {fitFrontCollar} from './front-collar.js';
import {surface} from '../photo-cutout.js';

// Studio garments share a camera, floor and scale. Register the entire dressed
// figure once so pockets, cuffs, the waistband and hems keep their relationship.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function stockImage(item){
 const base='/room/closet/'+item.id;
 const original=src=>!src||[base+'.webp',base+'-detail.webp',item.id+'.webp',item.id+'-detail.webp'].includes(src);
 return original(item.img)&&(item.photos||[]).every(p=>original(p.src));
}
export function standingPose(pose,angle){
 const {pts,origin,hips,length:l}=pose;
 if(!(l>20)||hips.y-origin.y<l*.92)return false;
 const sides=angle==='side'?[pts[11].z<=pts[12].z?0:1]:[0,1];
 return sides.every(i=>{
  const shoulder=pts[11+i],elbow=pts[13+i],wrist=pts[15+i],hip=pts[23+i],knee=pts[25+i],ankle=pts[27+i];
  return elbow.y>shoulder.y+l*.24&&wrist.y>elbow.y+l*.26&&Math.abs(wrist.x-shoulder.x)<l*.55
   &&(angle==='side'||(wrist.x-origin.x)*(shoulder.x-origin.x)>=0)
   &&knee.y>hip.y+l*.38&&ankle.y>knee.y+l*.34&&Math.abs(ankle.x-hip.x)<l*.5;
 });
}
export async function photographedOutfit(items,angle){
 const at=cat=>items.find(item=>item.cat===cat);
 const top=at('상의'),bottom=at('하의'),shoe=at('신발'),outer=at('아우터');
 if(!top||!bottom||!shoe)return null;
 const uploaded=items.some(item=>!stockImage(item));
 try{
  const customBottom=!stockImage(bottom);
  const pants=customBottom?await wornMaterial(bottom,angle):null;
  if(customBottom&&!pants)throw Error(bottom.name+'의 허리와 밑단을 구분하기 어려워요. 하의 전체가 보이는 사진을 등록해 주세요.');
  const bottomId=pants?.templateId||bottom.id;
  const footwear=stockImage(shoe)?null:shoe;
  const shoeId=footwear?referenceFootwear(bottom.gender):shoe.id;
  if(outer&&stockImage(outer)&&stockImage(top)){
   const torso=await pairedGarment(outer.id,top.id,angle);
   if(torso){
    const selection={outer:outer.id,top:top.id,bottom:bottomId,shoe:shoeId};
    return (await studioBody(selection,angle,{torso,footwear,pants})).canvas;
   }
  }
  const [torso,shirt]=await Promise.all([standingLayer(outer||top,angle,true),outer&&standingLayer(top,angle)]);
  if(!torso||outer&&!shirt){
   if(uploaded)throw Error('옷의 목선과 소매를 찾기 어려워요. 옷 한 벌이 온전히 나온 사진을 등록해 주세요.');
   return null;
  }
  const selection={
   outer:outer?(torso.templateId||outer.id):'',
   top:(shirt||torso).templateId||top.id,
   bottom:bottomId,shoe:shoeId,shellOnly:!!outer
  };
  const studio=await studioBody(selection,angle,{torso,shirt,footwear,pants});
  return studio.canvas;
 }catch(error){
  if(uploaded){error.code='GARMENT_FIT';throw error;}
  return null;
 }
}
// The studio cutout contains the two front folds of a lowered hood. Its
// rear fold used to disappear with the donor neck, leaving two openings
// where a narrower neck met those folds. Sample the hood itself for the lining.
const hoods=new WeakMap();
// Short reversals in the cloth cutout can make a single fold stick into
// exposed skin. Follow its neighbouring rows, retaining the knit on either
// side and a fractional edge on the opening.
function smoothHoodLips(body,frame,left,right,x0,y0){
 const {width,height,data}=frame,mid=Math.round((left.x+right.x)/2)-x0;
 const span=right.x-left.x,radius=Math.max(3,Math.round(span*.075));
 let changed=false;
 for(const [lip,sign] of [[left,-1],[right,1]]){
  const top=lip.y-y0,bottom=Math.min(height-1,Math.ceil(top+span*.48));
  const edges=[];
  for(let y=top;y<=bottom;y++){
   let x=mid;
   while(x>0&&x<width-1&&data[4*(y*width+x)+3]<145)x+=sign;
   edges.push(x);
  }
  for(let i=2;i<edges.length-radius;i++){
   const n=Math.min(i,radius),edge=edges[i];
   const chord=(edges[i-n]+edges[i+n])*.5;
   const reversal=(sign<0?Math.max(0,edge-edges[i+n]):Math.max(0,edges[i+n]-edge));
   if(reversal<1||(chord-edge)*sign<1)continue;
   // Blend over the rows preceding the reversal instead of cutting the
   // peak off in a horizontal step.
   const limit=edge+sign*Math.min((chord-edge)*sign,reversal);
   for(let x=edge-sign;x>=0&&x<width;x+=sign){
    const k=4*((top+i)*width+x)+3;
    const alpha=clamp((x-limit)*sign+.5,0,1);
    if(alpha>=1)break;
    data[k]=Math.round(data[k]*alpha);changed=true;
   }
  }
 }
 if(!changed)return body;
 const result=surface(body.width,body.height),ctx=result.getContext('2d');
 ctx.drawImage(body,0,0);ctx.putImageData(frame,x0,y0);return result;
}
function hoodOpening(body,cx,jaw){
 if(hoods.has(body))return hoods.get(body);
 const x0=cx-100,y0=jaw-30,w=200,h=145;
 const frame=body.getContext('2d').getImageData(x0,y0,w,h),{data}=frame;
 function lip(side){
  for(let y=0;y<h-5;y++)for(let step=25;step<90;step++){
   const x=100+side*step,k=4*(y*w+x);
   if(data[k+3]<170||data[k+4*w+3]<200||data[k+12*w+3]<200)continue;
   const pixel=k+12*w;
   return {x:x+x0,y:y+y0,rgb:Array.from(data.slice(pixel,pixel+3))};
  }
 }
 const left=lip(-1),right=lip(1);
 let hood=null;
 if(left&&right){
  const mid=Math.ceil((left.y+right.y)/2-y0)+4;
  if(mid<h&&data[4*(mid*w+100)+3]<100){
   const lining=surface(w,h),ctx=lining.getContext('2d');
   const color=(rgb,light)=>'rgb('+rgb.map(n=>Math.round(n*light)).join(',')+')';
   const shade=ctx.createLinearGradient(0,0,w,0);
   shade.addColorStop(0,color(left.rgb,.72));
   shade.addColorStop(.5,color(left.rgb.map((n,i)=>(n+right.rgb[i])/2),.50));
   shade.addColorStop(1,color(right.rgb,.72));ctx.fillStyle=shade;
   ctx.translate(-x0,-y0);ctx.beginPath();ctx.moveTo(left.x,left.y+.5);
   // The rear rim rises behind the neck between the two front folds.
   // A sagging rim leaves open slits which the skin gap filler can reach.
   ctx.quadraticCurveTo(cx,Math.min(left.y,right.y)-(right.x-left.x)*.13,right.x,right.y+.5);
   ctx.lineTo(right.x,y0+h);ctx.lineTo(left.x,y0+h);ctx.closePath();ctx.fill();
   const lift=clamp(Math.min(left.y,right.y)-jaw-10,0,18),chest=435;
   let dressed=smoothHoodLips(body,frame,left,right,x0,y0);
   if(lift){
    // Join at an integer source row before the whole figure is scaled.
    const source=dressed;
    dressed=surface(body.width,body.height);const dc=dressed.getContext('2d');
    dc.drawImage(source,0,0,body.width,chest,0,-lift,body.width,chest+lift);
    dc.drawImage(source,0,chest,body.width,body.height-chest,0,chest,body.width,body.height-chest);
   }
   const scale=1+lift/chest;
   hood={dressed,lining,x:x0,y:y0*scale-lift,height:h*scale};
  }
 }
 hoods.set(body,hood);return hood;
}

// Some studio photographs have a lower shoulder line on the shared canvas.
// Register those garments to the wearer's shoulder slopes before filling
// the neckline. Adding skin alone would leave an unnaturally long nape.
export function rearShoulderLift(pose,body,cx,jaw,xScale,yScale){
 const {raw,w,h,face,origin,pts}=pose;
 const radius=Math.abs(pts[11].x-pts[12].x)*.5;
 const start=Math.max(0,Math.floor(jaw-face.h*.12));
 const end=Math.min(h,Math.ceil(origin.y+face.h*.30));
 if(radius<1||end<=start)return 0;
 const sourceTop=Math.max(0,Math.floor(211+(start-jaw)/yScale));
 const sourceEnd=Math.min(body.height,Math.ceil(211+(end-jaw)/yScale));
 if(sourceEnd<=sourceTop)return 0;
 const band=body.getContext('2d').getImageData(0,sourceTop,body.width,sourceEnd-sourceTop);
 function edge(pixels,width,x,from,to){
  if(x<0||x>=width)return null;
  for(let y=from;y+1<to;y++){
   const k=4*(y*width+x)+3;
   if(pixels[k]>180&&pixels[k+4*width]>180)return y;
  }
  return null;
 }
 const sides=[];
 for(const sign of [-1,1]){
  const offsets=[];
  for(const fraction of [.54,.62,.70,.78]){
   const dx=sign*radius*fraction,x=Math.round(cx+dx);
   if(Math.abs(dx)<face.w*.55)continue;
   const wearer=edge(raw,w,x,start,end);
   const garment=edge(band.data,body.width,Math.round(281+dx/xScale),0,band.height);
   if(wearer!==null&&garment!==null)
    offsets.push(jaw+(sourceTop+garment-211)*yScale-wearer);
  }
  if(offsets.length<2)return 0;
  offsets.sort((a,b)=>a-b);sides.push(offsets[Math.floor(offsets.length/2)]);
 }
 if(Math.min(...sides)<face.h*.055)return 0;
 return clamp((sides[0]+sides[1])*.5,0,face.h*.20);
}
// A crewneck follows the nape before sloping down to the shoulder. The
// donor neckline may turn upward outside a narrower wearer's neck. Limit
// only that lip of the fabric, leaving the photographed skin underneath.
function fitProfileCrewneck(ctx,body,pose,neck,cx,jaw,scale,flipped){
 const sign=flipped?-1:1,edge=flipped?neck.throat.left:neck.throat.right;
 const sx=Math.round(258+(edge-cx)*sign/scale);
 const first=Math.max(0,Math.floor(211+(neck.joinY-pose.face.h*.19-jaw)/scale));
 const last=Math.min(body.height,Math.ceil(211+(neck.joinY+pose.face.h*.19-jaw)/scale));
 if(sx<1||sx+1>=body.width||first+2>=last)return;
 const band=body.getContext('2d').getImageData(sx-1,first,3,last-first);
 const rows=[];
 for(let x=0;x<3;x++)for(let y=0;y+1<band.height;y++){
  const i=(y*3+x)*4+3;
  if(band.data[i]>170&&band.data[i+12]>170){rows.push(y);break;}
 }
 if(rows.length!==3)return;
 const y=jaw+(first+rows.sort((a,b)=>a-b)[1]-211)*scale;
 const span=pose.face.w*.24,reach=pose.face.h*.14;
 ctx.beginPath();ctx.rect(-ctx.canvas.width,0,ctx.canvas.width*3,ctx.canvas.height);
 ctx.moveTo(edge,y-reach);ctx.lineTo(edge,y);
 ctx.quadraticCurveTo(edge+sign*span*.30,y,edge+sign*span,y+span*.37);
 ctx.bezierCurveTo(edge+sign*span*1.12,y+span*.46,edge+sign*span*1.22,y-reach,edge+sign*span*1.34,y-reach);
 ctx.closePath();ctx.clip('evenodd');
}
export function registerOutfit(person,pose,angle,body,head,garment,top){
 const {w,h,face,pts,length:l}=pose;
 const rear=angle==='back',side=angle==='side',flipped=side&&person.facing==='right';
 const brow=(pts[2].y+pts[5].y)/2;
 let jaw=rear?face.y+face.h:clamp(brow+face.w*(side?.44:.63),face.y+face.h*.81,face.y+face.h*1.04);
 let floor=h-1;
 const px=pose.raw;
 for(;floor>h*.75;floor--){
  let count=0;for(let x=0;x<w;x++)if(px[(floor*w+x)*4+3]>150)count++;
  if(count>4)break;
 }
 let yScale=(floor-jaw)/(1415-211);
 const shoulder=Math.abs(pts[11].x-pts[12].x);
 const xScale=side?yScale:clamp(shoulder/267,yScale*.89,yScale*1.14);
 const cx=side?face.x+face.w*(flipped?.45:.55):face.x+face.w*.5;
 if(rear){
  jaw-=rearShoulderLift(pose,body,cx,jaw,xScale,yScale);
  yScale=(floor-jaw)/(1415-211);
 }
 const sourceX=side?258:281;
 const canvas=surface(w+(person.fitPadding??Math.ceil(l*.45))*2,h),ctx=canvas.getContext('2d');
 const pad=(canvas.width-w)/2;
 ctx.translate(pad,0);
 // Use only the uploaded neck above the shirt. Clip away original sleeves
 // and background before placing the complete worn outfit in front of it.
 const neck=neckBase(person,pose,angle);
 const hood=angle==='front'&&[garment,top].some(hoodState)&&hoodOpening(body,sourceX,211);
 const hoodNeck=hood&&neck?.insideHood?.();
 if(neck)ctx.drawImage(hoodNeck||neck.canvas,neck.x,neck.y);
 drawFittingHead(ctx,head,neck);
 if(angle==='front'&&neck?.throat&&!hood)
  body=fitFrontCollar(body,neck,garment,top,pose,{cx,jaw,xScale,yScale,sourceX});
 function placeBody(){
  ctx.translate(cx,jaw);ctx.scale(flipped?-xScale:xScale,yScale);
 }
 ctx.save();
 // Open neck tops already follow the shoulder in standingLayer. Clipping
 // them twice creates a notch where the two curves cross.
 if(side&&neck?.throat&&!['f05','f06','ww02'].includes(garment?.id)&&garment?.cat==='상의'&&['crewknit','cable','knit','sweatshirt','tee'].includes(garment.kind))
  fitProfileCrewneck(ctx,body,pose,neck,cx,jaw,yScale,flipped);
 placeBody();ctx.drawImage(hood?.dressed||body,-sourceX,-211);ctx.restore();
 if(hood){
  ctx.save();placeBody();ctx.globalCompositeOperation='destination-over';
  ctx.drawImage(hood.lining,hood.x-sourceX,hood.y-211,hood.lining.width,hood.height);ctx.restore();
 }
 joinNeck(ctx,pad,pose,hoodNeck?{...neck,coverage:neck.throatCoverage,roundShoulders:false}:neck);
 return {canvas,ctx,neck};
}
