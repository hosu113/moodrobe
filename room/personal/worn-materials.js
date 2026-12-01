import {cached,loadBitmap,surface} from '../photo-cutout.js';

const cache=new Map();
const role={front:'정면',side:'옆면',back:'뒷면'};
let catalog;
function materials(){
 return catalog??=fetch('/room/personal/worn/index.json').then(r=>{
  if(!r.ok)throw Error('착용 원단을 불러오지 못했어요.');
  return r.json();
 }).catch(error=>{catalog=null;throw error;});
}

/** Photographed, skin-free catalog material and its original 560 × 1440 landmarks. */
export async function wornMaterial(item,angle='front'){
 if(!item?.id||!['front','side','back'].includes(angle))return null;
 const plain=item.id+'.webp';
 const stock=(src,file)=>src===file||src==='/room/closet/'+file;
 if(item.img&&!stock(item.img,plain))return null;
 const photos=Array.isArray(item.photos)?item.photos:[];
 if(photos.some(p=>p.src&&(p.role===role.front&&!stock(p.src,plain)||
   p.role===role[angle]&&angle!=='front'&&!stock(p.src,item.id+'-detail.webp'))))return null;
 const entry=(await materials())[item.id]?.[angle];
 if(!entry)return null;
 return cached(cache,item.id+'/'+angle,async()=>{
  const prefix='/room/personal/worn/'+item.id;
  const [source,mask,repair]=await Promise.all([loadBitmap('/room/'+entry.file),entry.matte?loadBitmap(prefix+'.webp'):null,entry.repair?loadBitmap(prefix+'-profile.webp'):null]);
  const image=surface(source.width,source.height),ctx=image.getContext('2d');
  ctx.drawImage(source,0,0);
  if(mask){
   ctx.globalCompositeOperation='destination-in';
   ctx.drawImage(mask,...entry.matte,0,0,image.width,image.height);
   ctx.globalCompositeOperation='source-over';
  }
  if(repair)ctx.drawImage(repair,...entry.repair);
  return {...entry,image,angle,cat:item.cat};
 },12);
}
