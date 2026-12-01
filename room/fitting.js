import {personalReference,sampleReference} from './portrait.js';
import {findPreset,normalizeSrc,basePhoto,hairChoices,defaultProfile} from './common.js';
import {cached,loadBitmap,surface} from './photo-cutout.js';
import {preparePortrait,screenVotes} from './portrait-matte.js';
const sizes=['height','weight','build','gender','skin','hair'];
export const stockModel = profile => (!profile.modelId || profile.modelId==='sample') && sizes.every(k=>String(profile[k])===String(k==='gender'?profile.gender:k==='hair'?hairChoices(profile.gender)[0]:defaultProfile[k]));
export function photoKey(items,profile){
 return [profile.modelId||'sample',...sizes.map(k=>profile[k]),...items.map(i=>i.id+'@'+(i.revision||0)).sort()].join('|');
}
// A garment selection can be shared between profiles, but a fitted photo cannot.
export function selectedFitViews(items,profile,photos,archiveKey,snapshot){
 const key=photoKey(items,profile),prefix=photoKey([],profile)+'|';
 const current=photos[key],archived=archiveKey?.startsWith(prefix)?photos[archiveKey]:null;
 const matchingSnapshot=snapshot?.profile&&photoKey([],snapshot.profile)+'|'===prefix&&
  (!snapshot.archiveKey||snapshot.archiveKey.startsWith(prefix))?snapshot.photos:null;
 return Object.fromEntries(['front','side','back'].map(a=>[a,
  normalizeSrc(current?.[a])||normalizeSrc(archived?.[a])||normalizeSrc(matchingSnapshot?.[a])]));
}
export function getViews(items,state){
 const key=photoKey(items,state.profile), cached=state.photos[key]||{};
 const personal=personalModel(state.profile);
 const preset=(!personal||items.every(i=>!Number(i.revision)))&&findPreset(items.map(i=>i.id));
 const eligible=preset&&(preset.gender||'남성')===state.profile.gender;
 const showHair=eligible&&(preset.gender==='여성'||['campus','field','tailored','m-talk','m-family','m-guest'].includes(preset.key))&&state.profile.hair===hairChoices(state.profile.gender)[1];
 const folder=showHair?'/room/hair/':'/room/looks/';
 return Object.fromEntries(['front','side','back'].map(v=>{
  if(normalizeSrc(cached[v]))return [v,cached[v]];
  const reference=eligible&&(!personal||personalReference(state.profile,v,state));
  return [v,reference?folder+preset.key+'/'+v+'.webp':''];
 }));
}
const loadImage=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('사진을 읽을 수 없어요.'));i.src=src;});
export async function imageUpload(file,maxEdge=1200,{lossless=false}={}){
 if(!file||file.size===0||file.size>15*1024*1024||!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('15MB 이하의 JPG, PNG 또는 WebP 사진을 선택해 주세요.');
 const url=URL.createObjectURL(file);
 try{
  const img=await loadImage(url),ratio=Math.min(1,maxEdge/Math.max(img.width,img.height));
  const c=surface(Math.max(1,Math.round(img.width*ratio)),Math.max(1,Math.round(img.height*ratio)));
  const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,c.width,c.height);
  return lossless?c.toDataURL('image/png'):c.toDataURL('image/webp',.88);
 }finally{URL.revokeObjectURL(url)}
}
export const personalModel = profile => Boolean(profile.modelId && profile.modelId !== 'sample');
export function modelPhoto(profile, models) {
 if (!personalModel(profile)) return basePhoto(profile);
 const model = models.find(m => m.id === profile.modelId);
 return normalizeSrc(model?.views?.front) || normalizeSrc(model?.img);
}
const appearanceFields = ['height','weight','build','skin','hair'];
export const appearanceOf = profile => Object.fromEntries(appearanceFields.map(k => [k,profile[k]]));
export function personalAdjustments(profile, model) {
 const baseline = model?.originalSettings || {...defaultProfile,hair:hairChoices(profile.gender)[0]};
 return Object.fromEntries(appearanceFields.filter(k => String(profile[k]) !== String(baseline[k])).map(k => [k,profile[k]]));
}
export async function fitRefs(items,state,focusId){
 const src=modelPhoto(state.profile,state.models);
 if(!src)throw Error('등록한 전신 사진을 찾을 수 없어요. 나에서 피팅 모델을 다시 선택해 주세요.');
 const refs=[{kind:'model',src}];
 const ordered=focusId?[...items.filter(i=>i.id===focusId),...items.filter(i=>i.id!==focusId)]:items;
 const groups=ordered.map(item=>{
  const photos=(item.photos||[]).filter(p=>normalizeSrc(p.src));
  if(!photos.length&&normalizeSrc(item.img))photos.push({role:'정면',src:item.img});
  if(!photos.length)throw Error(item.name+'의 상품 사진을 다시 등록해 주세요.');
  const front=photos.find(p=>p.role==='정면')||photos.find(p=>p.id===item.coverId)||photos[0];
  return [front,...photos.filter(p=>p!==front)].map(p=>({kind:'item',name:item.name,cat:item.cat,role:p.role||'디테일',focus:item.id===focusId,src:p.src}));
 });
 for(let j=0;j<8;j++)for(const g of groups){if(g[j]&&refs.length<16)refs.push(g[j]);}
 return refs;
}
async function refJpeg(src,votes){
 const im=await loadImage(src),c=document.createElement('canvas'),r=Math.min(1,1152/Math.max(im.width,im.height));
 c.width=Math.max(1,Math.round(r*im.width));c.height=Math.max(1,Math.round(r*im.height));const ctx=c.getContext('2d');ctx.fillStyle='#e3e1da';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
 if(votes){
  const sample=surface(32,32).getContext('2d',{willReadFrequently:true});sample.drawImage(im,0,0,32,32);
  const counts=screenVotes(sample.getImageData(0,0,32,32));
  votes.green+=counts.green;votes.magenta+=counts.magenta;
 }
 return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('참고 사진을 만들 수 없어요.')),'image/jpeg',.87));
}
const poseGuides=new Map();
function poseGuide(profile){
 const views=Object.fromEntries(['front','side','back'].map(angle=>[angle,sampleReference(profile,angle)]));
 return cached(poseGuides,JSON.stringify(views),()=>poseSheet(views),4);
}
async function poseSheet(views){
  const sheet=surface(1536,1024),ctx=sheet.getContext('2d');
  ctx.fillStyle='#e3e1da';ctx.fillRect(0,0,sheet.width,sheet.height);
  const images=await Promise.all(['front','side','back'].map(a=>loadBitmap(views[a])));
  images.forEach((im,i)=>{
   const scale=Math.min(512/im.width,1024/im.height),w=im.width*scale,h=im.height*scale;
   ctx.drawImage(im,i*512+(512-w)/2,(1024-h)/2,w,h);
  });
  return new Promise((resolve,reject)=>sheet.toBlob(blob=>blob?resolve(blob):reject(Error('기본 착장 포즈를 읽을 수 없어요.')),'image/jpeg',.90));
}
export async function requestFitSheet(items,state,signal,focusId,comparisonPose){
 const form=new FormData(),[model,...garments]=await fitRefs(items,state,focusId);
 // All garment fronts precede detail shots. Reserve one of the 16 inputs for the pose guide.
 const refs=[model,{kind:'pose'},...garments.slice(0,14)],votes={green:0,magenta:0};
 form.set('references',JSON.stringify(refs.map(({src,...meta})=>meta)));form.set('views','triptych');
 if(comparisonPose)form.set('comparison','true');
 const personal=personalModel(state.profile);
 if(personal)form.set('identity','personal');
 const attributes=personal?personalAdjustments(state.profile,state.models.find(m=>m.id===state.profile.modelId)):Object.fromEntries(sizes.map(k=>[k,state.profile[k]]));
 form.set('profile',JSON.stringify(attributes));
 for(const ref of refs){
  const photo=ref.kind==='pose'?(comparisonPose?await poseSheet(comparisonPose):await poseGuide(state.profile)):await refJpeg(ref.src,ref.kind==='item'?votes:null);
  form.append('photo',photo,'ref.jpg');
 }
 const screen=votes.green<votes.magenta?'green':'magenta';form.set('screen',screen);
 const res=await fetch('/api/try-on',{method:'POST',body:form,signal});const data=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(data.error||'착장 사진을 만들 수 없어요. 다시 시도해 주세요.');
 if(!normalizeSrc(data.photo))throw Error('착장 사진을 받지 못했어요.');
 return {photo:data.photo,screen};
}
export async function splitFitSheet({photo:sheet,screen}){
 const im=await loadImage(sheet);if(im.width<=im.height)throw Error('세 방향 사진의 비율을 확인할 수 없어요.');
 return Object.fromEntries(['front','side','back'].map((angle,j)=>{
  const x=Math.round(j*im.width/3),w=Math.round((j+1)*im.width/3)-x,c=surface(w,im.height);
  c.getContext('2d').drawImage(im,x,0,w,im.height,0,0,w,im.height);
  const photo=preparePortrait(c,screen);
  if(!photo)throw Error('착장 사진에서 모델과 배경을 구분하지 못했어요.');
  return [angle,photo];
 }));
}
export async function referenceSheet(items,state){
 const refs=await fitRefs(items,state),cols=Math.min(4,refs.length),c=document.createElement('canvas');c.width=cols*280;c.height=100+Math.ceil(refs.length/cols)*335;
 const x=c.getContext('2d');x.fillStyle='#f5f2ec';x.fillRect(0,0,c.width,c.height);x.fillStyle='#191a19';x.font='bold 23px sans-serif';x.fillText('착장 참고 사진',17,35);x.font='15px sans-serif';x.fillText('같은 사람이 선택한 옷을 입은 앞·옆·뒤 전신 사진을 만들어 주세요.',17,70);
 for(const [n,ref] of refs.entries()){const im=await loadImage(ref.src),left=n%cols*280,y=100+Math.floor(n/cols)*335,k=Math.min(260/im.width,288/im.height);x.drawImage(im,left+(280-im.width*k)/2,y+(288-im.height*k)/2,im.width*k,im.height*k);x.fillText(n?ref.name+' · '+ref.role:'모델',left+9,y+317);}
 const a=document.createElement('a');a.href=c.toDataURL('image/jpeg',.9);a.download='착장_참고사진.jpg';a.click();
}
