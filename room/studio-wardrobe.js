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

export function bottomPlacement(upper,lower,shoe){
 const [cx,waist,width]=upper.hip,[sourceX,sourceY,sourceWidth]=lower.hip;
 const scaleX=clamp(width/sourceWidth,.95,1.06);
 // The waistband stays on the body even when a long coat hides it.
 // A higher tucked or cropped shirt can still guide the visible waist.
 const targetY=Math.min(waist-6,sourceY);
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
   if(!lower.legsBox)ctx.drawImage(shoe.image,left-7,floor-height-7,width*.96,height);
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
function drawLegs(ctx,legs,lower,place,shoe,angle){
 const width=shoe.box[2],join=floor-shoe.box[3]-shoe.cuff;
 const [left,right]=shoe.sockEdge;
 ctx.save();
 ctx.beginPath();
 ctx.rect(0,0,560,join-30);
 for(const sourceX of lower.ankles){
  const x=sourceX*place.scaleX+place.dx;
  const origin=x-width*(angle==='side'?.73:.5);
  const flipped=angle!=='side'&&(x<280)===(angle==='front');
  const l=origin+(flipped?width-right:left),r=origin+(flipped?width-left:right);
  // Narrow the last few centimetres of real ankle into the sock opening.
  ctx.moveTo(l-22,join-31);
  ctx.lineTo(r+22,join-31);
  ctx.lineTo(r,join+1);
  ctx.lineTo(r,join+4);
  ctx.lineTo(l,join+4);
  ctx.lineTo(l,join+1);
  ctx.closePath();
 }
 ctx.clip();
 ctx.setTransform(place.scaleX,0,0,place.scaleY,place.dx,place.dy);
 draw(ctx,legs);
 ctx.restore();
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
 const [torso,pants,legs,shoes,shirt,opening,hood]=await Promise.all([
  part(pairId?'upper':'shell',upperId,angle,upper),
  part('lower',bottom,angle,lower),
  lower.legsBox&&part('legs',bottom,angle,{box:lower.legsBox}),
  lower.legsBox
   ?part('worn',shoe,angle,{box:[0,0,foot.box[2],foot.box[3]+foot.cuff]})
   :part('shoe',shoe,angle,foot),
  inner&&part('upper',topId,angle,inner),
  inner&&part('opening',shellId,angle,{box:upper.opening}),
  !pairId&&top==='g12'&&part('hood','g12',angle,data.hood[angle])
 ]);
 const canvas=surface(560,1440),ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 const place=bottomPlacement(upper,lower,foot);
 if(legs)drawLegs(ctx,legs,lower,place,foot,angle);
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
