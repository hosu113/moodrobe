import {isPlannerProduct} from './musinsa.js';
import {hostedStudio,localStudio} from './generation.js';
import {accountKey} from './account.js';
import {normalizeSrc,normalizeSkin,viewNames} from './common.js';
import {photoKey,selectedFitViews,requestFitSheet,splitFitSheet,registeredSideRevision,personalModel} from './fitting.js';
import {isStudioHat,studioHatRevision} from './studio-headwear.js';
import {cached,loadBitmap,surface} from './photo-cutout.js';
import {isBallCap} from './personal/cap-textures.js';
import {isKnitHat} from './headwear.js';
import {bodySource} from './personal-body.js';
import {printReferences,verifyGarmentPrint,verifyOutfit} from './garment-print.js';

const angles=Object.keys(viewNames);
const pending=new Map(), unsavedSheets=new Map(), archived=new WeakSet();
export const fittingPreview=key=>pending.get(key)?.views;
let database;
// Pending reviews are private to the account's local archive. Never expose
// them as saved looks to recommendations, comparisons, or diary exports.
const reviews=new Map();
export const pendingReview=key=>reviews.get(key);
export const pendingReviews=()=>[...reviews.entries()].sort((a,b)=>b[1].record.at-a[1].record.at);
function needsReview(key,draft){
 reviews.set(key,draft);
 return Object.assign(Error('세 방향 사진을 확인한 뒤 저장해 주세요.'),{code:'FIT_REVIEW',key});
}
async function loadReviews(db){
 await new Promise((resolve,reject)=>{
  const req=db.transaction('sheets').objectStore('sheets').openCursor();
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const cursor=req.result;if(!cursor)return resolve();
   const draft=cursor.value?.review;
   if(draft&&completeFit(draft.record))reviews.set(cursor.key,draft);
   cursor.continue();
  };
 });
}
export async function decideReview(state,key,id,save){
 const draft=reviews.get(key);
 if(!draft||draft.id!==id)throw Error('이미 처리한 사진이에요.');
 const commit=async()=>{
  const record={...draft.record,at:Date.now(),reviewed:true};
  let stale=false;
  await write(['sheets','views'],tx=>{
   const sheets=tx.objectStore('sheets'),check=sheets.get(key);
   check.onsuccess=()=>{
    // A second tab may already have discarded or replaced this result.
    const raw=check.result;
    const temporaryMatch=draft.temporary&&(raw===null||
     (raw&&!raw.review&&(draft.requestId?raw.requestId===draft.requestId:raw.photo===unsavedSheets.get(key)?.photo)));
    if(raw?.review?.id!==id&&!temporaryMatch){
     stale=true;return;
    }
    if(save)tx.objectStore('views').put(record,key);
    sheets.delete(key);
   };
  }).catch(()=>{throw Error(storageError);});
  reviews.delete(key);unsavedSheets.delete(key);
  if(stale)throw Error('다른 탭에서 처리한 사진이에요. 새로고침해 주세요.');
  if(save){state.photos[key]=record;archived.add(record);return record;}
 };
 if(globalThis.navigator?.locks)return navigator.locks.request(accountKey('moodrobe-fit')+':'+key,commit);
 return commit();
}
export const isArchived=record=>archived.has(record);
export const completeFit=record=>angles.every(a=>normalizeSrc(record?.[a]));
export const needsGarmentFit=(items,views,isAdded)=>items.some(isAdded)&&!completeFit(views);
const storageError='이 브라우저에 코디 사진을 저장할 공간을 확보한 뒤 다시 시도해 주세요.';

