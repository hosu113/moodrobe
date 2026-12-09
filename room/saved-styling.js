import {categories,normalizeSrc} from './common.js';
import {photoKey} from './fitting.js';
import {savedFits,fitPieces,fitProfile} from './fit-library.js';
import {archivedSlot,classifyGarment} from './garment.js';
import {describeOutfit} from './styling.js';

const tones=[
 [/연청|라이트.?워시/,'#91a8c1'],[/실버|은색/,'#adafb1'],[/차콜|먹색/,'#454447'],
 [/흑청|블랙|검정/,'#2e2d30'],[/인디고|생지|네이비/,'#374359'],[/화이트|백색/,'#eeedeb'],
 [/크림|아이보리/,'#e8e2cf'],[/오트|샌드|베이지/,'#c4b296'],[/브라운|갈색/,'#745849'],
 [/올리브|카키|세이지/,'#797c65'],[/그레이|회색/,'#92918f'],[/블루|하늘|청색/,'#7f9dbb']
];
export const garmentSwatch=item=>/^#[0-9a-f]{3,8}$/i.test(item.swatch||'')?item.swatch:
 tones.find(([pattern])=>pattern.test(item.color||''))?.[1]||tones.find(([pattern])=>pattern.test(item.name))?.[1]||'#98948b';
export function coverPhoto(item){
 const photos=item?.photos||[];
 return normalizeSrc(item?.img)||normalizeSrc(photos.find(p=>p.id===item.coverId)?.src)||
  normalizeSrc(photos.find(p=>p.role==='정면')?.src)||photos.map(p=>normalizeSrc(p.src)).find(Boolean)||'';
}
const revisionOf=item=>String(item?.revision||0);
export function restorePiece(saved,available,evidence=[]){
 const cat=saved.cat||archivedSlot(saved.name);
 const matches=item=>item&&item.name===saved.name&&(!item.cat||item.cat===cat);
 const candidates=[...available,...evidence].filter(matches);
 const exact=candidates.filter(item=>item.id===saved.id&&revisionOf(item)===revisionOf(saved));
 const sameName=candidates.filter(item=>item.id!==saved.id);
 const related=new Set(sameName.map(item=>item.id)).size===1?sameName:[];
 const sources=[saved,...exact,...related];
 const fields={};
 for(const item of [...sources].reverse())for(const [k,v] of Object.entries(item)){
  if(v!=null&&v!==''&&!(Array.isArray(v)&&!v.length))fields[k]=v;
 }
 const img=sources.map(coverPhoto).find(Boolean)||'';
 return {...classifyGarment({cat,name:saved.name}),...fields,id:saved.id,revision:saved.revision,cat,img};
}
function recoverPieces(key,record,byId,available,evidence){
 const tokens=fitPieces(key);
 if(record.items?.length){
  return record.items.filter(i=>i&&i.name).map(i=>restorePiece({...i,
   revision:i.revision??tokens.find(t=>t.id===i.id)?.revision},available,evidence));
 }
 // Keys sort IDs, but the old names array follows the dressing order.
 const names=[...(record.names||[])],parts=[],unmatched=[];
 for(const token of tokens){
  const historic=evidence.find(item=>item?.id===token.id&&revisionOf(item)===token.revision&&(!names.length||names.includes(item.name)));
  const live=historic||byId.get(token.id),index=names.indexOf(live?.name);
  if(live&&(!record.names?.length||index>=0)){
   if(String(live.revision||0)===token.revision)parts.push(live);
   else{
    const name=index>=0?names[index]:live.name,cat=index>=0?archivedSlot(name):live.cat;
    parts.push({...classifyGarment({cat,name}),id:token.id,revision:token.revision,cat,name});
   }
   if(index>=0)names.splice(index,1);
  }else unmatched.push(token);
 }
 for(const [n,name] of names.entries()){
  if(typeof name!=='string'||!name.trim())continue;
  const matches=available.filter(i=>i.name===name);
  const known=matches.length===1?matches[0]:null,cat=known?.cat||archivedSlot(name);
  const token=unmatched.length===1&&names.length===1?unmatched[0]:null;
  parts.push({...classifyGarment({cat,name}),...known,name,cat,
   id:token?.id||'archived-name:'+n+':'+encodeURIComponent(name),revision:token?.revision||'0'});
 }
 return parts.map(item=>restorePiece(item,available,evidence));
}
export function resolveSavedLook(key,record,profile,available,byId=new Map(available.map(i=>[i.id,i])),evidence=[]){
 const original=fitProfile(key);
 const parts=recoverPieces(key,record,byId,available,evidence);
 parts.sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat));
 const design=describeOutfit(parts);
 const complete=design.complete;
 const title=[design.outer||design.top,design.bottom].filter(Boolean).map(i=>i.name).join(' · ')||parts[0]?.name||'저장한 AI 코디';
 const exactModel=key.startsWith(photoKey([],profile)+'|');
 const exactItems=parts.length>0&&parts.length===fitPieces(key).length&&parts.every(i=>{
  const live=byId.get(i.id);return live&&live.name===i.name&&live.cat===i.cat&&String(live.revision||0)===String(i.revision||0);
 });
 return {key,ids:parts.map(i=>i.id),parts,design,title,complete,gender:original.gender,
  original,exactModel,exactItems,editable:exactModel&&exactItems&&new Set(parts.map(i=>i.cat)).size===parts.length,
  rankable:new Set(parts.map(i=>i.cat)).size===parts.length&&parts.some(i=>['아우터','상의','하의','신발'].includes(i.cat))};
}
export function savedLooks(photos,profile,available,evidence=[]){
 const byId=new Map(available.map(i=>[i.id,i]));
 return savedFits(photos).filter(([key])=>fitProfile(key).gender===profile.gender)
  .map(([key,record])=>resolveSavedLook(key,record,profile,available,byId,evidence));
}

// Old photos can reconstruct a missing garment by name. Only a live item
// with the original ID may be brought back into the current wardrobe.
export function availableSavedLook(look,byId){
 return Boolean(look?.parts.length)&&look.parts.every(p=>byId.has(p.id))&&
  fitPieces(look.key).every(p=>byId.has(p.id));
}
