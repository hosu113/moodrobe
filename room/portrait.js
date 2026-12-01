import {registerSavedFace,savedBody} from './saved-neck.js';
import {basePhoto,defaultProfile,escapeHTML,hairChoices,looksFor,normalizeSrc} from './common.js';
import {cached,isolate,loadBitmap,surface} from './photo-cutout.js';
import {cardPortrait,clearOldStudio} from './portrait-matte.js';
import {stylePortrait} from './model-preview.js';
import {studioBody} from './studio-wardrobe.js';
import {hatBox,wearHat} from './headwear.js';
import {bodySource,personalOutfitPhoto,registeredPerson} from './personal-body.js';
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
function stockBody(frame,src){
 return cached(stockBodies,src,async()=>{
  const [photo,collar]=await Promise.all([loadBitmap(frame.photo||src),imageFor(frame)]);
  const c=surface(W,H),ctx=c.getContext('2d');
  const [x,y,w,h]=frame.box,[sx,sy,tx,ty]=frame.transform;
  // Reuse the complete original photograph from below the collar down. Only
  // the compact upper patch removes the photographed head and registers the neck.
  ctx.save();ctx.beginPath();ctx.rect(0,y+h,W,H-y-h);ctx.clip();
  ctx.setTransform(sx,0,0,sy,tx,ty);ctx.drawImage(photo,0,0);ctx.restore();
  ctx.drawImage(collar,x,y,w,h);return c;
 },5);
}
function position(ctx,piece,at,wide=1){
 const [x,y,feet]=at,[cx,cy,bottom]=piece.anchor,[left,top,w,h]=piece.box;
 const sy=(feet-y)/(bottom-cy),sx=sy*wide;
 ctx.drawImage(piece.image,x+(left-cx)*sx,y+(top-cy)*sy,w*sx,h*sy);
}
async function fitHeadwear(ctx,assets,id,angle,mount){
 const part=assets.headwear[id]?.[angle];
 if(!part)return false;
 wearHat(ctx,await imageFor(part),part,hatBox(part,mount),angle);
 return true;
}
export async function fitReferenceHat(ctx,id,angle,profile){
 const assets=await index(),head=assets.heads[headName(profile,angle)];
 const [cx,brow,width,depth]=head.hatMount;
 const sx=W/head.size[0],sy=H/head.size[1];
 return fitHeadwear(ctx,assets,id,angle,[cx*sx,brow*sy,width*sx,depth*sy]);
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
 const reference=!donor?{...canonical,top:canonical.box[1],image:await imageFor(canonical)}:null;
 const part=assets.heads[headName(p,angle)],head={...part,image:await imageFor(part),top:part.box[1]};
 let body,cap;
 if(donor){
  let photo=studio?studio.canvas:await stockBody(donor,src);
  if(neckline){
   // Changing trousers or shoes retains the original photograph through the
   // collar, including its original hair occlusion and underlay.
   const original=await stockBody(neckline,necklineSrc),assembled=surface(W,H),layer=assembled.getContext('2d');
   const chest=385;
   layer.drawImage(original,0,0,W,chest,0,0,W,chest);
   layer.drawImage(photo,0,chest,W,H-chest,0,chest,W,H-chest);
   photo=assembled;
  }
  body={box:[0,0,W,H],image:photo,anchor:canonical.anchor};
 }
 else{
  const saved=registerSavedFace(await subject(src,angle),reference,angle);body=savedBody(saved,angle,p.gender==='여성'?head:null);
  if(!job.hat)cap=savedCap(saved);
 }
 // One camera and floor for every outfit. The selected model owns every pixel of
 // the face. The body is registered at the jaw and floor with one continuous scale.
 const at=angle!=='front'&&head.file.startsWith('hair-')?canonical.anchor:head.anchor;
 const c=surface(W,H),ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';
 const bodyWidth=p.build==='듬직'?1.13:1;
 function dressedBody(){
  ctx.save();
  if(studio&&!neckline){ctx.beginPath();ctx.rect(0,at[1],W,H-at[1]);ctx.clip();}
  position(ctx,body,at,bodyWidth);ctx.restore();
 }
 if(!donor)position(ctx,body,at,bodyWidth);
 if(donor?.underlay){
  const backing=donor.underlay;
  position(ctx,{...backing,image:await imageFor(backing),anchor:canonical.anchor},at,bodyWidth);
 }
 if(donor?.hairInFront)dressedBody();
 position(ctx,head,at);
 if(donor&&!donor.hairInFront)dressedBody();
 else if(body.collar){
  ctx.save();ctx.globalCompositeOperation='destination-out';position(ctx,body.trim,at,bodyWidth);ctx.restore();
  position(ctx,body.collar,at,bodyWidth);
 }
 const hatId=job.hat||(cap?'g25':'');
 if(hatId){
  const scale=(at[2]-at[1])/(head.anchor[2]-head.anchor[1]);
  const [cx,brow,width,depth]=head.hatMount;
  await fitHeadwear(ctx,assets,hatId,angle,[
   at[0]+(cx-head.anchor[0])*scale,at[1]+(brow-head.anchor[1])*scale,width*scale,depth*scale
  ]);
 }
 const result=c.toDataURL('image/png');
 const appearance=styleBody?p:{...defaultProfile,skin:p.skin};
 return stylePortrait(result,appearance,styleBody&&p.build==='듬직',src);
}
export async function portraitSource(src,profile,angle,state,ids=[],card=false,styleBody=true,studio=null){
 // A fitting key identifies the selected outfit. Its generated face is not a registration photo.
 if(studio?.fittedView&&src&&profile.modelId&&profile.modelId!=='sample'){
  const model=state.models?.find(m=>m.id===profile.modelId);
  const [person,{composePersonalFit}]=await Promise.all([registeredPerson(model,angle),import('./personal/saved-outfit.js')]);
  const items=studio.items??personalPieces(ids,state),hat=items.find(item=>item.cat==='모자');
  const photo=await composePersonalFit(person,src,angle,hat,subject);
  return card?cardPortrait(photo):photo;
 }
 if(profile.modelId&&profile.modelId!=='sample'){
  const model=state.models?.find(m=>m.id===profile.modelId);
  const pieces=studio?.items??personalPieces(ids,state);
  if(!pieces.length&&ids.length)throw Error('저장한 옷의 상품 사진이 필요해요.');
  const photo=await personalOutfitPhoto(model,angle,pieces);
  return card?cardPortrait(photo):photo;
 }
 const job=snapshot(src,profile,angle,ids);
 if(studio&&!studio.fittedView){job.studio=studio;job.hat=studio.hat;job.key+='|studio:'+JSON.stringify(studio);}
 const full=()=>cached(finished,job.key+'|'+styleBody,()=>assemble(job,styleBody),8);
 return card?cached(thumbnails,job.key,async()=>cardPortrait(await full()),36):full();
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