function openArchive(){
 if(!database)database=new Promise((resolve,reject)=>{
  const request=indexedDB.open(accountKey('moodrobe-fit-photos'),1);
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('views');
   request.result.createObjectStore('sheets');
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 }).catch(error=>{database=null;throw error;});
 return database;
}
async function read(store,key){
 const db=await openArchive();
 return new Promise((resolve,reject)=>{
  const req=db.transaction(store).objectStore(store).get(key);
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
}
async function write(stores,change){
 const db=await openArchive();
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,'readwrite');
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error(storageError));
  change(tx);
 });
}
function mergeViews(primary,secondary){
 const result={...secondary,...primary,origins:{},capFit:{}};
 for(const a of angles){
  const source=normalizeSrc(primary?.[a])?primary:secondary;
  result[a]=normalizeSrc(source?.[a]);
  if(source?.origins?.[a])result.origins[a]=source.origins[a];
  if(source?.capFit?.[a])result.capFit[a]=source.capFit[a];
  if(a==='front')result.printChecked=source?.printChecked===true;
  if(a==='side')result.registeredSideFit=source?.registeredSideFit;
 }
 return result;
}
function generated(record){
 return record?.aiFit||angles.some(a=>['pose','full-body','wearer-edit','wearer-aligned','registered-body','registered-photo'].includes(record?.origins?.[a]))||
  (angles.every(a=>record?.[a]?.startsWith('data:image/webp;base64,'))&&!angles.some(a=>record.origins?.[a]));
}
const outfitRevision=1;
export function needsOutfitRefresh(record,angle){
 return !!record?.[angle]&&generated(record)&&record.outfitRevision!==outfitRevision&&!['stock','upload'].includes(record.origins?.[angle]);
}
export function earlierFitView(record,angle,profile,hasPrintReference=false){
 if(!record?.[angle])return false;
 const origin=record.origins?.[angle];
 if(angle==='front'&&origin==='wearer-aligned'&&hasPrintReference&&!record.printChecked)return true;
 return (['wearer-aligned','registered-body'].includes(origin)&&profile&&personalModel(profile))||origin==='pose'||origin==='full-body'||origin==='wearer-edit'||origin==='legacy'||(!origin&&generated(record)&&record[angle].startsWith('data:image/'));
}
// Remove photo references as well as the old comparison and diary copies that can
// otherwise re-import a deleted fitting when this browser starts again.
export function forgetFits(state,keys,deletedAt=Infinity){
 const removed=new Set(keys);
 for(const key of Object.keys(state.photos)){
  const canonical=key.startsWith('compare::')?key.split('::').at(-1):key;
  if(removed.has(canonical)&&!(state.photos[key]?.at>deletedAt))delete state.photos[key];
 }
 for(const record of [...state.saved,...Object.values(state.history)]){
  const key=record.archiveKey||(record.items&&record.profile&&photoKey(record.items,record.profile));
  if(removed.has(key)&&!(record.photos?.at>deletedAt)){delete record.archiveKey;record.photos={};}
 }
 for(const d of Object.values(state.days)){
  if(removed.has(d.archiveKey)){delete d.archiveKey;d.automatic=true;d.reason='';}
 }
 for(const key of removed)if(!reviews.has(key))unsavedSheets.delete(key);
}
export async function deleteFits(state,selection){
 const available=new Map(savedFits(state.photos));
 const keys=[...new Set(selection)].filter(key=>available.has(key)).sort();
 if(!keys.length)return [];
 const remove=async()=>{
  // A marker has no image data. It also protects against old snapshots from another tab.
  await write(['views','sheets'],tx=>{
   for(const key of keys){
    tx.objectStore('views').put({deleted:true,at:Date.now()},key);
    // Removing a saved look is separate from discarding a pending replacement.
    const sheets=tx.objectStore('sheets'),pendingSheet=sheets.get(key);
    pendingSheet.onsuccess=()=>{if(!pendingSheet.result?.review&&!reviews.has(key))sheets.delete(key);};
   }
  });
  forgetFits(state,keys);
 };
 const lock=async i=>{
  if(i===keys.length)return remove();
  return navigator.locks.request(accountKey('moodrobe-fit')+':'+keys[i],()=>lock(i+1));
 };
 if(globalThis.navigator?.locks)await lock(0);
 else{await Promise.allSettled(keys.map(k=>pending.get(k)?.task));await remove();}
 return keys;
}
export let fitArchiveReady=false;
export async function storeSyncedFit(key,record){
 if(!fitArchiveReady)return; // store.js includes unarchived photos in its local snapshot.
 await write(['views'],tx=>tx.objectStore('views').put(record||{deleted:true,at:Date.now()},key));
 if(record)archived.add(record);
}
export async function loadFitLibrary(state){
 // Previously the comparison screen saved a candidate under the pair's key.
 const originals=Object.entries(state.photos);
 for(const [key,record] of originals){
  if(!key.startsWith('compare::'))continue;
  const canonical=key.split('::').at(-1);
  if(completeFit(record))state.photos[canonical]=mergeViews(state.photos[canonical],{...record,aiFit:true,origins:record.origins||Object.fromEntries(angles.map(a=>[a,'pose']))});
 }
 for(const rec of [...state.saved,...Object.values(state.history)]){
  if(!rec.items||!rec.profile||!generated(rec.photos))continue;
  const key=rec.archiveKey||photoKey(rec.items,rec.profile);
  if(key!==photoKey(rec.items,rec.profile))continue;
  state.photos[key]=mergeViews(state.photos[key],{...rec.photos,items:rec.items.map(fitItemInfo)});
 }
 try{
  const db=await openArchive();
  await loadReviews(db);
  await new Promise((resolve,reject)=>{
   const req=db.transaction('views').objectStore('views').openCursor();
   req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{
    const cursor=req.result;if(!cursor){resolve();return;}
    const local=state.photos[cursor.key],saved=cursor.value;
    if(saved.deleted){forgetFits(state,[cursor.key],saved.at);cursor.continue();return;}
    if(!local||!local.at||Number(local.at)<=saved.at){
     if(!saved.items&&local?.items){state.photos[cursor.key]={...saved,items:local.items};}
     else{state.photos[cursor.key]=saved;archived.add(saved);}
    }
    cursor.continue();
   };
  });
  fitArchiveReady=true;
  // Import old paid results without duplicating their photos in future wardrobe saves.
  const old=Object.entries(state.photos).filter(([key,r])=>!key.startsWith('compare::')&&!isArchived(r)&&generated(r)&&completeFit(r));
  if(old.length){
   await write(['views'],tx=>{
    const store=tx.objectStore('views');
    for(const [key,r] of old){
     const req=store.get(key);
     req.onsuccess=()=>{if(req.result?.deleted)forgetFits(state,[key],req.result.at);else if(!req.result||!req.result.at||Number(r.at)>=req.result.at)store.put(r,key);};
    }
   });
   for(const [,r] of old)archived.add(r);
  }
 }catch{/* Previous device-local wardrobe photos remain usable when the archive is unavailable. */}
}
export function savedFits(photos){
 return Object.entries(photos).filter(([key,r])=>!key.startsWith('compare::')&&generated(r)&&completeFit(r))
  .sort((a,b)=>(b[1].at||0)-(a[1].at||0));
}
// Keep descriptive data with the paid image, independent of later wardrobe edits.
export function fitItemInfo(item){
 const {id,name,cat,kind,color,swatch,style,warmth,formality,revision,gender,brand}=item;
 return {id,name,cat,kind,color,swatch,style,warmth,formality,revision,gender,brand,
  ...(typeof item.hooded==='boolean'?{hooded:item.hooded}:{}),
  ...(isPlannerProduct(item)?{plannerProduct:item.plannerProduct,shop:item.plannerProduct.shop}:{}),
  img:normalizeSrc(item.img)||normalizeSrc(item.photos?.find(p=>p.role==='정면')?.src)||normalizeSrc(item.photos?.[0]?.src)};
}
const covers=new Map();
async function archiveItem(item){
 const result=fitItemInfo(item);
 if(!result.img?.startsWith('data:image/'))return result;
 result.img=await cached(covers,result.img,async()=>{
  const im=await loadBitmap(result.img),scale=Math.min(1,384/Math.max(im.width,im.height));
  const canvas=surface(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)));
  canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/webp',.88);
 },8).catch(()=>result.img);
 return result;
}
export function fitProfile(key){
 const [wearer,height,weight,build,gender,skin,hair]=key.split('|');
 const [modelId,modelRevision]=wearer.split('~photo=');
 return {modelId,...(modelRevision?{modelRevision}:{}),height:Number(height),weight:Number(weight),build,gender,skin:normalizeSkin(skin),hair};
}
export function fitPieces(key){
 return key.split('|').slice(7).map(token=>{
  const cut=token.lastIndexOf('@');return cut<0?{id:token,revision:'0'}:{id:token.slice(0,cut),revision:token.slice(cut+1)};
 });
}
// Resolve only for display. Keep the original archive key and never copy another
// wearer's photos into this model's history or generation cache.
export function uploadedFit(items,profile,state,archiveKey,snapshot){
 const {photos}=state,key=photoKey(items,profile);
 const samePieces=candidate=>photoKey(fitPieces(candidate),profile)===key;
 if(archiveKey&&!samePieces(archiveKey))archiveKey=undefined;
 const direct=selectedFitViews(items,profile,photos,archiveKey,snapshot);
 const result={key:completeFit(photos[key])?key:archiveKey,views:direct};
 if(completeFit(direct)||!personalModel(profile)||!items.length)return result;
 const model=state.models?.find(m=>m.id===profile.modelId);
 // A different profile requires local registration in every view, just as in the album.
 if(!model||!angles.every(a=>bodySource(model,a)))return result;
 const matches=savedFits(photos).filter(([candidate])=>{
  const original=fitProfile(candidate);
  return original.gender===profile.gender&&samePieces(candidate);
 });
 // Prefer the explicitly opened album entry, then the same wearer, then the
 // most recent compatible outfit in this account's album.
 const match=matches.find(([k])=>k===archiveKey)||
  matches.find(([k])=>fitProfile(k).modelId===profile.modelId)||matches[0];
 if(!match)return result;
 const [source,record]=match;
 return {key:source,views:Object.fromEntries(angles.map(a=>[a,normalizeSrc(record[a])]))};
}
async function renderFitViews(sheet,items,state,signal,publishView,checkPrint){
  const limits={issues:[],onView:publishView};
  let check,printChecked=false;
  if(checkPrint){
   // Start the single print check as soon as the protected front is ready.
   // Keep errors local so side and rear processing can always finish.
   limits.onFront=front=>{
    if(localStudio||limits.skipPrint){limits.issues.push({angle:'front',message:'상품의 로고와 무늬도 확인해 주세요.'});return;}
    check=verifyGarmentPrint(items,state,front,signal,limits.printTop).then(photo=>{
     printChecked=true;return photo;
    },err=>{
     limits.issues.push({angle:'front',message:err.code==='INVALID_FIT_OUTPUT'?'상품 사진과 로고나 무늬가 다른지 확인해 주세요.':'상품 무늬 검사를 마치지 못했어요. 로고와 무늬를 확인해 주세요.'});
     return front;
    });
   };
  }
  const result=await splitFitSheet(sheet,state,items,limits);
  if(check){result.front=await check;publishView?.('front',result.front);}
  return {result,issues:limits.issues,printChecked};
}
async function checkFitOutfit(items,record,issues,signal,revision){
  if(hostedStudio){
   try{
    const mismatches=await verifyOutfit(items,record,signal);
    for(const angle of mismatches)issues.push({angle,code:'outfit',message:'선택 목록과 다른 옷이 보일 수 있어요.'});
    if(!mismatches.length)record.outfitRevision=outfitRevision;
   }catch{
    issues.push({angle:null,code:'outfit',message:'선택한 옷과 사진을 대조하지 못했어요.'});
   }
  }else record.outfitRevision=revision;
}

