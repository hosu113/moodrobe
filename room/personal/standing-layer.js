import {loadBitmap,surface} from '../photo-cutout.js';
import {studioMaterial} from './worn-materials.js';

const layers=new WeakMap();
const openNeckPhotos=new Set(['f05','f06','ww02']);
// These cloth-only profile patches reconstruct fabric behind the near arm.
const armRepairs=new Set(['g01','g11','g14','f04','f05','f06']);

async function restoreProfileArm(ctx,material,donor,id){
 const [x,y,w,h]=material.repair;
 ctx.clearRect(x,y,w,h);
 ctx.drawImage(donor,x,y,w,h,x,y,w,h);
 if(!material.uploaded)return;
 // The repaired cloth fills the space behind the near arm. Use the
 // pre-repair garment matte to put the new fabric only where it is visible.
 const mask=await loadBitmap('/room/personal/worn/'+id+'.webp');
 const [mx,my,mw,mh]=material.matte;
 const patch=surface(w,h),part=patch.getContext('2d');
 part.drawImage(material.image,x,y,w,h,0,0,w,h);
 part.globalCompositeOperation='destination-in';
 const sx=mw/material.image.width,sy=mh/material.image.height;
 part.drawImage(mask,mx+x*sx,my+y*sy,w*sx,h*sy,0,0,w,h);
 ctx.drawImage(patch,x,y);
}

// Each registered cloth matte follows its own neckline. The photographed
// limbs are separate from the shirt or jacket and sit behind its cuffs.
async function withLimbs(material,itemId){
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
 const shape=material.templateId||itemId;
 if(side&&material.repair&&armRepairs.has(shape))await restoreProfileArm(ctx,material,donor,shape);
 return {...material,image:out};
}
// These three studio photos retain some of the donor's neck above the
// fabric. Keep the shoulders, but let the registered throat show through.
function openCollar(garment,image,id,angle){
 if(angle==='front')return {...garment,image};
 const [x,y,w,h]=garment.box,canvas=surface(image.width,image.height);
 const g=canvas.getContext('2d');
 g.scale(canvas.width/w,canvas.height/h);g.translate(-x,-y);
 const low=id==='f06';
 g.beginPath();g.moveTo(0,200);
 if(angle==='side'){
  g.lineTo(176,217);g.lineTo(243,290);g.lineTo(258,low?287:286);
  if(low)g.bezierCurveTo(280,273,304,247,350,280);
  else{
   g.bezierCurveTo(280,274,302,258,327,270);
   g.bezierCurveTo(339,276,342,276,362,282);
  }
 }else{
  const level=low?247:id==='ww02'?264:257;
  g.lineTo(205,low?241:249);g.bezierCurveTo(232,level+3,330,level+3,357,low?241:249);
 }
 g.lineTo(560,angle==='side'?310:200);g.lineTo(560,1000);g.lineTo(0,1000);g.closePath();g.clip();
 g.drawImage(image,x,y,w,h);
 return {...garment,image:canvas};
}
export async function standingLayer(item,angle,limbs=false){
 const garment=await studioMaterial(item,angle);
 if(!garment?.file)return null;
 // The cloth-only mattes for these photos omit a rectangle formerly
 // occupied by long hair. The registered photo retains the continuous
 // shoulders and fabric, with a feathered transition at the nape.
 if(!garment.uploaded&&openNeckPhotos.has(item.id)){
  if(!layers.has(garment))layers.set(garment,loadBitmap('/room/'+garment.file)
   .then(image=>openCollar(garment,image,item.id,angle)).catch(e=>{layers.delete(garment);throw e;}));
  return layers.get(garment);
 }
 if(!limbs)return garment;
 if(!layers.has(garment))layers.set(garment,withLimbs(garment,item.id).catch(e=>{layers.delete(garment);throw e;}));
 return layers.get(garment);
}
