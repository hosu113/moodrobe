import {pairedGarment,studioBody} from '../studio-wardrobe.js';
import {referenceFootwear} from '../studio-lower.js';
import {standingLayer} from './standing-layer.js';
import {wornMaterial} from './worn-materials.js';
import {neckBase,joinNeck} from './standing-neck.js';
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
function hoodOpening(body,cx,jaw){
 if(hoods.has(body))return hoods.get(body);
 const x0=cx-100,y0=jaw-30,w=200,h=145;
 const {data}=body.getContext('2d').getImageData(x0,y0,w,h);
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
   ctx.translate(-x0,-y0);ctx.beginPath();ctx.moveTo(left.x,left.y+2);
   ctx.quadraticCurveTo(cx,Math.max(left.y,right.y)+12,right.x,right.y+2);
   ctx.lineTo(right.x,y0+h);ctx.lineTo(left.x,y0+h);ctx.closePath();ctx.fill();
   const lift=clamp(Math.min(left.y,right.y)-jaw-10,0,18),chest=435;
   let dressed=body;
   if(lift){
    // Join at an integer source row before the whole figure is scaled.
    dressed=surface(body.width,body.height);const dc=dressed.getContext('2d');
    dc.drawImage(body,0,0,body.width,chest,0,-lift,body.width,chest+lift);
    dc.drawImage(body,0,chest,body.width,body.height-chest,0,chest,body.width,body.height-chest);
   }
   const scale=1+lift/chest;
   hood={dressed,lining,x:x0,y:y0*scale-lift,height:h*scale};
  }
 }
 hoods.set(body,hood);return hood;
}
export function registerOutfit(person,pose,angle,body,head,garment){
 const {w,h,face,pts,length:l}=pose;
 const rear=angle==='back',side=angle==='side',flipped=side&&person.facing==='right';
 const brow=(pts[2].y+pts[5].y)/2;
 const jaw=rear?face.y+face.h:clamp(brow+face.w*(side?.44:.63),face.y+face.h*.81,face.y+face.h*1.04);
 let floor=h-1;
 const px=pose.raw;
 for(;floor>h*.75;floor--){
  let count=0;for(let x=0;x<w;x++)if(px[(floor*w+x)*4+3]>150)count++;
  if(count>4)break;
 }
 const yScale=(floor-jaw)/(1415-211);
 const shoulder=Math.abs(pts[11].x-pts[12].x);
 const xScale=side?yScale:clamp(shoulder/267,yScale*.89,yScale*1.14);
 const cx=side?face.x+face.w*(flipped?.45:.55):face.x+face.w*.5;
 const sourceX=side?258:281;
 const canvas=surface(w+Math.ceil(l*.45)*2,h),ctx=canvas.getContext('2d');
 const pad=(canvas.width-w)/2;
 ctx.translate(pad,0);
 // Use only the uploaded neck above the shirt. Clip away original sleeves
 // and background before placing the complete worn outfit in front of it.
 const neck=neckBase(person,pose,angle);
 if(neck)ctx.drawImage(neck.canvas,neck.x,neck.y);
 ctx.drawImage(head,0,0);
 const hood=angle==='front'&&/hood|후드|후디/i.test((garment?.kind||'')+' '+(garment?.name||''))&&hoodOpening(body,sourceX,211);
 function placeBody(){
  ctx.translate(cx,jaw);ctx.scale(flipped?-xScale:xScale,yScale);
 }
 ctx.save();placeBody();ctx.drawImage(hood?.dressed||body,-sourceX,-211);ctx.restore();
 joinNeck(ctx,pad,pose,neck);
 if(hood){
  ctx.save();placeBody();ctx.globalCompositeOperation='destination-over';
  ctx.drawImage(hood.lining,hood.x-sourceX,hood.y-211,hood.lining.width,hood.height);ctx.restore();
 }
 return {canvas,ctx};
}
