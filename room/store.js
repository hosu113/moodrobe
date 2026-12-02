import {isArchived} from './fit-library.js';
import {defaultProfile, normalizeThermal, initialPreset, femaleInitial, hairChoices, dayKey, notify, normalizeSrc} from './common.js';

const dbName='moodrobe-wardrobe', key='dressing-room-v5', fallbackKey='moodrobe.dressing-room.v5';
let db=null;
const fresh=()=>({profile:{...defaultProfile},models:[],userItems:[],candidates:[],edits:{},hidden:[],days:{},saved:[],history:{},photos:{},location:'배방읍',autoLocation:true,legacyCount:0});
export const state=fresh();
function readDB(key){return new Promise((resolve,reject)=>{const req=db.transaction('state').objectStore('state').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
function readLocal(name){try{return JSON.parse(localStorage.getItem(name)||'null')}catch{return null}}
export async function load(){
 let saved=readLocal(fallbackKey), legacy;
 try {
  db=await new Promise((resolve,reject)=>{const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>req.result.createObjectStore('state');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const record=await readDB(key);if(record && (!saved || (record.updated||0)>=(saved.updated||0)))saved=record;
  if(!saved)legacy=await readDB('wardrobe');
 }catch{db=null;}
 if(saved){Object.assign(state,saved);state.profile={...defaultProfile,...saved.profile};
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
 legacy=legacy||readLocal('moodrobe.prototype.v1');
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
 const fallback=()=>{try{localStorage.setItem(fallbackKey,JSON.stringify(snapshot));}catch{notify('기기 저장 공간이 부족해요. 이번 변경은 이 창에서만 유지됩니다.');}};
 if(!db){fallback();return;}
 try{
  const tx=db.transaction('state','readwrite');
  tx.objectStore('state').put(snapshot,key);
  tx.onabort=fallback;
  tx.oncomplete=()=>{
   // A previous fallback snapshot may still contain a deleted model or garment.
   const old=readLocal(fallbackKey);
   if(old&&(old.updated||0)<=snapshot.updated){try{localStorage.removeItem(fallbackKey);}catch{}}
  };
 }catch{fallback();}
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
