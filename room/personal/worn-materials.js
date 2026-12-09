import {cached,loadBitmap,surface} from '../photo-cutout.js';
import {garmentTexture} from './garment-textures.js';
import {frontMaterial,closedMaterial,directionalMaterial,lowerMaterial,shapeFor} from './uploaded-material.js';

const cache=new Map();
const userMaterials=new WeakMap();
const collarRepairs={'g02/side':[62,0],'g13/side':[76,0],'g13/back':[187,0]};
// Photographed seams reconstructed after removing the studio wearer's neck.
const neckSwatches={
 'g09/front':[173,23],'g09/side':[64,13],'g09/back':[165,21],
 'g11/front':[184,25],'g11/back':[181,21],'g12/front':[155,14]
};
const neutralCollars=new Set(['g08','g09','g11']);
const role={front:'정면',side:'옆면',back:'뒷면'};
let catalog;
function materials(){
 return catalog??=fetch('/room/personal/worn/index.json').then(r=>{
  if(!r.ok)throw Error('착용 원단을 불러오지 못했어요.');
  return r.json();
 }).catch(error=>{catalog=null;throw error;});
}

// A trace of the studio matte survives in the top few pixels of these
// neutral fabrics. Sample the same column of opaque knit just inside the
// edge, preserving alpha and the collar's own highlights and shadows.
function removeCollarSpill(ctx,entry){
 const [bx,by,bw,bh]=entry.box,[nx,ny]=entry.joints.neck;
 const sx=ctx.canvas.width/bw,sy=ctx.canvas.height/bh;
 const x0=Math.max(0,Math.floor((nx-bx-100)*sx)),x1=Math.min(ctx.canvas.width,Math.ceil((nx-bx+100)*sx));
 const h=Math.min(ctx.canvas.height,Math.ceil((ny-by+39)*sy));
 if(x1<=x0||h<12)return;
 const frame=ctx.getImageData(x0,0,x1-x0,h),{data,width}=frame;
 for(let x=0;x<width;x++){
  let y=0;
  while(y+10<h&&data[4*(y*width+x)+3]<24)y++;
  const ref=4*((y+9)*width+x);
  if(y+10>=h||data[ref+3]<249)continue;
  const cast=i=>data[i+1]-(data[i]+data[i+2])/2;
  for(let row=y;row<y+7;row++){
   const i=4*(row*width+x),excess=cast(i)-cast(ref);
   if(!data[i+3]||excess<=6)continue;
   const blend=Math.min(1,(excess-6)/10);
   const light=Math.max(-22,Math.min(22,((data[i]-data[ref])+(data[i+2]-data[ref+2]))/2));
   for(let c=0;c<3;c++)data[i+c]+=(data[ref+c]+light-data[i+c])*blend;
  }
 }
 ctx.putImageData(frame,x0,0);
}

async function catalogMaterial(id,angle,cat,stockCollar=false){
 const patchOrigin=stockCollar&&neckSwatches[id+'/'+angle];
 const entry=(await materials())[id]?.[angle];
 if(!entry)return null;
 return cached(cache,id+'/'+angle+(patchOrigin?'/collar':''),async()=>{
  const prefix='/room/personal/worn/'+id;
  const [source,mask,repair]=await Promise.all([loadBitmap('/room/'+entry.file),entry.matte?loadBitmap(prefix+'.webp'):null,entry.repair?loadBitmap(prefix+'-profile.webp'):null]);
  const image=surface(source.width,source.height),ctx=image.getContext('2d');
  ctx.drawImage(source,0,0);
  if(mask){
   ctx.globalCompositeOperation='destination-in';
   ctx.drawImage(mask,...entry.matte,0,0,image.width,image.height);
   ctx.globalCompositeOperation='source-over';
  }
  if(repair)ctx.drawImage(repair,...entry.repair);
  const collar=patchOrigin||collarRepairs[id+'/'+angle];
  if(collar){
   const patch=await loadBitmap(prefix+'-collar-'+angle+'.webp');
   ctx.clearRect(...collar,patch.width,patch.height);ctx.drawImage(patch,...collar);
  }
  if(angle!=='front'&&neutralCollars.has(id))removeCollarSpill(ctx,entry);
  return {...entry,image,angle,cat};
 },12);
}

