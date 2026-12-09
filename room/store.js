import {accountKey} from './account.js';
import {isArchived} from './fit-library.js';
import {defaultProfile, normalizeSkin, normalizeThermal, initialPreset, femaleInitial, hairChoices, dayKey, notify, normalizeSrc} from './common.js';

const dbName=accountKey('moodrobe-wardrobe'), key='dressing-room-v5', fallbackKey=accountKey('moodrobe.dressing-room.v5');
let db=null;
const fresh=()=>({profile:{...defaultProfile},models:[],userItems:[],candidates:[],edits:{},hidden:[],days:{},saved:[],history:{},photos:{},location:'배방읍',autoLocation:true,legacyCount:0});
export const state=fresh();
function readDB(key){return new Promise((resolve,reject)=>{const req=db.transaction('state').objectStore('state').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
// One recent draft per model in the account's wardrobe database. Clearing a
// successful save must not delete a newer generation from a second window.
export function registrationDraft(target){
 if(!db)return null;
 const draftKey='registration/'+target;
 function write(record,revision){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');
   if(record)store.put(record,draftKey);
   else if(revision===undefined)store.delete(draftKey);
   else{const read=store.get(draftKey);read.onsuccess=()=>{if(read.result?.revision===revision)store.delete(draftKey);};}
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
 }
 return {read:()=>readDB(draftKey),save:record=>write(record),remove:revision=>write(null,revision)};
}
function readLocal(name){try{return JSON.parse(localStorage.getItem(name)||'null')}catch{return null}}
export async function load(){
 let saved=readLocal(fallbackKey), legacy;
 try {
  db=await new Promise((resolve,reject)=>{const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>req.result.createObjectStore('state');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const record=await readDB(key);if(record && (!saved || (record.updated||0)>=(saved.updated||0)))saved=record;
  if(!saved)legacy=await readDB('wardrobe');
 }catch{db=null;}
 if(saved){Object.assign(state,saved);state.profile={...defaultProfile,...saved.profile};
  const appearances=[state.profile,state.sampleSettings,...state.models.flatMap(m=>[m.settings,m.originalSettings]),
   ...state.saved.map(r=>r.profile),...Object.values(state.history).map(r=>r.profile)];
  for(const appearance of appearances)if(appearance?.skin)appearance.skin=normalizeSkin(appearance.skin);
  state.profile.thermal=normalizeThermal(state.profile.thermal);
  if(state.profile.build==='근육')state.profile.build='보통';
  for(const r of [...state.saved,...Object.values(state.history)])if(r.profile?.build==='근육')r.profile.build='보통';
  for(const d of Object.values(state.days)){
   if(d.moodExplicit===undefined){
    // The old default and an explicit 꾸안꾸 click had identical persisted values.
    d.moodExplicit=d.mood!=='꾸안꾸'&&d.mood!=='알아서';
    if(d.automatic&&!d.comment&&!d.moodExplicit)d.mood='알아서';
   }
  }
  if((!state.profile.modelId||state.profile.modelId==='sample')&&!hairChoices(state.profile.gender).includes(state.profile.hair))state.profile.hair=hairChoices(state.profile.gender)[0];
  return;}
 legacy=legacy||readLocal(accountKey('moodrobe.prototype.v1'));
 if(!legacy)return;
 state.userItems=(legacy.userItems||[]).filter(i=>i.id&&i.name&&normalizeSrc(i.img)).map(i=>({...i, brand:i.brand||'내 옷',warmth:i.warm==='겨울'?4:2,formality:i.style==='포멀'?5:2}));
 state.models=(legacy.models||[]).filter(m=>m.id&&normalizeSrc(m.img)).map(m=>({...m,views:{front:m.img}}));
 const modelId=legacy.preferredModel||legacy.modelId;
 if(state.models.some(m=>m.id===modelId))state.profile.modelId=modelId;
 for(const [day,comment] of Object.entries(legacy.briefs||{}))if(/^\d{4}-\d{2}-\d{2}$/.test(day))getDay(day).comment=String(comment);
 state.legacyCount=legacy.looks?.length||0;
 if(legacy.ctx?.city)state.location=String(legacy.ctx.city);
 persist();
}
export function persist(){
 state.updated=Date.now();
 const snapshot={...state,photos:Object.fromEntries(Object.entries(state.photos).filter(([,r])=>!isArchived(r)))};
 const fallback=()=>{try{localStorage.setItem(fallbackKey,JSON.stringify(snapshot));return true;}catch{notify('기기 저장 공간이 부족해요. 이번 변경은 이 창에서만 유지됩니다.');return false;}};
 if(!db)return fallback();
 return new Promise(resolve=>{
  try{
   const tx=db.transaction('state','readwrite');
   tx.objectStore('state').put(snapshot,key);
   tx.onabort=()=>resolve(fallback());
   tx.oncomplete=()=>{
    // A previous fallback snapshot may still contain a deleted model or garment.
    const old=readLocal(fallbackKey);
    if(old&&(old.updated||0)<=snapshot.updated){try{localStorage.removeItem(fallbackKey);}catch{}}
    resolve(true);
   };
  }catch{resolve(fallback());}
 });
}
export function readDay(key,gender){
 const storageKey=gender==='여성'?'여성/'+key:key;
 if(state.days[storageKey])return state.days[storageKey];
 const other=state.days[gender==='여성'?key:'여성/'+key];
 return {ids:[...(gender==='여성'?femaleInitial:initialPreset)],mood:other?.moodExplicit?other.mood:'알아서',moodExplicit:!!other?.moodExplicit,automatic:true,comment:other?.comment||'',plan:other?.plan?.map(e=>({...e})),manualWeather:other?.manualWeather,locks:[],reason:'',cycle:0};
}

export function getDay(key=dayKey(new Date()),gender=state.profile.gender){
 const storageKey=gender==='여성'?'여성/'+key:key;
 return state.days[storageKey]??=readDay(key,gender);
}
