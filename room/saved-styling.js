import {categories} from './common.js';
import {photoKey} from './fitting.js';
import {savedFits,fitPieces} from './fit-library.js';
import {conditions,occasionFor,weatherTip,targetFormality,casualDay,dateDay} from './styling.js';

const essentials=['상의','하의','신발'];
function describe(parts){
 const slot=cat=>parts.find(p=>p.cat===cat);
 const top=slot('상의'),bottom=slot('하의'),shoe=slot('신발'),outer=slot('아우터');
 const warmth=i=>Number(i?.warmth)||2;
 // Approximate outdoor comfort midpoint. Layers contribute more than accessories.
 const ideal=33-3.2*warmth(top)-1.5*warmth(bottom)-(outer?1.5+3.4*warmth(outer):0)-(slot('모자')?.warmth>=4?1:0);
 const formal=(Number(top.formality||2)*2+Number(bottom.formality||2)*2+Number(shoe.formality||2)+(outer?Number(outer.formality||2):0))/(outer?6:5);
 const layer=outer?.name||'';
 const kind=/패딩|파카|다운|푸퍼/.test(layer)?'insulated':/쉘|윈드|필드|트랙|바람막이/.test(layer)?'shell':
  /코트/.test(layer)?'wool':/블레이저|정장/.test(layer)?'tailored':/데님|트러커/.test(layer)?'denim':
  /가디건|카디건|니트/.test(layer+' '+top.name)?'knit':/셔츠|블라우스/.test(top.name)?'shirt':ideal>=24?'summer':'cotton';
 const styles=parts.filter(i=>i.cat!=='모자'&&i.cat!=='가방').map(i=>i.style).filter(Boolean);
 const counts=new Map();for(const style of styles)counts.set(style,(counts.get(style)||0)+1);
 const styleOrder=[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a));
 const casualShoe=/스니커|러너|러닝|운동화|워킹/.test(shoe.name);
 const light=/아이보리|크림|오트밀|화이트|연청|베이지/;
 const dark=/블랙|검정|네이비|차콜|생지|흑청/;
 const upperTone=[top.name,top.color].join(' '),lowerTone=[bottom.name,bottom.color].join(' ');
 const contrast=(light.test(upperTone)&&dark.test(lowerTone))||(dark.test(upperTone)&&light.test(lowerTone));
 const tonal=light.test(upperTone)&&light.test(lowerTone);
 return {ideal,kind,styles:styleOrder,formal,top,bottom,shoe,outer,casualShoe,contrast,tonal};
}

export function savedLooks(photos,profile,available){
 const prefix=photoKey([],profile)+'|';
 const byId=new Map(available.map(i=>[i.id,i]));
 const looks=[];
 for(const [key] of savedFits(photos)){
  if(!key.startsWith(prefix))continue;
  const tokens=fitPieces(key),parts=tokens.map(p=>byId.get(p.id));
  if(!parts.every((i,n)=>i&&String(i.revision||0)===tokens[n].revision&&(!i.gender||i.gender==='공용'||i.gender===profile.gender)))continue;
  const slots=new Set(parts.map(i=>i.cat));
  if(!essentials.every(cat=>slots.has(cat))||slots.size!==parts.length)continue;
  parts.sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat));
  const design=describe(parts);
  const title=[design.outer||design.top,design.bottom].map(i=>i.name).join(' · ');
  looks.push({key,ids:parts.map(i=>i.id),parts,design,title,gender:profile.gender});
 }
 return looks;
}

export function savedStyleNote(look,{weather,date,thermal,comment='',plan}){
 const d=look.design;
 const hours=(plan||[]).map(e=>({label:e.time+' '+(e.description||e.activity),feel:weather?.hourlyFeels?.[Number(e.time.slice(0,2))]}));
 const readings=weather?.example?[]:hours.filter(e=>Number.isFinite(e.feel));
 const coldest=readings.length?Math.min(...readings.map(e=>e.feel)):weather?.feel;
 const c=conditions({...weather,feel:coldest},date,thermal);
 const weatherLabel=readings.length?readings.map(e=>e.label+' 체감 '+e.feel+'°C').join(' / '):
  [hours.map(e=>e.label).join(' / '),c.known?'체감 '+coldest+'°C':'계절 기준'].filter(Boolean).join(' · ');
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
 return [weatherLabel+' · '+layer,style,tip].filter(Boolean).join(' ');
}