// Carry the repaired *coverage* onto the already fitted uploaded fabric.
// Colour, chest prints and the rest of the product stay in their original pixels.
async function uploadedCollar(fitted,reference,id,angle){
 const origin=neckSwatches[id+'/'+angle];
 if(!fitted||!origin)return fitted;
 const repair=await loadBitmap('/room/personal/worn/'+id+'-collar-'+angle+'.webp');
 const sample=surface(repair.width,repair.height).getContext('2d');
 sample.drawImage(repair,0,0);
 const region=[...origin,repair.width,repair.height];
 const target=sample.getImageData(0,0,repair.width,repair.height).data;
 const old=reference.image.getContext('2d').getImageData(...region).data;
 const ctx=fitted.image.getContext('2d'),photo=ctx.getImageData(...region),pixels=photo.data;
 const native=pixels.slice(),w=repair.width,h=repair.height;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=4*(y*w+x),alpha=target[i+3];
  if(Math.abs(old[i+3]-alpha)<3||Math.abs(old[i+3]-native[i+3])>5)continue;
  if(alpha>native[i+3]&&native[i+3]<200){
   // Use adjacent yarn from this product if the old matte had a hole.
   const hood=id==='g12'&&angle==='front',step=hood?(x<w*.5?-1:1):0;
   for(let n=1;n<=8;n++){
    const col=x+n*step,row=hood?y:y+n;
    if(col<0||col>=w||row>=h)break;
    const j=4*(row*w+col);
    if(native[j+3]<225)continue;
    pixels.set(native.subarray(j,j+3),i);break;
   }
  }
  pixels[i+3]=alpha;
 }
 ctx.putImageData(photo,...origin);return fitted;
}

/** Keep a registered product's own photographed surface, including custom replacements of stock items. */
export async function wornMaterial(item,angle='front'){
 if(!item?.id||!['front','side','back'].includes(angle))return null;
 const plain=item.id+'.webp',stock=(src,file)=>src===file||src==='/room/closet/'+file;
 const photos=Array.isArray(item.photos)?item.photos:[];
 const edited=item.img&&!stock(item.img,plain)||photos.some(p=>p.src&&(p.role===role.front&&!stock(p.src,plain)||
  p.role===role[angle]&&angle!=='front'&&!stock(p.src,item.id+'-detail.webp')));
 if(!edited){
  const original=await catalogMaterial(item.id,angle,item.cat,true);
  if(original)return original;
 }
 if(!['상의','아우터','하의'].includes(item.cat)||!item.img&&!photos.length)return null;
 const texture=await garmentTexture(item,angle);
 if(!texture.originalProduct)return null;
 if(!userMaterials.has(texture)){
  const job=(async()=>{
   if(item.cat==='하의'){
    const templateId=shapeFor(item,texture),reference=await catalogMaterial(templateId,angle,item.cat);
    return reference&&lowerMaterial(texture.originalProduct,reference,angle,texture.inferred,templateId);
   }
   const native=angle==='front'?frontMaterial(texture.originalProduct,item,texture):null;
   if(native?.openFront)return native;
   const templateId=shapeFor(item,texture),reference=await catalogMaterial(templateId,angle,item.cat);
   if(!reference)return null;
   if(angle==='front')return native&&uploadedCollar(closedMaterial(native,reference,templateId),reference,templateId,angle);
   const fitted=directionalMaterial(texture.originalProduct,reference,angle,!texture.inferred,templateId);
   return fitted&&uploadedCollar({...fitted,templateId},reference,templateId,angle);
  })().catch(e=>{userMaterials.delete(texture);throw e;});
  userMaterials.set(texture,job);
 }
 return userMaterials.get(texture);
}

const standingMaterials=new WeakMap();
export async function studioMaterial(item,angle){
 const material=await wornMaterial(item,angle);
 if(!material?.uploaded||material.templateId||angle!=='front')return material;
 if(!standingMaterials.has(material)){
  const job=(async()=>{
   const templateId=shapeFor(item,await garmentTexture(item,angle));
   const reference=await catalogMaterial(templateId,angle,item.cat);
   return reference&&uploadedCollar(closedMaterial(material,reference,templateId),reference,templateId,angle);
  })().catch(error=>{standingMaterials.delete(material);throw error;});
  standingMaterials.set(material,job);
 }
 return standingMaterials.get(material);
}
