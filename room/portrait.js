import {nestedHoods,nestedPhoto} from './personal/nested-hoods.js';
import {hoodState} from './garment.js';
import {registerSavedFace,savedBody} from './saved-neck.js';
import {rearFittingPhoto} from './personal/rear-neckline.js';
import {basePhoto,defaultProfile,escapeHTML,hairChoices,looksFor,normalizeSrc} from './common.js';
import {cached,isolate,loadBitmap,surface} from './photo-cutout.js';
import {cardPortrait,clearOldStudio} from './portrait-matte.js';
import {stylePortrait} from './model-preview.js';
import {studioBody} from './studio-wardrobe.js';
import {photographedHeadwear} from './headwear.js';
import {studioHatBox,wearStudioHat,wornCapView} from './studio-headwear.js';
import {isBallCap} from './personal/cap-textures.js';
import {bodySource,cleanRegistrationPhoto,estimatedProfilePhoto,personalOutfitPhoto,registeredPerson} from './personal-body.js';
import {exampleById} from './style-examples.js';

const W=560,H=1440,folder='/room/portraits/';
const stockBodies=new Map(),subjects=new Map(),finished=new Map(),thumbnails=new Map(),queued=new Map();
let manifest,serial=0;
const index=()=>manifest??=fetch(folder+'index.json').then(r=>{
 if(!r.ok)throw Error('모델 사진을 불러오지 못했어요.');return r.json();
}).catch(e=>{manifest=null;throw e;});
const imageFor=part=>loadBitmap(folder+part.file+'.webp');
function headName(p,angle){
 const gender=p.gender==='여성'?'female':'male';
 if(angle==='front')return 'models__'+basePhoto(p).split('/').pop().replace('.webp','');
 if(p.hair===hairChoices(p.gender)[1])return 'hair__'+(gender==='female'?'w-summer':'campus')+'__'+angle;
 return 'models__'+gender+'-fit-'+angle;
}
export const sampleReference=(p,angle)=>'/room/'+headName(p,angle).replaceAll('__','/')+'.webp';
const samplePeople=new Map();
export async function selectedWearer(profile,state,angle){
 if(profile.modelId&&profile.modelId!=='sample'){
  const model=state.models?.find(m=>m.id===profile.modelId);
  if(!model||!bodySource(model,angle))return null;
  return registeredPerson(model,angle);
 }
 const headKey=headName(profile,angle),src=sampleReference(profile,angle);
 const key=JSON.stringify([src,profile.height,profile.weight,profile.build,profile.skin]);
 return cached(samplePeople,key,async()=>{
  const {extractPerson}=await import('./personal/full-person.js');
  const styled=await stylePortrait(src,profile,src.includes('-stocky-'));
  const source=await loadBitmap(styled),person=await extractPerson(source,{angle});
  // Saved studio fits have a cropped pixel grid. Apply the same head and
  // hat calibration there, accounting for the body styling's side padding.
  person.fitStudioHat=async(ctx,id,revision)=>{
   const assets=await index(),head=assets.heads[headKey],{crop,canvas}=person;
   ctx.save();ctx.scale(canvas.width/crop.width,canvas.height/crop.height);
   ctx.translate((source.width-head.size[0])/2-crop.x,-crop.y);
   try{return await fitHeadwear(ctx,assets,id,angle,{...head,image:await imageFor(head)},null,revision);}
   finally{ctx.restore();}
  };
  return person;
 },6);
}

