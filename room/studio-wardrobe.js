import {drawProduct,productPhoto} from './product-layer.js';
import {cached,loadBitmap,productCutout,surface} from './photo-cutout.js';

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
 if(!items.length||items.some(item=>!catalog.has(item.id)))return null;
 const slot=category=>items.find(item=>item.cat===category)?.id||'';
 const top=slot('상의'),bottom=slot('하의'),shoe=slot('신발');
 if(!top||!bottom||!shoe||slot('가방'))return null;
 const bottomGender=catalog.get(bottom).gender,shoeGender=catalog.get(shoe).gender;
 if(bottomGender&&shoeGender&&bottomGender!==shoeGender&&![bottomGender,shoeGender].includes('공용'))return null;
 return {outer:withoutOuter?'':slot('아우터'),top,bottom,shoe,hat:slot('모자')};
}

// A user's photographed shirt can sit behind a studio jacket in the same
// opening as a catalog shirt. Its cuffs stay inside the clean jacket shell.
export function personalStudioSelection(items,profile,catalog,angle,withoutOuter=false){
 const stock=studioSelection(items,profile,catalog,withoutOuter);
 if(stock||withoutOuter)return stock;
 const own=items.filter(i=>!catalog.has(i.id));
 if(own.length!==1||own[0].cat!=='상의'||!items.some(i=>i.cat==='아우터'))return null;
 const item=own[0],src=productPhoto(item,angle);
 if(!src)return null;
 const neutral=catalog.get(profile.gender==='여성'?'f04':'g11');
 if(!neutral)return null;
 const selection=studioSelection(items.map(i=>i===item?neutral:i),profile,catalog);
 return selection&&{...selection,productTop:{id:item.id,name:item.name,cat:item.cat,src,revision:item.revision},gender:profile.gender};
}
async function part(prefix,id,angle,entry){
 const image=await loadBitmap(folder+prefix+'-'+id+'-'+angle+'.webp');
 return {image,box:entry.box};
}
function draw(ctx,layer){ctx.drawImage(layer.image,...layer.box);}

export function bottomPlacement(upper,lower){
 const [cx,waist,width]=upper.hip,[sourceX,sourceY,sourceWidth]=lower.hip;
 const scaleX=clamp(width/sourceWidth,.95,1.06);
 // The waistband stays on the body even when a long coat hides it.
 // A higher tucked or cropped shirt can still guide the visible waist.
 const targetY=Math.min(waist-6,sourceY);
 const scaleY=(floor-targetY)/(floor-sourceY);
 return {scaleX,scaleY,dx:cx-sourceX*scaleX,dy:targetY-sourceY*scaleY};
}
function drawFeetUnderHems(ctx,photo,fit,lower){
 const [x,y,w,h]=fit.box;
 const top=Math.max(fit.shinY,lower.hem-40);
 const height=y+h-top;
 const split=fit.ankles.length===2?Math.round((fit.ankles[0]+fit.ankles[1])/2):x+w;
 for(const [i,anchor] of fit.ankles.entries()){
  const left=i===0?x:split,right=i===0?split:x+w;
  const width=right-left;
  ctx.drawImage(photo.image,left-x,top-y,width,height,left+lower.ankles[i]-anchor,top,width,height);
 }
}
function drawLower(ctx,pants,photo,foot,lower){
 if(pants){
  drawFeetUnderHems(ctx,photo,foot,lower);
  draw(ctx,pants);
 }else draw(ctx,photo); // The waistband, exposed leg and shoe share one photograph.
}
async function bodyFor(selection,angle){
 if(!angles.has(angle))throw Error('이 방향의 착장 자료를 찾을 수 없어요.');
 const data=await wardrobe();
 const {outer,top,bottom,shoe}=selection,topId=data.tops[top],shellId=data.outers[outer];
 const pairId=selection.productTop?'':outer?data.pairs[outer+'.'+top]:topId;
 const upperId=pairId||shellId;
 const upper=(pairId?data.upper:data.shell)[upperId]?.[angle];
 const lower=data.lower[bottom]?.[angle],foot=data.fitted[shoe]?.[angle];
 if(!upper||!lower||!foot)throw Error('이 조합의 착장 자료를 찾을 수 없어요.');
 const inner=upper.opening&&data.upper[topId]?.[angle];
 const [torso,pants,photo,shirt,opening,hood]=await Promise.all([
  part(pairId?'upper':'shell',upperId,angle,upper),
  bottom!==foot.bottom&&part('lower',bottom,angle,lower),
  part('fitted',shoe,angle,foot),
  inner&&(selection.productTop?productCutout(selection.productTop.src):part('upper',topId,angle,inner)),
  inner&&part('opening',shellId,angle,{box:upper.opening}),
  !pairId&&top==='g12'&&part('hood','g12',angle,data.hood[angle])
 ]);
 const canvas=surface(560,1440),ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 const place=bottomPlacement(upper,lower);
 ctx.save();
 ctx.setTransform(place.scaleX,0,0,place.scaleY,place.dx,place.dy);
 drawLower(ctx,pants,photo,foot,lower);
 ctx.restore();
 if(inner){
  const inset=surface(560,1440),layer=inset.getContext('2d'),neck=angle==='front'?240:230;
  // Align the hem inside the jacket while preserving the original neck position.
  const sy=clamp((upper.hip[1]+8-neck)/Math.max(100,inner.hip[1]-neck),.7,1.55);
  const dy=neck*(1-sy);
  layer.setTransform(1,0,0,sy,0,dy);
  const drawInner=()=>{
   if(selection.productTop)drawProduct(layer,selection.productTop,shirt,{gender:selection.gender},angle);
   else draw(layer,shirt);
  };
  drawInner();
  layer.resetTransform();
  if(upper.innerOffsetX){
   // The side opening on the cardigan curves forward below the collar.
   // Keep the photographed neckline, then shift the chest fabric continuously.
   const start=330,end=422,offset=upper.innerOffsetX,shear=offset/(end-start);
   layer.clearRect(0,start,560,1440-start);
   layer.save();layer.beginPath();layer.rect(0,start,560,end-start);layer.clip();
   layer.setTransform(1,0,shear*sy,sy,shear*(dy-start),dy);
   drawInner();layer.restore();
   layer.save();layer.beginPath();layer.rect(0,end,560,1440-end);layer.clip();
   layer.setTransform(1,0,0,sy,offset,dy);
   drawInner();layer.restore();
  }
  layer.globalCompositeOperation='destination-in';
  draw(layer,opening);
  ctx.drawImage(inset,0,0);
 }
 draw(ctx,torso);
 if(hood)draw(ctx,hood);
 return {canvas,look:pairId||''};
}
// A photographed personal top uses the same clean trouser and shoe pieces
// as studio outfits. The older flat-lay trouser crops can include donor fingers.
export async function studioLower(bottom,shoe,angle){
 const data=await wardrobe(),lower=data.lower[bottom]?.[angle],foot=data.fitted[shoe]?.[angle];
 if(!lower||!foot)return null;
 const [photo,pants]=await Promise.all([part('fitted',shoe,angle,foot),bottom!==foot.bottom&&part('lower',bottom,angle,lower)]);
 const canvas=surface(560,1440),ctx=canvas.getContext('2d');
 drawLower(ctx,pants,photo,foot,lower);
 return canvas;
}
export function studioBody(selection,angle){
 const {outer,top,bottom,shoe}=selection;
 return cached(bodies,[outer,top,bottom,shoe,angle,selection.productTop?.src||'',selection.productTop?.name||''].join('|'),()=>bodyFor(selection,angle),6);
}
