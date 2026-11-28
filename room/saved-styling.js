import {categories} from './common.js';
import {photoKey} from './fitting.js';
import {savedFits,fitPieces,fitProfile} from './fit-library.js';
import {archivedSlot,classifyGarment} from './garment.js';
import {describeOutfit,moodNote,conditions,occasionFor,weatherTip,targetFormality,casualDay,dateDay} from './styling.js';

function recoverPieces(key,record,byId,available){
 const tokens=fitPieces(key);
 if(record.items?.length){
  return record.items.filter(i=>i&&i.name).map(i=>{
   const live=byId.get(i.id);
   const same=live&&String(i.revision||0)===String(live.revision||0);
   return {...(same?live:{}),...i,img:i.img||(same?live.img:'')};
  });
 }
 // Keys sort IDs, but the old names array follows the dressing order.
 const names=[...(record.names||[])],parts=[],unmatched=[];
 for(const token of tokens){
  const live=byId.get(token.id),index=names.indexOf(live?.name);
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
 return parts;
}
export function resolveSavedLook(key,record,profile,available,byId=new Map(available.map(i=>[i.id,i]))){
 const original=fitProfile(key);
 const parts=recoverPieces(key,record,byId,available);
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
  rankable:parts.some(i=>['아우터','상의','하의','신발'].includes(i.cat))};
}
export function savedLooks(photos,profile,available){
 const byId=new Map(available.map(i=>[i.id,i]));
 return savedFits(photos).filter(([key])=>fitProfile(key).gender===profile.gender)
  .map(([key,record])=>resolveSavedLook(key,record,profile,available,byId));
}

export function outfitStyleNote(look,{weather,date,thermal,comment='',mood,plan}){
 const d=look.design;
 const hours=(plan||[]).map(e=>({label:e.time+' '+(e.description||e.activity),feel:weather?.hourlyFeels?.[Number(e.time.slice(0,2))]}));
 const readings=weather?.example?[]:hours.filter(e=>Number.isFinite(e.feel));
 const coldest=readings.length?Math.min(...readings.map(e=>e.feel)):weather?.feel;
 const c=conditions({...weather,feel:coldest},date,thermal);
 const weatherLabel=readings.length?readings.map(e=>e.label+' 체감 '+e.feel+'°C').join(' / '):
  [hours.map(e=>e.label).join(' / '),c.known?'체감 '+coldest+'°C':'계절 기준'].filter(Boolean).join(' · ');
 if(!look.rankable)return '이 사진에는 날씨 추천에 필요한 옷 정보가 남아 있지 않아요. 원하는 날에 직접 선택할 수 있어요.';
 if(!look.complete){
  const anchor=d.outer||d.top||d.bottom||d.shoe;
  const verdict=c.feel>d.ideal+7?'따뜻한 시간에는 조금 더울 수 있어요.':c.feel<d.ideal-7?'야외에서는 한 겹 더 챙기세요.':'이날 기온에 어울려요.';
  return weatherLabel+' · '+anchor.name+' 기준이에요. '+verdict+(occasionFor(comment)&&d.formal<3?' 격식을 갖춰야 하는 일정에는 더 단정한 조합을 권해요.':'');
 }
 let layer;
 if(c.feel>d.ideal+7)layer=d.outer?d.outer.name+'까지 입으면 더울 수 있어 실내에서는 벗어 두세요.':'더운 시간에는 좀 더 얇은 상의가 편해요.';
 else if(c.feel<d.ideal-7)layer=d.outer?'오래 밖에 있다면 안에 한 겹 더 받쳐 입으세요.':'이 조합만으로는 쌀쌀하니 겉옷을 챙기세요.';
 else layer=d.outer?'밖에서는 '+d.outer.name+'까지, 실내에서는 '+d.top.name+' 한 겹으로 입기 좋아요.':d.top.name+' 한 겹으로 가볍게 입기 좋아요.';
 const caption=plan?plan.map(e=>e.description||e.activity).join(' · '):comment;
 const occasion=occasionFor(caption)?.[0];
 let style;
 if(occasion)style=d.formal<targetFormality[occasion]-.55?occasion+'에는 조금 캐주얼해요. 더 단정한 코디도 함께 살펴보세요.':occasion+'에는 '+d.bottom.name+'에 '+d.shoe.name+' 조합으로 단정하게 마무리하세요.';
 else if(plan&&casualDay.test(caption)&&dateDay.test(caption))style=d.casualShoe?'낮에는 '+d.shoe.name+'로 움직이기 편하고, 저녁에는 '+d.top.name+'의 밑단을 정리해 허리선을 살릴 수 있어요.':'낮에는 활동성을, 저녁에는 '+d.bottom.name+'의 선을 살린 단정한 인상을 고려한 조합이에요.';
 else if(casualDay.test(caption)&&d.casualShoe)style='이동이 많은 일정에는 '+d.shoe.name+' 조합이 잘 어울려요.';
 else if(dateDay.test(caption))style='약속에는 '+d.bottom.name+'의 밑단을 정리해 '+d.shoe.name+'의 앞코가 살짝 보이게 입어 보세요.';
 else if(d.contrast)style=d.top.name+'와 '+d.bottom.name+'의 밝기 차이가 상하의 경계를 살려 줘요.';
 else if(d.tonal)style=d.top.name+'와 '+d.bottom.name+'의 밝은 톤이 이어져 부드러운 인상을 줘요.';
 else if(/와이드|데님|치노|슬랙스/.test(d.bottom.name))style=d.bottom.name+' 밑단은 신발 위에 살짝 닿게 두면 다리선이 깔끔해요.';
 else style=d.top.name+'의 앞자락만 가볍게 정리해 하의의 허리선을 살려 보세요.';
 const tip=weatherTip(weather,date,thermal,null,look.parts);
 return [weatherLabel+' · '+layer,style,moodNote(d,mood),tip].filter(Boolean).join(' ');
}
