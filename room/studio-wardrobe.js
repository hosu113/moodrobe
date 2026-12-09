import {cached,loadBitmap,surface} from './photo-cutout.js';
import {hoodFold} from './personal/hood-fold.js';
import {finishCollar} from './personal/collar-edge.js';
import {fitProfileOpening} from './personal/profile-opening.js';
import {studioLower,withUploadedShoes} from './studio-lower.js';
import {exampleFootwear} from './personal/example-footwear.js';

const folder='/room/studio-fit/';
const bodies=new Map();
const dressedLayers=new WeakMap();
const pairedGarments=new Map();
let necklines,frames;
const angles=new Set(['front','side','back']);
const shirtTails=new Set(['g07','g10','mg01','fw02','fw04','fw05']);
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
 const bottomGender=catalog.get(bottom).gender,shoeGender=catalog.get(shoe).gender;
 if(bottomGender&&shoeGender&&bottomGender!==shoeGender&&![bottomGender,shoeGender].includes('공용'))return null;
 return {outer:withoutOuter?'':slot('아우터'),top,bottom,shoe,hat:slot('모자')};
}

async function part(prefix,id,angle,entry){
 const image=await loadBitmap(folder+prefix+'-'+id+'-'+angle+'.webp');
 return {image,box:entry.box};
}
function draw(ctx,layer){ctx.drawImage(layer.image,...layer.box);}

function backProfileHood(ctx,hood){
 // Overlap the underside of the photographed hood with the shoulder only
 // where the two fabrics approach one another. The outer silhouette stays clear.
 const [x,y,w,h]=hood.box,overlap=Math.ceil(h*.075);
 const patch=surface(w,h+overlap),part=patch.getContext('2d');
 part.drawImage(hood.image,0,overlap,w,h);
 part.globalCompositeOperation='destination-in';
 part.drawImage(ctx.canvas,x,y+overlap,w,h+overlap,0,0,w,h+overlap);
 ctx.save();ctx.globalCompositeOperation='destination-over';
 ctx.drawImage(patch,x,y);ctx.restore();
}

// For outfits photographed together, retain their actual placket, cuff and
// collar. Clip out the photographed head at the measured skin/fabric edge.
export async function pairedGarment(outer,top,angle){
 const id=outer+'.'+top;
 necklines??=fetch('/room/personal/paired-necklines.json').then(r=>r.json()).catch(e=>{necklines=null;throw e;});
 const edge=(await necklines)[id]?.[angle];
 if(!edge)return null;
 return cached(pairedGarments,id+'/'+angle,async()=>{
  const data=await wardrobe(),look=data.pairs[id],src='/room/looks/'+look+'/'+angle+'.webp';
  frames??=fetch('/room/portraits/index.json').then(r=>r.json()).catch(e=>{frames=null;throw e;});
  const box=data.upper[look][angle].box;
  const [base,photo,manifest]=await Promise.all([part('upper',look,angle,{box}),loadBitmap(src),frames]);
  const [x,y,w,h]=box,canvas=surface(w,h),ctx=canvas.getContext('2d');
  ctx.drawImage(base.image,0,0,w,h);
  ctx.translate(-x,-y);
  const left=edge[0][0],right=edge.at(-1)[0],chest=385;
  ctx.clearRect(left,0,right-left,chest);
  ctx.beginPath();ctx.moveTo(left,chest);
  for(const [px,py] of edge)ctx.lineTo(px,py);
  ctx.lineTo(right,chest);ctx.closePath();ctx.clip();
  const [sx,sy,tx,ty]=manifest.frames[src].transform;
  ctx.transform(sx,0,0,sy,tx,ty);ctx.drawImage(photo,0,0);
  return {image:canvas,box};
 },12);
}

export function bottomPlacement(upper,lower,lift=0){
 const [cx,waist,width]=upper.hip,[sourceX,sourceY,sourceWidth]=lower.hip;
 const scaleX=clamp(width/sourceWidth,.95,1.06);
 // The waistband stays on the body even when a long coat hides it.
 // A higher tucked or cropped shirt can still guide the visible waist.
 const targetY=Math.min(waist-6,sourceY)-lift;
 const scaleY=(floor-targetY)/(floor-sourceY);
 return {scaleX,scaleY,dx:cx-sourceX*scaleX,dy:targetY-sourceY*scaleY};
}

