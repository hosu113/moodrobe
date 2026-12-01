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
export function registerOutfit(person,pose,angle,body,head){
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
 ctx.save();ctx.translate(cx,jaw);ctx.scale(flipped?-xScale:xScale,yScale);ctx.drawImage(body,-sourceX,-211);ctx.restore();
 joinNeck(ctx,pad,pose,neck);
 return {canvas,ctx};
}