// The planner owns these views only while its preview is open. This path does
// not open the fitting archive, create a review draft or notify wardrobe sync.
export async function previewFit({items,state,signal,onPhase,onView,focusIds}){
 const sheet=await requestFitSheet(items,state,signal,focusIds,onPhase);
 onPhase?.('processing');
 const {result,issues}=await renderFitViews(sheet,items,state,signal,onView,printReferences(items,state).length>0);
 await checkFitOutfit(items,result,issues,signal,outfitRevision);
 return {record:result,issues};
}
// The promise covers both entry points in a tab. The Web Lock covers other tabs
// and is held until the archive transaction commits.
export function ensureFit({items,state,focusId,focusIds,existing={},replace={},upgrade=false,signal,onPhase,onView}){
 state={...state,models:[...(state.models||[])],profile:{...state.profile}};
 const key=photoKey(items,state.profile);
 const shared=pending.get(key);
 if(shared){
  if(onPhase){shared.listeners.add(onPhase);onPhase(shared.phase);}
  if(onView){shared.viewListeners.add(onView);for(const angle of Object.keys(shared.views))onView(angle);}
  return shared.task;
 }
 const job={listeners:new Set(onPhase?[onPhase]:[]),phase:'preparing',views:{},viewListeners:new Set(onView?[onView]:[])};
 const report=phase=>{
  job.phase=phase;
  for(const listener of job.listeners)listener(phase);
 };
 const work=async()=>{
  const waiting=reviews.get(key);
  if(waiting)throw needsReview(key,waiting);
  const local=mergeViews(state.photos[key],existing);
  const hasPrintReference=printReferences(items,state).length>0;
  const needsReplace=(a,record)=>(upgrade&&(needsOutfitRefresh(record,a)||earlierFitView(record,a,state.profile,hasPrintReference)))||
   (!!replace[a]&&record[a]===replace[a]&&!['pose','full-body','wearer-edit','wearer-aligned','registered-body','registered-photo','upload'].includes(record.origins?.[a]));
  if(completeFit(local)&&!angles.some(a=>needsReplace(a,local)))return local;
  const saved=await read('views',key).catch(()=>{throw Error(storageError);});
  const disk=saved?.deleted?null:saved;
  const current=disk&&(!local.at||disk.at>=local.at)?mergeViews(disk,local):mergeViews(local,disk);
  if(completeFit(current)&&!angles.some(a=>needsReplace(a,current))){
   state.photos[key]=current;return current;
  }
  let sheet=unsavedSheets.get(key)||await read('sheets',key);
  if(sheet?.review)throw needsReview(key,sheet.review);
  if(upgrade&&(sheet?.outfitRevision!==outfitRevision||sheet?.origin!==(personalModel(state.profile)?'registered-body':'wearer-edit')))sheet=null;
  if(sheet?.origin==='wearer-edit'&&personalModel(state.profile))sheet={...sheet,origin:'registered-body'};
  if(!sheet){
   // Check that storage accepts writes before the paid request.
   await write(['sheets'],tx=>tx.objectStore('sheets').put(null,key)).catch(()=>{throw Error(storageError);});
   sheet=await requestFitSheet(items,state,signal,focusIds??focusId,report);
   sheet.outfitRevision=outfitRevision;
   sheet.requestId=crypto.randomUUID();
   unsavedSheets.set(key,sheet);
   // A cropped WebP can still fit when there is no room for the original.
   await write(['sheets'],tx=>tx.objectStore('sheets').put(sheet,key)).then(()=>unsavedSheets.delete(key),()=>{});
  }
  // If cropping fails or the page reloads, retry with the saved original.
  report('processing');
  const publishView=(angle,photo)=>{
   const source=current[angle]&&!needsReplace(angle,current)?current[angle]:photo;
   if(job.views[angle]===source)return;
   job.views[angle]=source;
   for(const listener of [...job.viewListeners])listener(angle);
  };
  const [{result,issues,printChecked},archivedItems]=await Promise.all([
   renderFitViews(sheet,items,state,signal,publishView,hasPrintReference&&(!current.front||needsReplace('front',current))),
   Promise.all(items.map(archiveItem))
  ]);
  const record={...result,origins:{},capFit:{},printChecked,aiFit:true,at:Date.now(),names:items.map(i=>i.name),items:archivedItems};
 const fittedCap=sheet.origin==='wearer-edit'&&items.some(isBallCap);
 const studioHat=sheet.origin==='wearer-edit'&&!personalModel(state.profile)&&items.find(isStudioHat);
  const latest=mergeViews(state.photos[key],current);
  for(const a of angles){
   if(latest[a]&&!needsReplace(a,latest)){
    record[a]=latest[a];record.origins[a]=latest.origins[a]||(latest[a].startsWith('/room/')?'stock':'upload');
    if(latest.capFit[a])record.capFit[a]=latest.capFit[a];
    if(a==='front')record.printChecked=latest.printChecked===true;
    if(a==='side')record.registeredSideFit=latest.registeredSideFit;
   }else{
    record.origins[a]=sheet.origin==='registered-body'?'registered-photo':sheet.origin==='wearer-edit'?'wearer-aligned':sheet.origin||'pose';
    if(studioHat)record.capFit[a]=studioHatRevision(studioHat,a);
    else if(fittedCap&&a==='side')record.capFit[a]=1;
    else if(fittedCap&&personalModel(state.profile)&&bodySource(state.models.find(m=>m.id===state.profile.modelId),a))record.capFit[a]=2;
    else if(a==='back'&&sheet.origin==='wearer-edit'&&items.some(isKnitHat)&&personalModel(state.profile)&&
     bodySource(state.models.find(m=>m.id===state.profile.modelId),'back'))record.capFit.back=2;
    if(a==='side'&&sheet.origin==='wearer-edit'&&state.models.some(m=>m.id===state.profile.modelId&&m.views?.side))record.registeredSideFit=registeredSideRevision;
   }
  }
  await checkFitOutfit(items,record,issues,signal,sheet.outfitRevision);
  report('saving');
  if(issues.length){
   const draft={id:crypto.randomUUID(),requestId:sheet.requestId,record,issues,
    model:state.models?.find(m=>m.id===state.profile.modelId)?.name||'기본 모델'};
   // Keep the original sheet as well as the protected preview until a decision.
   try{
    await write(['sheets'],tx=>tx.objectStore('sheets').put({...sheet,review:draft},key));
    unsavedSheets.delete(key);
   }catch{
    draft.temporary=true;
    unsavedSheets.set(key,{...sheet,review:draft});
   }
   throw needsReview(key,draft);
  }
  await write(['views','sheets'],tx=>{
   tx.objectStore('views').put(record,key);tx.objectStore('sheets').delete(key);
  });
  unsavedSheets.delete(key);state.photos[key]=record;archived.add(record);return record;
 };
 const task=(globalThis.navigator?.locks?navigator.locks.request(accountKey('moodrobe-fit')+':'+key,work):work()).finally(()=>pending.delete(key));
 job.task=task;pending.set(key,job);return task;
}
