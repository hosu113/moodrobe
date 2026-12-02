import {normalizeSrc,viewNames} from './common.js';
import {photoKey,requestFitSheet,splitFitSheet} from './fitting.js';
import {cached,loadBitmap,surface} from './photo-cutout.js';

const angles=Object.keys(viewNames);
const pending=new Map(), unsavedSheets=new Map(), archived=new WeakSet();
let database;
export const isArchived=record=>archived.has(record);
export const completeFit=record=>angles.every(a=>normalizeSrc(record?.[a]));
export const needsGarmentFit=(items,views,isAdded)=>items.some(isAdded)&&!completeFit(views);
const storageError='이 브라우저에 코디 사진을 저장할 공간을 확보한 뒤 다시 시도해 주세요.';

function openArchive(){
 if(!database)database=new Promise((resolve,reject)=>{
  const request=indexedDB.open('moodrobe-fit-photos',1);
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
 const result={...secondary,...primary,origins:{}};
 for(const a of angles){
  const source=normalizeSrc(primary?.[a])?primary:secondary;
  result[a]=normalizeSrc(source?.[a]);
  if(source?.origins?.[a])result.origins[a]=source.origins[a];
 }
 return result;
}
function generated(record){
 return record?.aiFit||angles.some(a=>record?.origins?.[a]==='pose')||
  (angles.every(a=>record?.[a]?.startsWith('data:image/webp;base64,'))&&!angles.some(a=>record.origins?.[a]));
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
 for(const key of removed)unsavedSheets.delete(key);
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
    tx.objectStore('sheets').delete(key);
   }
  });
  forgetFits(state,keys);
 };
 const lock=async i=>{
  if(i===keys.length)return remove();
  return navigator.locks.request('moodrobe-fit:'+keys[i],()=>lock(i+1));
 };
 if(globalThis.navigator?.locks)await lock(0);
 else{await Promise.allSettled(keys.map(k=>pending.get(k)));await remove();}
 return keys;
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
  if(!key.startsWith(photoKey([],rec.profile)+'|'))continue;
  state.photos[key]=mergeViews(state.photos[key],{...rec.photos,items:rec.items.map(fitItemInfo)});
 }
 try{
  const db=await openArchive();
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
 const [modelId,height,weight,build,gender,skin,hair]=key.split('|');
 return {modelId,height:Number(height),weight:Number(weight),build,gender,skin,hair};
}
export function fitPieces(key){
 return key.split('|').slice(7).map(token=>{
  const cut=token.lastIndexOf('@');return cut<0?{id:token,revision:'0'}:{id:token.slice(0,cut),revision:token.slice(cut+1)};
 });
}
export function reusableOutfit(photos,profile,item,wardrobe,locks){
 const prefix=photoKey([],profile)+'|',available=new Map(wardrobe.map(i=>[i.id,i]));
 for(const [key] of savedFits(photos)){
  if(!key.startsWith(prefix))continue;
  const pieces=fitPieces(key),ids=pieces.map(i=>i.id);
  if(!ids.includes(item.id)||!locks.every(id=>ids.includes(id)))continue;
  if(pieces.every(p=>available.has(p.id)&&String(available.get(p.id).revision||0)===p.revision))return ids;
 }
}
// The promise covers both entry points in a tab. The Web Lock covers other tabs
// and is held until the archive transaction commits.
export function ensureFit({items,state,focusId,comparisonPose,existing={},replace={},signal}){
 const key=photoKey(items,state.profile);
 if(pending.has(key))return pending.get(key);
 const work=async()=>{
  const local=mergeViews(state.photos[key],existing);
  const needsReplace=(a,record)=>!!replace[a]&&record[a]===replace[a]&&record.origins?.[a]!=='pose'&&record.origins?.[a]!=='upload';
  if(completeFit(local)&&!angles.some(a=>needsReplace(a,local)))return local;
  const saved=await read('views',key).catch(()=>{throw Error(storageError);});
  const disk=saved?.deleted?null:saved;
  const current=disk&&(!local.at||disk.at>=local.at)?mergeViews(disk,local):mergeViews(local,disk);
  if(completeFit(current)&&!angles.some(a=>needsReplace(a,current))){
   state.photos[key]=current;return current;
  }
  let sheet=unsavedSheets.get(key)||await read('sheets',key);
  if(!sheet){
   // Check that storage accepts writes before the paid request.
   await write(['sheets'],tx=>tx.objectStore('sheets').put(null,key)).catch(()=>{throw Error(storageError);});
   sheet=await requestFitSheet(items,state,signal,focusId,comparisonPose);
   unsavedSheets.set(key,sheet);
   // A cropped WebP can still fit when there is no room for the original.
   await write(['sheets'],tx=>tx.objectStore('sheets').put(sheet,key)).then(()=>unsavedSheets.delete(key),()=>{});
  }
  // If cropping fails or the page reloads, retry with the saved original.
  const result=await splitFitSheet(sheet);
  const record={...result,origins:{},aiFit:true,at:Date.now(),names:items.map(i=>i.name),items:await Promise.all(items.map(archiveItem))};
  const latest=mergeViews(state.photos[key],current);
  for(const a of angles){
   if(latest[a]&&!needsReplace(a,latest)){
    record[a]=latest[a];record.origins[a]=latest.origins[a]||(latest[a].startsWith('/room/')?'stock':'upload');
   }else record.origins[a]='pose';
  }
  await write(['views','sheets'],tx=>{
   tx.objectStore('views').put(record,key);tx.objectStore('sheets').delete(key);
  });
  unsavedSheets.delete(key);state.photos[key]=record;archived.add(record);return record;
 };
 const task=(globalThis.navigator?.locks?navigator.locks.request('moodrobe-fit:'+key,work):work()).finally(()=>pending.delete(key));
 pending.set(key,task);return task;
}
