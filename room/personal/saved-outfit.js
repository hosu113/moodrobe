import {cached,surface} from '../photo-cutout.js';
import {registerSavedFace,savedBody} from '../saved-neck.js';
import {measure,photographedHead} from './posed-garments.js';
import {neckBase,joinNeck} from './standing-neck.js';

const profiles=new WeakMap();
function anchorFor(person,pose,angle){
 const {face,w,h,raw}=pose;
 let floor=h-1;
 for(;floor>h*.65;floor--){
  let count=0;
  for(let x=0;x<w;x++)if(raw[(floor*w+x)*4+3]>150)count++;
  if(count>3)break;
 }
 const anchor=[face.x+face.w*.5,face.y+face.h-1,floor];
 return {image:person.head,box:[0,0,w,h],anchor,top:face.y};
}

// Move the garment photograph to the upload's coordinate system. The head
// remains at its original size on an integer grid, including a photographed mask.
export async function composePersonalFit(person,src,angle,hat,subject){
 let entry=profiles.get(person);
 if(!entry){entry={pose:measure(person),images:new Map()};profiles.set(person,entry);}
 const key=JSON.stringify([src,angle,hat?.id,hat?.revision,hat?.img]);
 return cached(entry.images,key,async()=>{
  const {pose}=entry,{w,h}=pose;
  const ref=anchorFor(person,pose,angle),[cx,jaw,floor]=ref.anchor;
  const [scan,head]=await Promise.all([subject(src,angle),photographedHead(person,pose,angle,hat)]);
  const registered=registerSavedFace(scan,ref,angle),torso=savedBody(registered,angle);
  const scale=(floor-jaw)/(scan.bottom-registered.jaw);
  if(!Number.isFinite(scale)||scale<=0)throw Error('저장한 착장의 목선과 발끝을 찾을 수 없어요.');
  const pad=Math.ceil(Math.max(0,(registered.cx-scan.left)*scale-cx,cx+(scan.right-registered.cx)*scale-w))+3;
  const canvas=surface(w+2*pad,h),ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';ctx.translate(pad,0);
  const neck=neckBase(person,pose,angle);
  if(neck)ctx.drawImage(neck.canvas,neck.x,neck.y);
  ctx.drawImage(torso.image,cx-registered.cx*scale,jaw-registered.jaw*scale,torso.image.width*scale,torso.image.height*scale);
  joinNeck(ctx,pad,pose,neck);
  // Paint last so neither the generated face nor the edge of its collar
  // can tint the eyes, fringe, mask, ears or chin of the registered head.
  ctx.drawImage(head,0,0);
  return canvas.toDataURL('image/png');
 },8);
}
