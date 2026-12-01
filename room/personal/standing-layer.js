import {loadBitmap,surface} from '../photo-cutout.js';
import {studioMaterial} from './worn-materials.js';

const layers=new WeakMap();
const openNeckPhotos=new Set(['f05','f06','ww02']);

// Each registered cloth matte follows its own neckline. The photographed
// limbs are separate from the shirt or jacket and sit behind its cuffs.
async function withLimbs(material){
 const {image,box,joints}=material;
 const donor=await loadBitmap('/room/'+material.file);
 const out=surface(image.width,image.height),ctx=out.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(donor,0,0,out.width,out.height);
 const frame=ctx.getImageData(0,0,out.width,out.height),rgba=frame.data;
 const chest=joints.neck[1]+65,near=Math.min(joints.leftShoulder[0],joints.rightShoulder[0]);
 const far=Math.max(joints.leftShoulder[0],joints.rightShoulder[0]);
 const side=material.angle==='side';
 for(let y=0;y<out.height;y++){
  const bodyY=box[1]+y*box[3]/out.height;
  for(let x=0;x<out.width;x++){
   const i=4*(y*out.width+x);
   if(!rgba[i+3])continue;
   const bodyX=box[0]+x*box[2]/out.width;
   const arm=bodyY>chest||(!side&&(bodyX<near+10||bodyX>far-10));
   const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
   if(!arm||r-g<8||r-b<14||g<b*.91)rgba[i+3]=0;
  }
 }
 ctx.putImageData(frame,0,0);ctx.drawImage(image,0,0);
 return {...material,image:out};
}
export async function standingLayer(item,angle,limbs=false){
 const garment=await studioMaterial(item,angle);
 if(!garment?.file)return null;
 // The cloth-only mattes for these photos omit a rectangle formerly
 // occupied by long hair. The registered photo retains the continuous
 // shoulders and fabric, with a feathered transition at the nape.
 if(!garment.uploaded&&openNeckPhotos.has(item.id)){
  if(!layers.has(garment))layers.set(garment,loadBitmap('/room/'+garment.file)
   .then(image=>({...garment,image})).catch(e=>{layers.delete(garment);throw e;}));
  return layers.get(garment);
 }
 if(!limbs)return garment;
 if(!layers.has(garment))layers.set(garment,withLimbs(garment).catch(e=>{layers.delete(garment);throw e;}));
 return layers.get(garment);
}