// A tucked hem and a shaped waistband may each sit inside the transparent
// margins of their photo. Read the two actual edges across the waist.
// Ignore distant gaps at the sides where an arm or open jacket ends.
export function waistbandLift(upper,dressed,lower,ctx){
 const [cx,y,width]=upper.hip;
 const half=Math.round(Math.min(width,lower.hip[2])*.30);
 const x=Math.round(cx)-half,top=Math.round(y)-85,h=145,w=2*half+1;
 const shirt=dressed.getContext('2d').getImageData(x,top,w,h).data;
 const pants=ctx.getImageData(x,top,w,h).data;
 const gaps=[];
 for(let col=0;col<w;col+=Math.max(1,Math.floor(w/22))){
  let hem=h-1,belt=0;
  while(hem>=0&&shirt[4*(hem*w+col)+3]<160)hem--;
  while(belt<h&&pants[4*(belt*w+col)+3]<160)belt++;
  if(hem<0||belt===h||belt-hem>48)continue;
  gaps.push(belt-hem);
 }
 if(!gaps.length)return 0;
 gaps.sort((a,b)=>a-b);
 const gap=gaps[Math.floor((gaps.length-1)*.90)];
 return gap>1?Math.min(48,gap+3):0;
}
function drawFeetUnderHems(ctx,photo,lower){
 const [x,y,w,h]=photo.box;
 const top=Math.max(photo.shinY,lower.hem-40);
 const height=y+h-top;
 const split=photo.ankles.length===2?Math.round((photo.ankles[0]+photo.ankles[1])/2):x+w;
 for(const [i,anchor] of photo.ankles.entries()){
  const left=i===0?x:split,right=i===0?split:x+w;
  const width=right-left;
  ctx.drawImage(photo.image,left-x,top-y,width,height,left+lower.ankles[i]-anchor,top,width,height);
 }
}
async function bodyFor(selection,angle,personal){
 if(!angles.has(angle))throw Error('이 방향의 착장 자료를 찾을 수 없어요.');
 const data=await wardrobe();
 const {outer,top,bottom}=selection,topId=data.tops[top],shellId=data.outers[outer];
 const example=exampleFootwear(personal?.footwear,angle),shoe=example?.id||selection.shoe;
 const pairId=outer?(selection.shellOnly?'':data.pairs[outer+'.'+top]):topId;
 const upperId=pairId||shellId;
 const upper=(pairId?data.upper:data.shell)[upperId]?.[angle];
 const lower=data.lower[bottom]?.[angle],foot=data.fitted[shoe]?.[angle];
 if(!upper||!lower||!foot)throw Error('이 조합의 착장 자료를 찾을 수 없어요.');
 const inner=upper.opening&&data.upper[topId]?.[angle];
 const [pants,base,legs]=await Promise.all([
  personal?.pants||bottom!==foot.bottom&&part('lower',bottom,angle,lower),
  studioLower(data,shoe,angle,example?.brownLeather),
  bottom!==foot.bottom&&lower.legsBox&&part('legs',bottom,angle,{box:lower.legsBox})
 ]);
 const photo=personal?.footwear&&!example?await withUploadedShoes(base,personal.footwear,angle):base;
 const canvas=surface(560,1440),ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 const place=bottomPlacement(upper,lower);
 function drawLower(place){
  ctx.save();
  ctx.setTransform(place.scaleX,0,0,place.scaleY,place.dx,place.dy);
  if(pants){
   if(personal?.pants&&bottom===foot.bottom)draw(ctx,photo);
   else{
    if(legs)draw(ctx,legs);
    drawFeetUnderHems(ctx,photo,lower);
   }
   draw(ctx,pants);
  }else draw(ctx,photo);
  ctx.restore();
 }
 drawLower(place);
 const makeUpper=async()=>{
  const [torso,shirt,opening,hood]=await Promise.all([
   personal?.torso||part(pairId?'upper':'shell',upperId,angle,upper),
   inner&&(personal?.shirt||part('upper',topId,angle,inner)),
   inner&&part('opening',shellId,angle,{box:upper.opening}),
   !pairId&&top==='g12'&&part('hood','g12',angle,data.hood[angle])
  ]);
  const topCanvas=surface(560,Math.max(upper.box[1]+upper.box[3],hood?hood.box[1]+hood.box[3]:0)),topCtx=topCanvas.getContext('2d');
  if(inner){
   const inset=surface(560,topCanvas.height),layer=inset.getContext('2d'),neck=angle==='front'?240:230;
   // Align the hem inside the jacket while preserving the original neck position.
   const sy=clamp((upper.hip[1]+8-neck)/Math.max(100,inner.hip[1]-neck),.7,1.55);
   const dy=neck*(1-sy);
   layer.setTransform(1,0,0,sy,0,dy);
   draw(layer,shirt);
   layer.resetTransform();
   if(upper.innerOffsetX){
    // The side opening on the cardigan curves forward below the collar.
    // Keep the photographed neckline, then shift the chest fabric continuously.
    const start=330,end=422,offset=upper.innerOffsetX,shear=offset/(end-start);
    layer.clearRect(0,start,560,1440-start);
    layer.save();layer.beginPath();layer.rect(0,start,560,end-start);layer.clip();
    layer.setTransform(1,0,shear*sy,sy,shear*(dy-start),dy);
    draw(layer,shirt);layer.restore();
    layer.save();layer.beginPath();layer.rect(0,end,560,1440-end);layer.clip();
    layer.setTransform(1,0,0,sy,offset,dy);
    draw(layer,shirt);layer.restore();
   }
   if(upper.innerOffsetX&&angle==='side'&&data.upper[upperId]?.[angle]){
    const silhouette=await part('upper',upperId,angle,data.upper[upperId][angle]);
    const trimTailFrom=shirtTails.has(top)?undefined:upper.hip[0]+upper.hip[2]*.07;
    fitProfileOpening(layer,torso,opening,silhouette,trimTailFrom);
   }else{
    layer.globalCompositeOperation='destination-in';
    draw(layer,opening);
   }
   topCtx.drawImage(inset,0,0);
  }
  draw(topCtx,torso);
  if(hood){
   const fold=hoodFold(hood,angle);
   if(angle==='side')backProfileHood(topCtx,fold);
   draw(topCtx,fold);
  }
  if(personal)finishCollar(topCtx,angle,top,outer);
  else if((angle==='side'&&top==='f06'&&!outer)||(angle==='back'&&(outer==='ww01'||outer==='fw01'))){
   finishCollar(topCtx,angle,top,outer,true);
  }else if(angle==='side'&&(top==='g13'&&(!outer||outer==='g05')||outer==='g02'&&!pairId&&top!=='g12')){
   // Stock photos include a translucent neck. Rebuild only the cloth edge
   // on a separate layer, keeping the original neck as its underlay.
   const {wornMaterial}=await import('./personal/worn-materials.js');
   const patch=surface(560,340),cloth=patch.getContext('2d');
   const piece=id=>wornMaterial({id},angle);
   if(outer==='g05')draw(cloth,await piece(top));
   draw(cloth,await piece(outer||top));
   finishCollar(cloth,angle,top,outer);
   // Feather the boundary into the identical studio fabric below the collar.
   const fade=cloth.createLinearGradient(0,285,0,317);
   fade.addColorStop(0,'#000');fade.addColorStop(1,'transparent');
   cloth.globalCompositeOperation='destination-in';cloth.fillStyle=fade;
   cloth.fillRect(0,0,patch.width,patch.height);
   topCtx.drawImage(patch,0,0);
  }
  return topCanvas;
 };
 let dressed;
 if(personal){
  const key=personal.torso.image,inside=personal.shirt?.image||key;
  if(!dressedLayers.has(key))dressedLayers.set(key,new WeakMap());
  const byShirt=dressedLayers.get(key);
  if(!byShirt.has(inside))byShirt.set(inside,makeUpper().catch(e=>{byShirt.delete(inside);throw e;}));
  dressed=await byShirt.get(inside);
 }else dressed=await makeUpper();
 const lift=waistbandLift(upper,dressed,lower,ctx);
 if(lift){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawLower(bottomPlacement(upper,lower,lift));
 }
 ctx.drawImage(dressed,0,0);
 return {canvas,look:pairId||''};
}
export function studioBody(selection,angle,personal){
 if(personal)return bodyFor(selection,angle,personal);
 const {outer,top,bottom,shoe}=selection;
 return cached(bodies,[outer,top,bottom,shoe,angle,!!selection.shellOnly].join('|'),()=>bodyFor(selection,angle),6);
}
