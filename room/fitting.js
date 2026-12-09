import {requestGeneration} from './generation.js';
import {hoodState} from './garment.js';
import {personalReference,selectedWearer,registeredFitPhoto} from './portrait.js';
import {findPreset,normalizeSrc,basePhoto,hairChoices,defaultProfile,viewNames} from './common.js';
import {loadBitmap,surface} from './photo-cutout.js';
import {clearPortraitBackground,framePortrait,screenVotes} from './portrait-matte.js';
import {registeredFigure} from './personal-body.js';
import {isBallCap} from './personal/cap-textures.js';
import {isStudioHat,studioHatRevision} from './studio-headwear.js';
const sizes=['height','weight','build','gender','skin','hair'];
import {isKnitHat} from './headwear.js';
export const registeredSideRevision=6;
export const stockModel = profile => (!profile.modelId || profile.modelId==='sample') && sizes.every(k=>String(profile[k])===String(k==='gender'?profile.gender:k==='hair'?hairChoices(profile.gender)[0]:defaultProfile[k]));
export function photoKey(items,profile){
 const wearer=(profile.modelId||'sample')+(personalModel(profile)&&profile.modelRevision?'~photo='+profile.modelRevision:'');
 // Keep the fifth swatch's storage key stable so previously saved fitting photos still resolve.
 const keyValue=k=>k==='skin'&&profile.skin==='#5a3d2b'?'#d9d5cc':profile[k];
 return [wearer,...sizes.map(keyValue),...items.map(i=>i.id+'@'+(i.revision||0)).sort()].join('|');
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
export function fittedStudio(items,profile,state,src,angle,archiveKey,snapshot){
 const owner=photoKey([],profile)+'|';
 const records=[state.photos[photoKey(items,profile)]];
 if(archiveKey?.startsWith(owner))records.push(state.photos[archiveKey]);
 if(snapshot?.profile&&photoKey([],snapshot.profile)+'|'===owner&&(!snapshot.archiveKey||snapshot.archiveKey.startsWith(owner)))records.push(snapshot.photos);
 const originalPhoto=Boolean(src)&&records.some(r=>r?.[angle]===src&&
  (['pose','full-body','wearer-edit','wearer-aligned','registered-body','registered-photo','legacy'].includes(r.origins?.[angle])||(!r.origins?.[angle]&&r.aiFit)));
 const wearerEdited=Boolean(src)&&records.some(r=>r?.[angle]===src&&['wearer-edit','wearer-aligned','registered-body','registered-photo'].includes(r.origins?.[angle]));
 // Old v69 renders have already discarded the unwarped panel. Rebuild a
 // direction from the registered wearer and the same items when available.
 const rebuildView=angle!=='front'&&personalModel(profile)&&Boolean(src)&&
  records.some(r=>r?.[angle]===src&&r.origins?.[angle]==='wearer-edit')&&
  Boolean(personalReference(profile,angle,state))&&
  ['상의','하의','신발'].every(cat=>items.some(i=>i.cat===cat));
 const aligned=records.find(r=>r?.[angle]===src&&['wearer-aligned','wearer-edit'].includes(r?.origins?.[angle]));
 const sideRevision=Number(aligned?.registeredSideFit)||0;
 const wearer=state.models?.find(m=>m.id===profile.modelId&&m.views?.side);
 const neededSideRevision=wearer&&wearer.registration?.version!==1?registeredSideRevision:items.some(isKnitHat)?5:3;
 const refreshSide=Boolean(angle==='side'&&aligned&&sideRevision<neededSideRevision&&wearer);
 const refreshCap=Boolean(aligned&&!aligned.capFit?.[angle]&&personalModel(profile)&&angle!=='back'&&items.some(isBallCap)&&personalReference(profile,angle,state));
 const studioHat=aligned?.origins[angle]==='wearer-aligned'&&!personalModel(profile)&&items.find(isStudioHat);
 const studioHatFrom=aligned?.capFit?.[angle]||0;
 const refreshStudioHat=studioHat&&studioHatFrom<studioHatRevision(studioHat,angle)&&studioHat;
 const personalHat=personalModel(profile)&&aligned?.origins[angle]==='wearer-aligned'&&studioHatFrom<2&&
  angle!=='side'&&personalReference(profile,angle,state)&&items.find(i=>isBallCap(i)||angle==='back'&&isKnitHat(i));
 // Old front caps without fit metadata use their original alignment migration.
 const refreshPersonalHat=personalHat&&(angle==='back'||studioHatFrom>0)&&personalHat;
 return {fittedView:true,originalPhoto,wearerEdited,rebuildView,refreshSide,sideRevision,refreshCap,refreshStudioHat,studioHatFrom,refreshPersonalHat,items};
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
export function fitRefs(items,state,focusId,{pose=false}={}){
 const src=modelPhoto(state.profile,state.models);
 if(!src)throw Error('등록한 전신 사진을 찾을 수 없어요. 나에서 피팅 모델을 다시 선택해 주세요.');
 const refs=[{kind:'model',role:'front',src}];
 if(personalModel(state.profile)){
  const model=state.models.find(m=>m.id===state.profile.modelId);
  for(const role of ['side','back']){
   const src=normalizeSrc(model.views?.[role]);
   if(src)refs.push({kind:'model',role,src});
  }
 }
 if(pose)refs.push({kind:'pose'});
 const focused=new Set(Array.isArray(focusId)?focusId:[focusId]);
 const ordered=[...items.filter(i=>focused.has(i.id)),...items.filter(i=>!focused.has(i.id))];
 const groups=ordered.map(item=>{
  const photos=(item.photos||[]).filter(p=>normalizeSrc(p.src));
  if(!photos.length&&normalizeSrc(item.img))photos.push({role:'정면',src:item.img});
  if(!photos.length)throw Error(item.name+'의 상품 사진을 다시 등록해 주세요.');
  const front=photos.find(p=>p.role==='정면')||photos.find(p=>p.id===item.coverId)||photos[0];
  return [front,...photos.filter(p=>p!==front)].map(p=>({kind:'item',name:item.name,cat:item.cat,hooded:hoodState(item),role:p.role||'디테일',focus:focused.has(item.id),src:p.src}));
 });
 const products=groups.map(group=>group[0]);
 const hat=groups.find(group=>group[0].cat==='모자')||[];
 for(const role of ['정면','옆면','뒷면']){
  const view=hat.find(p=>p.role===role);
  if(view&&!products.includes(view))products.push(view);
 }
 // A rear or side reference can reveal a lowered hood hidden in the front photo.
 for(const group of groups){
  if(!['아우터','상의'].includes(group[0].cat)||group[0].hooded===false)continue;
  for(const role of ['뒷면','옆면']){
   const view=group.find(p=>p.role===role);
   if(view&&!products.includes(view))products.push(view);
  }
 }
 for(let j=1;j<Math.max(0,...groups.map(g=>g.length));j++){
  for(const group of groups)if(group[j]&&!products.includes(group[j]))products.push(group[j]);
 }
 return [...refs,...products].slice(0,16);
}
async function refJpeg(src,votes,crop,showPrint=false,maximum=1152){
 const im=await loadImage(src),c=document.createElement('canvas');
 const {x,y,width,height}=crop||{x:0,y:0,width:im.width,height:im.height};
 const r=Math.min(1,maximum/Math.max(width,height));
 const wholeWidth=Math.max(1,Math.round(r*width));
 c.height=Math.max(1,Math.round(r*height));c.width=wholeWidth*(showPrint?2:1);
 const ctx=c.getContext('2d');ctx.fillStyle='#e3e1da';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,x,y,width,height,0,0,wholeWidth,c.height);
 if(showPrint){
  const closeUp=width>=height,detailW=width*(closeUp?.94:.78),detailH=height*(closeUp?.72:.56);
  const scale=Math.min(wholeWidth/detailW,c.height/detailH),dw=detailW*scale,dh=detailH*scale;
  ctx.drawImage(im,x+(width-detailW)/2,y+height*(closeUp?.19:.15),detailW,detailH,
   wholeWidth+(wholeWidth-dw)/2,(c.height-dh)/2,dw,dh);
 }
 if(votes){
  const sample=surface(32,32).getContext('2d',{willReadFrequently:true});sample.drawImage(im,0,0,32,32);
  const counts=screenVotes(sample.getImageData(0,0,32,32));
  votes.green+=counts.green;votes.magenta+=counts.magenta;
 }
 return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('참고 사진을 만들 수 없어요.')),'image/jpeg',.87));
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
// Preserve all user photos, headwear and hood construction views. A stock
// accessory's detail image need not duplicate its product shot in the request.
export function fittingInputs(refs){
 const seen=new Map();
 return refs.filter(ref=>{
  if(ref.kind!=='item')return true;
  if(!seen.has(ref.cat))seen.set(ref.cat,new Set());
  const used=seen.get(ref.cat);
  if(used.has(ref.src))return false;
  if(used.size&&!ref.focus&&ref.src.startsWith('/room/closet/')&&ref.cat!=='모자'&&
     (ref.role==='디테일'||(ref.cat==='하의'&&ref.role!=='뒷면')))return false;
  used.add(ref.src);return true;
 }).slice(0,15);
}
async function prepareInputs(refs,wearer,comparisonPose,printCovers,votes){
 const photos=new Array(refs.length);
 let next=0;
 async function encode(){
  while(next<refs.length){
   const i=next++,ref=refs[i];
   const hasFigure=ref.kind==='model'&&(wearer?.figures?.[ref.role]||wearer?.subjectBoxes?.[ref.role]);
   const crop=hasFigure?(await registeredFigure(wearer,ref.role)).crop:null;
   if(ref.kind==='item'&&printCovers.has(ref.src))ref.printBoard=true;
   const supporting=ref.kind==='item'&&!ref.focus&&!ref.printBoard&&ref.cat!=='모자';
   photos[i]=ref.kind==='pose'?await poseSheet(comparisonPose):
    await refJpeg(ref.src,ref.kind==='item'?votes:null,crop,ref.printBoard,supporting?768:1152);
  }
 }
 await Promise.all([encode(),encode(),encode()]);
 return photos;
}
export async function requestFitSheet(items,state,signal,focusId,comparisonPose,onPhase){
 const personal=personalModel(state.profile);
 // Each selected item already has product references. A comparison picture
 // can contain a different wearer and is unnecessary for a registered body.
 if(personal)comparisonPose=null;
 const form=new FormData(),refs=fittingInputs(fitRefs(items,state,focusId,{pose:!!comparisonPose})),votes={green:0,magenta:0};
 form.set('views','triptych');
 if(state.fastFit===true)form.set('speed','fast');
 if(comparisonPose)form.set('comparison','true');
 if(personal)form.set('identity','personal');
 const wearer=personal&&state.models.find(m=>m.id===state.profile.modelId);
 const attributes=personal?personalAdjustments(state.profile,wearer):Object.fromEntries(sizes.map(k=>[k,state.profile[k]]));
 form.set('profile',JSON.stringify(attributes));
 const {printReferences}=await import('./garment-print.js');
 const printCovers=new Set(printReferences(items,state).map(item=>item.src));
 const angles=['front','side','back'];
 const [photos,wearers,{wearerSheet}]=await Promise.all([
  prepareInputs(refs,wearer,comparisonPose,printCovers,votes),
  Promise.all(angles.map(angle=>selectedWearer(state.profile,state,angle))),
  import('./personal/wearer-edit.js')
 ]);
 const people=Object.fromEntries(angles.map((angle,i)=>[angle,wearers[i]]).filter(([,p])=>p));
 if(!people.front)throw Error('선택한 모델의 정면 전신 사진을 등록해 주세요.');
 const screen=votes.green<votes.magenta?'green':'magenta';form.set('screen',screen);
 const base=await wearerSheet(people,items.some(i=>i.cat==='모자'),screen,personal);
 form.set('references',JSON.stringify([{kind:'wearer-sheet',angles:base.angles},...refs.map(({src,...meta})=>meta)]));
 form.append('photo',base.image,'wearer.png');form.set('mask',base.mask,'protected.png');
 for(const photo of photos)form.append('photo',photo,'ref.jpg');
 const res=await requestGeneration('/api/try-on',form,signal,onPhase);const data=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(data.error||'착장 사진을 만들 수 없어요. 다시 시도해 주세요.');
 if(!normalizeSrc(data.photo))throw Error('착장 사진을 받지 못했어요.');
 return {photo:data.photo,screen,origin:personal?'registered-body':'wearer-edit'};
}
function invalidFit(message){
 return Object.assign(new Error(message),{code:'INVALID_FIT_OUTPUT'});
}
export function splitModelPortrait(sheet,eyeReference,onlyAngles){
 return splitFitSheet({photo:sheet,screen:'magenta',origin:'model-registration',eyeReference,onlyAngles});
}
function completePanel(canvas){
 const w=canvas.width,h=canvas.height,data=canvas.getContext('2d').getImageData(0,0,w,h).data;
 let top=h,bottom=-1,left=w,right=-1;
 for(let y=0;y<h;y++){
  let count=0;
  for(let x=0;x<w;x++){
   if(data[(y*w+x)*4+3]<128)continue;
   count++;left=Math.min(left,x);right=Math.max(right,x);
  }
  if(count>=Math.max(3,w*.015)){top=Math.min(top,y);bottom=y;}
 }
 return top>=1&&bottom<h-1&&bottom-top>h*.55&&left>=1&&right<w-1&&right-left>w*.12;
}
export async function splitFitSheet({photo:sheet,screen,origin,eyeReference,onlyAngles},state,items,limits={}){
 const im=await loadImage(sheet),registration=origin==='model-registration';
 // Registration has its own approval flow. Only outfit sheets can enter manual review.
 const warn=(angle,message)=>{
  if(registration||!limits.issues)throw invalidFit(message);
  limits.issues.push({angle,message});
 };
 if(im.width<=im.height)warn(null,'세 방향 사진의 비율을 확인해 주세요.');
 if(registration&&Math.abs(im.width/im.height-1.5)>.06)throw invalidFit('세 방향이 한 장에 담긴 전신 이미지를 받지 못했어요. 다시 생성해 주세요.');
 const views={};
 for(const [j,angle] of ['front','side','back'].entries()){
  if(j===1&&!registration&&views.front)limits.onFront?.(views.front);
  if(registration&&onlyAngles&&!onlyAngles.includes(angle))continue;
  const x=Math.round(j*im.width/3),w=Math.round((j+1)*im.width/3)-x,c=surface(w,im.height);
  c.getContext('2d').drawImage(im,x,0,w,im.height,0,0,w,im.height);
  if(!clearPortraitBackground(c,screen))warn(angle,'배경과 옷의 경계를 확인해 주세요.');
  if(registration&&!completePanel(c))throw invalidFit(viewNames[angle]+' 방향의 전신이 화면 안에 들어오지 않았어요. 다시 생성해 주세요.');
  if(registration&&angle!=='side'){
   const {centerRegistrationPose}=await import('./personal/full-person.js');
   await centerRegistrationPose(c,angle);
  }
  if(registration&&angle==='front'&&eyeReference){
   const {restorePortraitEyes}=await import('./personal/registration-eyes.js');
   await restorePortraitEyes(c,eyeReference);
  }
  let headBottom,realign;
  if(origin==='registered-body'){
   const person=await selectedWearer(state.profile,state,angle);
   if(!person&&angle==='front')throw Error('피팅에 사용한 모델 전신 사진을 다시 확인해 주세요.');
   if(person){
    const {preserveRegisteredFace,protectedHeadBottom,matchesWearer,restoreProtectedPixels}=await import('./personal/wearer-edit.js');
    const hat=items.some(i=>i.cat==='모자');
    if(angle==='front')headBottom=protectedHeadBottom(person,w,im.height);
    if(!preserveRegisteredFace(c,person,angle,hat)){
     const aligned=matchesWearer(c,person,angle,hat,true);
     warn(angle,aligned?'손발 위치와 자세를 확인해 주세요.':'얼굴과 목선이 원본과 자연스럽게 이어지는지 확인해 주세요.');
     // A shifted head needs the photographed outline and jaw alignment.
     // For a hand/foot warning keep the original edit grid instead.
     if(aligned)restoreProtectedPixels(c,person,angle,hat);
     else realign=()=>restoreProtectedPixels(c,person,angle,hat);
    }
   }
  }
  const photo=framePortrait(c,origin==='registered-body',headBottom===undefined?null:(scale,y)=>{
   limits.printTop=Math.ceil(y+headBottom*scale);
  });
  if(!photo)warn(angle,'전신과 배경이 잘 구분되는지 확인해 주세요.');
  if(realign||origin==='wearer-edit'){
   try{
    views[angle]=await registeredFitPhoto(photo||c.toDataURL('image/png'),state.profile,angle,state,items);
    if(realign&&angle==='front')limits.skipPrint=true;
    continue;
   }catch{
    warn(angle,'원본과 위치가 달라 얼굴과 마스크 경계를 확인해 주세요.');
    realign?.();
   }
  }
  views[angle]=realign||!photo?c.toDataURL('image/png'):photo;
 }
 return views;
}
export async function referenceSheet(items,state){
 const refs=await fitRefs(items,state),cols=Math.min(4,refs.length),c=document.createElement('canvas');c.width=cols*280;c.height=100+Math.ceil(refs.length/cols)*335;
 const x=c.getContext('2d');x.fillStyle='#f5f2ec';x.fillRect(0,0,c.width,c.height);x.fillStyle='#191a19';x.font='bold 23px sans-serif';x.fillText('착장 참고 사진',17,35);x.font='15px sans-serif';x.fillText('같은 사람이 선택한 옷을 입은 앞·옆·뒤 전신 사진을 만들어 주세요.',17,70);
 for(const [n,ref] of refs.entries()){const im=await loadImage(ref.src),left=n%cols*280,y=100+Math.floor(n/cols)*335,k=Math.min(260/im.width,288/im.height);x.drawImage(im,left+(280-im.width*k)/2,y+(288-im.height*k)/2,im.width*k,im.height*k);x.fillText(ref.kind==='model'?'모델 · '+({front:'정면',side:'옆면',back:'뒷면'})[ref.role]:ref.name+' · '+ref.role,left+9,y+317);}
 const a=document.createElement('a');a.href=c.toDataURL('image/jpeg',.9);a.download='착장_참고사진.jpg';a.click();
}
