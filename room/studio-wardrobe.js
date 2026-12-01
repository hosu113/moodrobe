import {cached,loadBitmap,surface} from './photo-cutout.js';

const folder='/room/studio-fit/';
const bodies=new Map();
const angles=new Set(['front','side','back']);
const floor=1416;
let manifest;

function wardrobe(){
 if(!manifest)manifest=fetch(folder+'index.json').then(response=>{
  if(!response.ok)throw Error('착장 자료를 불러올 수 없어요.');
  return response.json();
 }).catch(error=>{manifest=null;throw error;});
 return manifest;
}
const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));

export function studioSelection(items,profile,catalog,withoutOuter=false){
 if(!items.length||profile.modelId&&profile.modelId!=='sample'||items.some(item=>!catalog.has(item.id)))return null;
 const slot=category=>items.find(item=>item.cat===category)?.id||'';
 const top=slot('상의'),bottom=slot('하의'),shoe=slot('신발');
 if(!top||!bottom||!shoe||slot('가방'))return null;
 return {outer:withoutOuter?'':slot('아우터'),top,bottom,shoe,hat:slot('모자')};
}

async function part(prefix,id,angle,entry){
 const image=await loadBitmap(folder+prefix+'-'+id+'-'+angle+'.webp');
 return {image,box:entry.box};
}
function draw(ctx,layer){ctx.drawImage(layer.image,...layer.box);}

function bottomPlacement(upper,lower,shoe){
 const [cx,waist,width]=upper.hip,[sourceX,sourceY,sourceWidth]=lower.hip;
 const scaleX=clamp(width/sourceWidth,.85,1.18);
 const targetY=Math.min(waist-8,lower.hem-230);
 const targetHem=Math.max(lower.hem,floor-shoe.box[3]+15);
 const scaleY=(targetHem-targetY)/Math.max(100,lower.hem-sourceY);
 return {scaleX,scaleY,dx:cx-sourceX*scaleX,dy:targetY-sourceY*scaleY};
}
function drawFootwear(ctx,shoe,lower,place,angle){
 const [, ,width,height]=shoe.box;
 for(const center of lower.ankles){
  const x=center*place.scaleX+place.dx;
  if(angle==='side'){
   // The near ankle sits above the heel. The far shoe is a little higher in profile.
   const left=x-width*.73;
   ctx.drawImage(shoe.image,left-7,floor-height-7,width*.96,height);
   ctx.drawImage(shoe.image,left,floor-height,width,height);
  }else{
   ctx.save();
   ctx.translate(x,floor);
   if((x<280)===(angle==='front'))ctx.scale(-1,1);
   ctx.drawImage(shoe.image,-width/2,-height,width,height);
   ctx.restore();
  }
 }
}
async function bodyFor(selection,angle){
 if(!angles.has(angle))throw Error('이 방향의 착장 자료를 찾을 수 없어요.');
 const data=await wardrobe();
 const {outer,top,bottom,shoe}=selection,topId=data.tops[top],shellId=data.outers[outer];
 const pairId=outer?data.pairs[outer+'.'+top]:topId;
 const upperId=pairId||shellId;
 const upper=(pairId?data.upper:data.shell)[upperId]?.[angle];
 const lower=data.lower[bottom]?.[angle],foot=data.shoe[shoe]?.[angle];
 if(!upper||!lower||!foot)throw Error('이 조합의 착장 자료를 찾을 수 없어요.');
 const inner=upper.opening&&data.upper[topId]?.[angle];
 const [torso,pants,shoes,shirt,opening,hood]=await Promise.all([
  part(pairId?'upper':'shell',upperId,angle,upper),
  part('lower',bottom,angle,lower),part('shoe',shoe,angle,foot),
  inner&&part('upper',topId,angle,inner),
  inner&&part('opening',shellId,angle,{box:upper.opening}),
  !pairId&&top==='g12'&&part('hood','g12',angle,data.hood[angle])
 ]);
 const canvas=surface(560,1440),ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 const place=bottomPlacement(upper,lower,foot);
 drawFootwear(ctx,shoes,lower,place,angle);
 ctx.save();
 ctx.setTransform(place.scaleX,0,0,place.scaleY,place.dx,place.dy);
 draw(ctx,pants);
 ctx.restore();
 if(inner){
  const inset=surface(560,1440),layer=inset.getContext('2d'),neck=angle==='front'?240:230;
  // Align the hem inside the jacket while preserving the original neck position.
  const sy=clamp((upper.hip[1]+8-neck)/Math.max(100,inner.hip[1]-neck),.7,1.55);
  layer.setTransform(1,0,0,sy,0,neck*(1-sy));
  draw(layer,shirt);
  layer.resetTransform();
  layer.globalCompositeOperation='destination-in';
  draw(layer,opening);
  ctx.drawImage(inset,0,0);
 }
 draw(ctx,torso);
 if(hood)draw(ctx,hood);
 return {canvas,look:pairId||''};
}
export function studioBody(selection,angle){
 const {outer,top,bottom,shoe}=selection;
 return cached(bodies,[outer,top,bottom,shoe,angle].join('|'),()=>bodyFor(selection,angle),6);
}