function geometry(pixels,angle){
 const {data,width:w,height:h}=pixels,rows=[];
 let top=h,bottom=0,left=w,right=-1;
 for(let y=0;y<h;y++){
  let l=w,r=-1;
  for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>85){l=Math.min(l,x);r=x;}
  rows.push({l,r,width:r-l+1});
  if(r-l<2)continue;
  top=Math.min(top,y);bottom=y;left=Math.min(left,l);right=Math.max(right,r);
 }
 const height=bottom-top+1;
 if(height<h*.42||right-left<w*.035)throw Error('얼굴부터 발끝까지 보이는 전신 사진이 필요해요.');
 const from=top+Math.round(height*(angle==='back'?.125:.105)),to=top+Math.round(height*.165);
 let neck=from,best=Infinity;
 for(let y=from;y<=to;y++){
  const range=rows.slice(y-2,y+3),width=range.reduce((s,r)=>s+r.width,0)/range.length;
  if(width>0&&width<best){best=width;neck=y;}
 }
 // Anchor at the lower end of the narrow neck. The first narrow row can
 // still be part of the jaw, especially on a short-haired or shaved model.
 for(let y=neck+1;y<=to;y++)if(rows[y].width>0&&rows[y].width<=best+height*.0025)neck=y;
 const row=rows[neck];
 return {top,bottom,left,right,height,rows,neck,cx:(row.l+row.r)/2,jaw:neck-height*.012};
}
function subject(src,angle){
 return cached(subjects,src+'|'+angle,async()=>{
  const im=await loadBitmap(src),scale=Math.min(1,1440/im.height,1050/im.width);
  const c=surface(Math.round(im.width*scale),Math.round(im.height*scale)),ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(im,0,0,c.width,c.height);
  const px=ctx.getImageData(0,0,c.width,c.height);
  let clear=0;
  for(let k=3;k<px.data.length;k+=4)if(px.data[k]<35)clear++;
  if(clear<c.width*c.height*.05){
   // Keep the decoded skin and fabric pixels in their original coordinate system.
   // A second image encode and resize softens the very features used to align the jaw.
   if(!clearOldStudio(px.data,c.width,c.height,true)){
    const person=isolate(px);
    if(!person)throw Error('전신과 배경을 구분하기 어려운 사진이에요.');
    for(let i=0;i<person.mask.length;i++)if(!person.mask[i])px.data[i*4+3]=0;
   }
   ctx.putImageData(px,0,0);
  }
  return {canvas:c,pixels:px,...geometry(px,angle)};
 },6);
}
export function personalReference(p,angle,state){
 const model=state.models?.find(m=>m.id===p.modelId);
 return normalizeSrc(bodySource(model,angle));
}
let garmentCatalog=new Map();
export function setPortraitCatalog(catalog){garmentCatalog=catalog;}
function personalPieces(ids,state){
 return ids.map(id=>{
  const garment=state.userItems?.find(i=>i.id===id)||state.candidates?.find(i=>i.id===id)||garmentCatalog.get(id)||exampleById(id);
  return garment&&{...garment,...state.edits?.[id]};
 }).filter(Boolean);
}
function stockBody(frame,src,whole=false){
 return cached(stockBodies,whole?src+'|whole':src,async()=>{
  const [photo,collar]=await Promise.all([loadBitmap(frame.photo||src),imageFor(frame)]);
  const c=surface(W,H),ctx=c.getContext('2d');
  const [x,y,w,h]=frame.box,[sx,sy,tx,ty]=frame.transform;
  // Reuse the complete original photograph from below the collar down. Only
  // the compact upper patch removes the photographed head and registers the neck.
  ctx.save();if(!whole){ctx.beginPath();ctx.rect(0,y+h,W,H-y-h);ctx.clip();}
  ctx.setTransform(sx,0,0,sy,tx,ty);ctx.drawImage(photo,0,0);ctx.restore();
  if(!whole)ctx.drawImage(collar,x,y,w,h);return c;
 },5);
}
function position(ctx,piece,at,wide=1){
 const [x,y,feet]=at,[cx,cy,bottom]=piece.anchor,[left,top,w,h]=piece.box;
 const sy=(feet-y)/(bottom-cy),sx=sy*wide;
 ctx.drawImage(piece.image,x+(left-cx)*sx,y+(top-cy)*sy,w*sx,h*sy);
}
async function fitHeadwear(ctx,assets,id,angle,head,product,revision){
 let part=assets.headwear[id]?.[angle],photo;
 const cap=id==='g25'||Boolean(product&&isBallCap(product));
 const worn=id==='g25'&&!product&&angle!=='back';
 if(product){
  const {garmentTexture}=await import('./personal/garment-textures.js');
  const texture=await garmentTexture(product,angle);
  photo=texture.image;part=photographedHeadwear(texture,assets.headwear,product.id,angle);
 }else if(worn)({photo,part}=await wornCapView(angle,revision));
 if(!part)return false;
 wearStudioHat(ctx,head,photo||await imageFor(part),part,studioHatBox(head,part,angle,cap,worn),angle,cap);
 return true;
}
export async function fitReferenceHat(ctx,id,angle,profile){
 const assets=await index(),head=assets.heads[headName(profile,angle)];
 ctx.save();ctx.scale(W/head.size[0],H/head.size[1]);
 try{return await fitHeadwear(ctx,assets,id,angle,{...head,image:await imageFor(head)});}
 finally{ctx.restore();}
}
function savedCap(s){
 // Recognise a light cap in old saves that predate garment IDs. Only its fabric
 // above the brow is sampled. The model still supplies the hairline and face.
 const {top,height,pixels}=s,w=pixels.width,head=s.rows[Math.round(top+height*.07)];
 const h=Math.ceil(height*.08);
 let total=0,count=0,minX=w,maxX=-1,minY=h,maxY=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=((top+y)*w+x)*4,d=pixels.data;
  if(d[i+3]<80)continue;
  total++;
  const min=Math.min(d[i],d[i+1],d[i+2]),max=Math.max(d[i],d[i+1],d[i+2]);
  if(min<125||max-min>33||y>h*.92&&min<162)continue;
  count++;
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
 }
 return count>=total*.44&&maxX-minX>=head.width*.78&&maxY-minY>=h*.32;
}
function snapshot(src,profile,angle,ids){
 const p={...profile};
 const look=looksFor(p.gender).find(l=>src.includes('/'+l.key+'/'));
 const hat=(ids?.length?ids:look?.ids||[]).find(id=>id==='g25'||id==='g26')||'';
 const key=JSON.stringify([src,angle,p.gender,p.modelId,p.hair,p.height,p.weight,p.build,p.skin,hat]);
 return {src,p,angle,hat,key};
}
async function assemble(job,styleBody){
 const {src,p,angle}=job,assets=await index(),sex=p.gender==='여성'?'female':'male';
 const canonical=assets.heads['models__'+sex+'-'+(angle==='front'?'default':'fit-'+angle)];
 const studio=job.studio&&await studioBody(job.studio,angle);
 const necklineSrc=studio?.look&&'/room/looks/'+studio.look+'/'+angle+'.webp';
 const neckline=necklineSrc&&assets.frames[necklineSrc];
 const donor=studio?(neckline||{hairInFront:p.gender==='여성'&&angle==='back'&&p.hair===hairChoices(p.gender)[0]}):assets.frames[src];
 const whole=angle==='side'&&donor?.photo===sampleReference(p,angle);
 const reference=!donor?{...canonical,top:canonical.box[1],image:await imageFor(canonical)}:null;
 const part=assets.heads[headName(p,angle)],head={...part,image:await imageFor(part),top:part.box[1]};
 let body,cap;
 if(donor){
  let photo=studio?studio.canvas:await stockBody(donor,src,whole);
  if(neckline){
   // Changing trousers or shoes retains the original photograph through the
   // collar, including its original hair occlusion and underlay.
   const original=await stockBody(neckline,necklineSrc,whole),assembled=surface(W,H),layer=assembled.getContext('2d');
   const chest=385;
   layer.drawImage(original,0,0,W,chest,0,0,W,chest);
   layer.drawImage(photo,0,chest,W,H-chest,0,chest,W,H-chest);
   photo=assembled;
  }
  body={box:[0,0,W,H],image:photo,anchor:canonical.anchor};
 }
 else{
  const saved=registerSavedFace(await subject(src,angle),reference,angle);body=savedBody(saved,angle,p.gender==='여성'?head:null);
  if(!job.hat&&!job.productCap)cap=savedCap(saved);
 }
 // One camera and floor for every outfit. The selected model owns every pixel of
 // the face. The body is registered at the jaw and floor with one continuous scale.
 const at=angle!=='front'&&head.file.startsWith('hair-')?canonical.anchor:head.anchor;
 const c=surface(W,H),ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';
 const bodyWidth=p.build==='듬직'?1.13:1;
 function dressedBody(){
  ctx.save();
  if(studio&&!neckline){ctx.beginPath();ctx.rect(0,at[1],W,H-at[1]);ctx.clip();}
  if(bodyWidth===1)position(ctx,body,at);
  else{
   // The neck and its photographic underlay share the head width. Expand
   // into the shoulders progressively so the original collar stays aligned.
   const [cx,jaw,floor]=at,[ox,oy,ob]=body.anchor,scale=(floor-jaw)/(ob-oy);
   const neck=Math.min(H,Math.ceil(jaw+40*scale)),shoulder=Math.min(H,neck+Math.ceil(80*scale));
   const band=(from,to,width)=>{
    const sy=oy+(from-jaw)/scale;
    ctx.drawImage(body.image,0,sy,W,(to-from)/scale,cx-ox*width*scale,from,W*width*scale,to-from);
   };
   band(0,neck,1);
   for(let y=neck;y<shoulder;y++){
    const t=(y+.5-neck)/(shoulder-neck);
    band(y,y+1,1+(bodyWidth-1)*t*t*(3-2*t));
   }
   band(shoulder,H,bodyWidth);
  }
  ctx.restore();
 }
 if(!donor)position(ctx,body,at,bodyWidth);
 if(donor?.underlay&&!whole){
  const backing=donor.underlay;
  position(ctx,{...backing,image:await imageFor(backing),anchor:canonical.anchor},at,bodyWidth);
 }
 if(donor?.hairInFront)dressedBody();
 if(!whole)position(ctx,head,at);
 if(donor&&!donor.hairInFront)dressedBody();
 else if(body.collar){
  ctx.save();ctx.globalCompositeOperation='destination-out';position(ctx,body.trim,at,bodyWidth);ctx.restore();
  position(ctx,body.collar,at,bodyWidth);
 }
 const hatId=job.hat||(cap?'g25':'');
 if(hatId||job.productCap){
  const scale=(at[2]-at[1])/(head.anchor[2]-head.anchor[1]);
  ctx.save();ctx.translate(at[0],at[1]);ctx.scale(scale,scale);ctx.translate(-head.anchor[0],-head.anchor[1]);
  await fitHeadwear(ctx,assets,hatId,angle,head,job.productCap);
  ctx.restore();
 }
 if(angle==='side'&&job.studio?.outer==='f03'){
  // The shoulder and hair are separate photos even in a matched outfit.
  // Fill only short enclosed gaps, after placing both layers.
  const frame=ctx.getImageData(273,256,56,38),{data,width:w,height:h}=frame;
  for(let x=0;x<w;x++){
   let from=-1;
   for(let y=0;y<h;y++){
    const i=(y*w+x)*4;
    if(data[i+3]<230)continue;
    if(from>=0&&y-from>1&&y-from<=10&&data[i]>155){
     for(let row=from+1;row<y;row++){
      const j=(row*w+x)*4,a=data[j+3]/255;
      for(let k=0;k<3;k++)data[j+k]=data[j+k]*a+data[i+k]*(1-a);
      data[j+3]=255;
     }
    }
    from=y;
   }
  }
  ctx.putImageData(frame,273,256);
 }
 const result=c.toDataURL('image/png');
 const appearance=styleBody?p:{...defaultProfile,skin:p.skin};
 return stylePortrait(result,appearance,styleBody&&p.build==='듬직',src,job.studio?.bottom||job.bottom);
}
export async function portraitSource(src,profile,angle,state,ids=[],card=false,styleBody=true,studio=null){
 // Apply at display time, including old saved looks and thumbnails. The
 // saved photo remains untouched and can never accumulate extra layers.
 const savedView=async photo=>{
  if(profile.modelId&&profile.modelId!=='sample'&&nestedHoods(studio.items)){
   const person=await selectedWearer(profile,state,angle);
   if(person){
    const {measure}=await import('./personal/posed-garments.js');
    photo=await nestedPhoto(photo,angle,person,measure(person),studio.items);
   }
  }
  if(angle==='back'&&studio.originalPhoto&&profile.modelId&&profile.modelId!=='sample'&&
     studio.items?.some(item=>item.cat==='아우터'||hoodState(item)===true))photo=await rearFittingPhoto(photo);
  return card?cardPortrait(photo):photo;
 };
 if(studio?.rebuildView){
  const model=state.models?.find(m=>m.id===profile.modelId);
  const photo=await personalOutfitPhoto(model,angle,studio.items);
  return savedView(photo);
 }
 if(studio?.originalPhoto&&src){
  const archivedHat=studio.refreshStudioHat||studio.refreshPersonalHat;
  if(archivedHat){
   const person=await selectedWearer(profile,state,angle);
   const {refitArchivedHat}=await import('./personal/saved-outfit.js');
   const photo=await refitArchivedHat(person,src,angle,archivedHat,subject,studio.studioHatFrom);
   return savedView(photo);
  }
  if(studio.refreshSide){
   const photo=await registeredFitPhoto(src,profile,angle,state,studio.items,studio.sideRevision);
   return savedView(photo);
  }
  if(studio.refreshCap){
   const person=await selectedWearer(profile,state,angle);
   if(person){
    const {refitSavedCap}=await import('./personal/saved-outfit.js');
    const photo=await refitSavedCap(person,src,angle,studio.items.find(isBallCap),subject);
    return savedView(photo);
   }
  }
  const photo=studio.wearerEdited?src:await registeredFitPhoto(src,profile,angle,state,studio.items);
  return savedView(photo);
 }
 // A fitting key identifies the selected outfit. Its generated face is not a registration photo.
 if(studio?.fittedView&&src&&profile.modelId&&profile.modelId!=='sample'){
  const model=state.models?.find(m=>m.id===profile.modelId);
  const [person,{composePersonalFit}]=await Promise.all([registeredPerson(model,angle),import('./personal/saved-outfit.js')]);
  const items=studio.items??personalPieces(ids,state);
  const photo=await composePersonalFit(person,src,angle,items.find(item=>item.cat==='모자'),subject);
  return savedView(photo);
 }
 if(profile.modelId&&profile.modelId!=='sample'){
  const model=state.models?.find(m=>m.id===profile.modelId);
  const pieces=studio?.items??personalPieces(ids,state);
  if(!pieces.length&&ids.length)throw Error('저장한 옷의 상품 사진이 필요해요.');
  if(angle==='side'&&!pieces.length&&(model?.estimatedViews?.side&&!model.views?.side||
     model?.registration?.version===1&&!model.registration.imported&&!model.registration.references?.side)){
   const photo=await estimatedProfilePhoto(model);
   return card?cardPortrait(photo):photo;
  }
  if(model?.photoMode==='original'&&!pieces.length){
   const original=bodySource(model,angle);
   if(!original)throw Error('이 방향의 원본 전신 사진을 추가해 주세요.');
   return card?cardPortrait(original):original;
  }
  const photo=model?.registration?.version===1&&!pieces.length?await cleanRegistrationPhoto(bodySource(model,angle)):await personalOutfitPhoto(model,angle,pieces);
  return card?cardPortrait(photo):photo;
 }
 const job=snapshot(src,profile,angle,ids);
 if(!studio?.bottom&&ids.length){
  // Earlier saved photos may have clothing IDs but no studio selection or look URL.
  const lower=(studio?.items??personalPieces(ids,state)).find(item=>item.cat==='하의');
  job.bottom=lower?.kind==='shorts'?'g19':lower?.kind==='skirt'?'f08':lower?.id||ids.find(id=>id==='g19'||id==='f08')||'';
  job.key+='|bottom:'+job.bottom;
 }
 if(studio?.fittedView&&!job.hat){
  const product=(studio.items??personalPieces(ids,state)).find(isBallCap);
  if(product){job.productCap=product;job.key+='|cap:'+JSON.stringify([product.id,product.revision]);}
 }
 if(studio&&!studio.fittedView){job.studio=studio;job.hat=studio.hat;job.key+='|studio:'+JSON.stringify(studio);}
 const full=()=>cached(finished,job.key+'|'+styleBody,()=>assemble(job,styleBody),8);
 return card?cached(thumbnails,job.key,async()=>cardPortrait(await full()),36):full();
}
export async function registeredFitPhoto(src,profile,angle,state,items,sideRevision=0){
 const person=await selectedWearer(profile,state,angle);
 if(!person)return src;
 const {composePersonalFit,refitAlignedProfile}=await import('./personal/saved-outfit.js');
 const hat=items?.find(i=>i.cat==='모자');
 return sideRevision?refitAlignedProfile(person,src,hat,subject,Number(sideRevision)):composePersonalFit(person,src,angle,hat,subject);
}
export const personalBasePhoto=(profile,state,angle='front')=>portraitSource('',profile,angle,state);
export function portraitImage(src,profile,angle,state,{ids=[],card=false,alt='',cls='',studio=null}={}){
 const id=String(++serial);queued.set(id,{src,profile:{...profile},angle,state,ids,card,studio});
 return '<img data-portrait="'+id+'" class="'+escapeHTML(cls)+'" alt="'+escapeHTML(alt)+'" draggable="false">';
}
const observers=new WeakMap(),waiting=[];
let active=0;
function drain(){
 while(active<2&&waiting.length){
  const {img,job}=waiting.shift();if(!img.isConnected)continue;
  active++;
  portraitSource(job.src,job.profile,job.angle,job.state,job.ids,job.card,true,job.studio).then(src=>{
   if(img.isConnected){img.src=src;img.dataset.portraitStatus='ready';}
  }).catch(error=>{
   if(!img.isConnected)return;
   const note=document.createElement('span');
   note.className='portrait-error';note.setAttribute('role','status');
   note.textContent=error.message||'착장 사진을 불러오지 못했어요.';
   if(error.code!=='GARMENT_FIT'&&job.profile.modelId&&job.profile.modelId!=='sample'&&!job.card&&img.closest('.stage,.profile-stage')){
    const edit=document.createElement('button');edit.type='button';edit.className='btn';edit.dataset.action='edit-model';edit.textContent='전신 사진 조정';note.append(' ',edit);
   }
   img.replaceWith(note);
  }).finally(()=>{active--;drain();});
 }
}
export function paintPortraits(scope){
 observers.get(scope)?.disconnect();
 const jobs=new WeakMap();
 const schedule=img=>{const job=jobs.get(img);if(job){jobs.delete(img);waiting.push({img,job});}};
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);schedule(entry.target);}
  drain();
 },{rootMargin:'240px'}):null;
 if(observer)observers.set(scope,observer);
 for(const img of scope.querySelectorAll('img[data-portrait]')){
  const job=queued.get(img.dataset.portrait);if(!job)continue;
  queued.delete(img.dataset.portrait);jobs.set(img,job);
  if(img.closest('.model-space,.fit-album-photo')){jobs.delete(img);waiting.unshift({img,job});}
  else if(observer&&img.closest('.fit-album,.history-row'))observer.observe(img);
  else schedule(img);
 }
 drain();
}
