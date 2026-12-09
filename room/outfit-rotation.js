import {events,signature} from './common.js';
import {atHour} from './day-plan.js';
import {conditions,matchesDressCode,moodAffinity,occasionFor,occasionScore,targetFormality,temperatureMismatch,uncoveredInCoolWeather} from './styling.js';

// The oldest entry comes first. Missing dates occupy a slot, too.
export const rotationDays=4;
const mainSlots=['outer','top','bottom'];
const slots=[...mainSlots,'shoe'];
const weights={outer:8,top:9,bottom:6,shoe:2};
const recency=[1,.65,.4,.2];

function sameItem(a,b){
 return Boolean(a&&b&&((a.id&&a.id===b.id)||(a.name&&a.name===b.name&&a.cat===b.cat&&(!a.color||!b.color||a.color===b.color))));
}
function overlap(design,previous,locks){
 let penalty=0,age=rotationDays;
 for(let offset=0;offset<previous.length;offset++){
  const prior=previous[previous.length-1-offset];
  if(!prior)continue;
  // Changing only a hat or shoes still reads as the same outfit.
  if(mainSlots.every(slot=>(!design[slot]&&!prior[slot])||sameItem(design[slot],prior[slot])))age=Math.min(age,offset);
  for(const slot of slots){
   const item=design[slot];
   if(item&&!locks.includes(item.id)&&sameItem(item,prior[slot]))penalty+=weights[slot]*recency[offset];
  }
 }
 return {penalty,age};
}
// Rotate within looks that can serve the same day. Keep the original ordering
// outside that group for someone explicitly cycling through alternatives.
export function orderForDate(ranked,previous,context,locks=[]){
 ranked.sort((a,b)=>b.score-a.score);
 if(ranked.length<2||!previous.some(Boolean))return ranked;
 const best=ranked[0],current=conditions(context.weather,context.date,context.thermal);
 const formal=targetFormality[occasionFor(context.comment)?.[0]];
 const suitable=[],rest=[];
 for(const entry of ranked){
  const d=entry.design;
  const tooLight=current.feel<=5&&best.design.outer&&(!d.outer||d.ideal>Math.max(best.design.ideal,current.feel+10,10));
  const tooHeavy=current.feel>=26&&d.ideal<Math.min(22,best.design.ideal);
  const tooCasual=formal&&best.design.formal>=formal-.85&&d.formal<formal-.85;
  if(entry!==best&&(entry.score<best.score-18||best.design.complete&&!d.complete||tooLight||tooHeavy||tooCasual)){
   rest.push(entry);continue;
  }
  const {penalty,age}=overlap(d,previous,locks);
  suitable.push({entry,age,score:entry.score-penalty});
 }
 suitable.sort((a,b)=>b.age-a.age||b.score-a.score);
 return [...suitable.map(x=>x.entry),...rest];
}

function recommendationPool(entries,context){
 const {plan,weather,date,thermal}=context;
 if(entries.length<2)return entries;
 const readings=plan?.length?plan.map(event=>atHour(weather,event)):[weather];
 const temperatures=readings.map(reading=>conditions(reading,date,thermal).feel);
 const feel=Math.min(...temperatures);
 const complete=entries.filter(e=>e.design.complete);
 let pool=complete.length?complete:entries;
 const coverage=pool.map(e=>uncoveredInCoolWeather(e.design,feel));
 const leastExposed=Math.min(...coverage);
 pool=pool.filter((_,i)=>coverage[i]===leastExposed);
 // Keep the outfits with enough coverage and layers for every appointment.
 const gaps=pool.map(({design})=>Math.max(...temperatures.map(t=>temperatureMismatch(design,t))));
 const nearestRange=Math.min(...gaps);
 return pool.filter((_,i)=>gaps[i]<=nearestRange+1);
}

function preferDifferentOutfit(entries,previousCore){
 if(!previousCore||entries.length<2)return entries;
 const key=({design})=>corePieces([design.outer,design.top,design.bottom].filter(Boolean));
 if(key(entries[0])!==previousCore)return entries;
 const other=entries.findIndex(entry=>key(entry)!==previousCore&&entry.score>=entries[0].score-12);
 return other<1?entries:[entries[other],...entries.slice(0,other),...entries.slice(other+1)];
}

export function corePieces(parts){
 return signature(parts.filter(p=>['아우터','상의','하의'].includes(p.cat)).map(p=>p.id));
}
export function rankForDay(entries,recent,context,locks,preferences){
 entries=entries.filter(({design})=>matchesDressCode(design,context));
 if(preferences)entries=recommendationPool(entries,context);
 if(entries.length<2)return entries;
 const {comment,plan,mood}=context;
 const occasion=occasionFor(comment);
 let preferred=entries;
 if(!plan&&(occasion||events.includes(comment))){
  const complete=entries.filter(e=>e.design.complete),pool=complete.length?complete:entries;
  const suitability=new Map(pool.map(e=>[e,occasionScore(e.design,comment)]));
  const best=Math.max(...suitability.values());
  preferred=pool.filter(e=>suitability.get(e)>=best-6);
 }
 if(preferences?.preferMood&&mood&&mood!=='알아서'&&!plan){
  const matches=preferred.map(e=>moodAffinity(e.design,mood)+(e.p.mood===mood?10:0));
  const best=Math.max(...matches);
  preferred=preferred.filter((_,i)=>matches[i]>=best-5);
 }
 const selected=new Set(preferred);
 const ranked=orderForDate(preferred,recent,context,locks);
 const first=preferDifferentOutfit(ranked,occasion?null:preferences?.previousCore);
 if(selected.size===entries.length)return first;
 return [...first,...orderForDate(entries.filter(e=>!selected.has(e)),recent,context,locks)];
}
