import {categories,findPreset,normalizeSrc} from './common.js';
import {photoKey} from './fitting.js';
import {savedFits,fitPieces,fitProfile} from './fit-library.js';
import {archivedSlot,classifyGarment} from './garment.js';
import {describeOutfit,occasionFor,casualDay,dateDay} from './styling.js';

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

// Render older photos and diary entries from their garments instead of replaying
// a paragraph that may contain the forecast from the day the image was made.
export function outfitStyleNote(look,{comment='',plan}={}){
 const d=look.design,top=d.top?.name||'',bottom=d.bottom?.name||'';
 const caption=plan?.map(e=>e.description||e.activity).join(' · ')||comment;
 const occasion=occasionFor(caption)?.[0],shirt=/셔츠|블라우스/.test(top)&&!/티셔츠|스웨트셔츠/.test(top);
 if(!d.top&&!d.bottom&&!d.shoe&&!d.outer)return look.parts.some(i=>i.cat==='모자')?'모자의 색을 상의에 한 번 더 쓰면 통일감이 생겨요.':'사진에 옷 정보가 남아 있지 않아요.';
 if(occasion==='면접'&&shirt&&d.kind==='tailored')return '셔츠 깃을 재킷 안에 넣으면 목선이 단정해요.';
 if(occasion==='발표'&&shirt)return '셔츠 소매 끝을 정리하면 발표할 때 손동작이 깔끔해 보여요.';
 if(occasion==='상견례'&&d.kind==='knit')return '부드러운 니트 짜임이 첫인상을 한결 편안하게 해요.';
 if(occasion==='하객'&&d.kind==='tailored')return '재킷 단추는 서 있을 때 잠그고, 앉을 때 풀어 자연스럽게 입으세요.';
 if(plan&&casualDay.test(caption)&&dateDay.test(caption)&&d.casualShoe&&d.top)
  return '낮에는 운동화로 편하게, 저녁엔 상의 앞자락을 넣어 허리선을 살려요.';
 const preset=findPreset(look.parts.map(i=>i.id));
 if(preset&&look.parts.every(i=>!Number(i.revision)))return preset.reason;
 if(/후드|후디/.test(top)&&/연청|라이트 워시/.test(bottom)&&/블랙|차콜|검정/.test(top+' '+d.top.color))
  return '짙은 후디에 연청을 입으면 데님의 밝은 색이 살아나요.';
 if(/케이블/.test(top)&&/치노/.test(bottom)&&d.tonal)return '니트와 치노의 밝은 톤이 자연스럽게 이어져요.';
 if(d.kind==='insulated'&&/니트/.test(top))return '패딩 앞을 살짝 열어 니트의 짜임을 살려 보세요.';
 if(d.kind==='insulated'&&/와이드/.test(bottom))return '와이드 팬츠 밑단을 신발 위에 맞추면 패딩 차림이 덜 부해 보여요.';
 if(d.kind==='tailored'&&d.top)return '재킷 깃이 뜨지 않게 안쪽 상의의 목선을 정리하세요.';
 if(d.contrast)return '상의를 살짝 넣으면 상하의 색 대비와 허리선이 살아나요.';
 if(d.tonal)return '밝은 상하의를 한 톤으로 이어 부드러운 인상을 줘요.';
 if(/와이드|슬랙스|데님|치노/.test(bottom)&&d.shoe)return '바짓단이 신발 위에 살짝 닿게 맞추면 다리선이 깔끔해요.';
 if(/스커트|치마/.test(bottom)&&d.top)return '상의를 허리선에 맞추면 스커트 실루엣이 살아나요.';
 if(d.outer&&d.top)return '겉옷 앞을 살짝 열어 안쪽 상의가 보이게 입어 보세요.';
 if(d.top&&d.bottom)return '상의 앞자락을 살짝 넣어 허리선을 잡아 보세요.';
 if(d.bottom)return '하의의 허리 위치를 먼저 맞추면 전체 비율을 잡기 쉬워요.';
 if(d.top)return '상의의 어깨선과 소매 끝을 정리해 보세요.';
 if(d.outer)return '겉옷의 어깨선과 소매 길이를 먼저 맞춰 보세요.';
 return '신발의 앞코가 보이도록 하의 길이를 맞춰 보세요.';
}
