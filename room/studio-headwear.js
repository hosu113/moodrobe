import {clearBrows,hatBox,photographedHatPart,wearHat} from './headwear.js';
import {loadBitmap,surface} from './photo-cutout.js';

// Landmarks are in each cropped studio head photograph. The side pairs
// identify the visible pupil and nose tip; front pairs are the two pupils.
const eyesAndNose={
 'models-male-default-head':[[50,100],[101,100]],
 'models-male-alternate-head':[[48,84],[97,84]],
 'models-female-default-head':[[72,112],[124,112]],
 'models-female-alternate-head':[[49,113],[100,113]],
 'models-male-fit-side-head':[[33,106],[4,137]],
 'hair-campus-side-head':[[96,63],[78,84]],
 'models-female-fit-side-head':[[29,109],[2,138]],
 'hair-w-summer-side-head':[[20,80],[2,103]]
};
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function studioHatBox(head,part,angle,cap,worn){
 const [cx,brow,width,depth]=head.hatMount,[left,top]=head.box;
 const points=eyesAndNose[head.file.replace('-stocky-','-')]?.map(([x,y])=>({x:left+x,y:top+y}));
 if(!points||angle==='back')return hatBox(part,head.hatMount);
 const scalp=brow-depth*.48;
 if(angle==='side'&&cap){
  const [eye,nose]=points,rear=cx+width*.51;
  const tip=clamp(eye.x-width*.32,nose.x-width*.19,nose.x-width*.115);
  const span=rear-tip;
  const h=worn?clamp(span*part.aspect,depth*.53,depth*.71):depth*.55;
  const y=clamp(eye.y-h*(worn?.79:.81),scalp-depth*.035,scalp+depth*.035);
  if(part.brimShadow){
   // Keep the crown on the scalp. Fit the brim and its shadow above the
   // eyebrow by adjusting the crown depth rather than lifting the whole cap.
   const top=scalp-depth*.03,clearEye={x:eye.x,y:eye.y-h*part.brimShadow};
   const [,cleared]=clearBrows([tip,top,span,h],part.hem,[clearEye],depth);
   const room=eye.y-depth*.075-top;
   return [tip,top,span,h*room/(room+top-cleared)];
  }
  return clearBrows([tip,y,span,h],part.hem,[eye],depth);
 }
 const span=width*(cap?1.035:1.025);
 let h=depth*(angle==='side'?.62:.58);
 if(cap)h=worn?span*63/96:depth*.50;
 const box=[cx-span/2,scalp-depth*(cap?.015:.032),span,h];
 return clearBrows(box,part.hem,angle==='side'?[points[0]]:points,depth);
}

// The product profile shows the bill edge-on. The older oblique photograph
// is needed only to locate pixels from that bill in an existing saved fit.
const wornViews=new Map();
export function wornCapView(angle,revision){
 const name=angle==='side'&&revision!==2?'fitted-hat-g25-side':'worn-ballcap-'+angle;
 if(!wornViews.has(name)){
  const promise=loadBitmap('/room/portraits/'+name+'.webp').then(img=>{
   const photo=surface(img.width,img.height);
   photo.getContext('2d').drawImage(img,0,0);
   return {photo,part:{...photographedHatPart(photo),aspect:img.height/img.width,brimShadow:name==='fitted-hat-g25-side'?.048:0}};
  }).catch(error=>{wornViews.delete(name);throw error;});
  wornViews.set(name,promise);
 }
 return wornViews.get(name);
}

const heads=new WeakMap();
function hairMask(image){
 if(heads.has(image))return heads.get(image);
 const mask=surface(image.width,image.height),ctx=mask.getContext('2d');
 ctx.drawImage(image,0,0);
 const pixels=ctx.getImageData(0,0,mask.width,mask.height);
 for(let i=3;i<pixels.data.length;i+=4)if(pixels.data[i])pixels.data[i]=255;
 ctx.putImageData(pixels,0,0);heads.set(image,mask);return mask;
}
export function wearStudioHat(ctx,head,image,part,box,angle,cap){
 const [x,y,w,h]=box,[hx,hy,hw,hh]=head.box,[,,width,depth]=head.hatMount;
 // Tuck hair above the crown and gently taper the sides into the band.
 // Below the band the original fringe, ears and long hair remain visible.
 ctx.save();ctx.beginPath();ctx.moveTo(hx-width,hy-depth);ctx.lineTo(hx+hw+width,hy-depth);
 const right=x+w,left=x;
 const leftBand=y+part.hem[1]*h,rightBand=y+part.hem.at(-2)*h;
 ctx.lineTo(hx+hw+width,rightBand+depth*.17);
 ctx.quadraticCurveTo(right,rightBand+depth*.12,right,rightBand);
 for(let i=part.crown.length-1;i>=0;i--){
  const [u,v]=part.crown[i];ctx.lineTo(x+u*w,y+v*h+.65);
 }
 ctx.lineTo(left,leftBand);ctx.quadraticCurveTo(left,leftBand+depth*.12,hx-width,leftBand+depth*.17);
 ctx.closePath();ctx.clip();ctx.globalCompositeOperation='destination-out';
 ctx.drawImage(hairMask(head.image),hx,hy,hw,hh);ctx.restore();
 wearHat(ctx,image,part,box,angle,cap);
}

export const studioHatRevision=(hat,angle)=>hat.id==='g25'&&angle==='side'?3:2;
export function isStudioHat(item){
 if(!['g25','g26'].includes(item.id))return false;
 const base='/room/closet/'+item.id;
 const stock=src=>!src||[base+'.webp',base+'-detail.webp',item.id+'.webp',item.id+'-detail.webp'].includes(src);
 return stock(item.img)&&(item.photos||[]).every(photo=>stock(photo.src));
}
