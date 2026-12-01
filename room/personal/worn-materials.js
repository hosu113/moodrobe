import {cached,loadBitmap,surface} from '../photo-cutout.js';
import {garmentTexture} from './garment-textures.js';
import {frontMaterial,closedMaterial,directionalMaterial,lowerMaterial,shapeFor} from './uploaded-material.js';

const cache=new Map();
const userMaterials=new WeakMap();
const collarRepairs={'g02/side':[62,0],'g13/side':[76,0],'g13/back':[187,0]};
const role={front:'정면',side:'옆면',back:'뒷면'};
let catalog;
function materials(){
 return catalog??=fetch('/room/personal/worn/index.json').then(r=>{
  if(!r.ok)throw Error('착용 원단을 불러오지 못했어요.');
  return r.json();
 }).catch(error=>{catalog=null;throw error;});
}

async function catalogMaterial(id,angle,cat){
 const entry=(await materials())[id]?.[angle];
 if(!entry)return null;
 return cached(cache,id+'/'+angle,async()=>{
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
  const collar=collarRepairs[id+'/'+angle];
  if(collar){
   const patch=await loadBitmap(prefix+'-collar-'+angle+'.webp');
   ctx.clearRect(...collar,patch.width,patch.height);ctx.drawImage(patch,...collar);
  }
  return {...entry,image,angle,cat};
 },12);
}

/** Keep a registered product's own photographed surface, including custom replacements of stock items. */
export async function wornMaterial(item,angle='front'){
 if(!item?.id||!['front','side','back'].includes(angle))return null;
 const plain=item.id+'.webp',stock=(src,file)=>src===file||src==='/room/closet/'+file;
 const photos=Array.isArray(item.photos)?item.photos:[];
 const edited=item.img&&!stock(item.img,plain)||photos.some(p=>p.src&&(p.role===role.front&&!stock(p.src,plain)||
  p.role===role[angle]&&angle!=='front'&&!stock(p.src,item.id+'-detail.webp')));
 if(!edited){
  const original=await catalogMaterial(item.id,angle,item.cat);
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
   if(angle==='front')return native&&closedMaterial(native,reference,templateId);
   const fitted=directionalMaterial(texture.originalProduct,reference,angle,!texture.inferred,templateId);
   return fitted&&{...fitted,templateId};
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
   return reference&&closedMaterial(material,reference,templateId);
  })().catch(error=>{standingMaterials.delete(material);throw error;});
  standingMaterials.set(material,job);
 }
 return standingMaterials.get(material);
}
