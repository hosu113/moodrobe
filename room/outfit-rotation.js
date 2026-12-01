import {events,findPreset,signature} from './common.js';
import {atHour} from './day-plan.js';
import {conditions,isSuitLike,occasionFor,occasionScore,targetFormality,temperatureMismatch,uncoveredInCoolWeather} from './styling.js';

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

function recommendationPool(entries,context,{preferMood,previousCore}){
 const {mood,comment,plan,weather,date,thermal}=context;
 if(mood==='알아서')entries=entries.filter(({design})=>!isSuitLike(design));
 if(entries.length<2)return entries;
 const readings=plan?.length?plan.map(event=>atHour(weather,event)):[weather];
 const temperatures=readings.map(reading=>conditions(reading,date,thermal).feel);
 const feel=Math.min(...temperatures);
 const complete=entries.filter(e=>e.design.complete);
 let pool=complete.length?complete:entries;
 const coverage=pool.map(e=>uncoveredInCoolWeather(e.design,feel));
 const leastExposed=Math.min(...coverage);
 pool=pool.filter((_,i)=>coverage[i]===leastExposed);
 // Evaluate the actual garments before variety, dress code or mood can exclude
 // the only outfit warm enough for either appointment.
 const gaps=pool.map(({design})=>Math.max(...temperatures.map(t=>temperatureMismatch(design,t))));
 const nearestRange=Math.min(...gaps);
 pool=pool.filter((_,i)=>gaps[i]===nearestRange);
 if(previousCore){
  const other=pool.filter(({design:d})=>corePieces([d.outer,d.top,d.bottom].filter(Boolean))!==previousCore);
  if(other.length)pool=other;
 }
 if(!preferMood||!mood||mood==='알아서'||plan||events.includes(comment))return pool;
 // Only force an exact mood when it has a reasonably comfortable outfit.
 // Otherwise score the full pool by the style of its actual garments.
 const nearest=Math.min(...pool.map(e=>Math.abs(e.design.ideal-feel)));
 const matches=pool.filter(({p,design})=>{
  if(Math.abs(design.ideal-feel)>Math.max(8,nearest+4))return false;
  const preset=p.mood?p:p.exactItems&&findPreset(p.ids);
  if(preset)return preset.mood===mood;
  const weights=design.styleWeights;
  return weights.get(mood)>0&&weights.get(mood)===Math.max(...weights.values());
 });
 return matches.length?matches:pool;
}
export function corePieces(parts){
 return signature(parts.filter(p=>['아우터','상의','하의'].includes(p.cat)).map(p=>p.id));
}
export function rankForDay(entries,recent,context,locks,preferences){
 if(preferences)entries=recommendationPool(entries,context,preferences);
 if(!events.includes(context.comment)||context.plan)return orderForDate(entries,recent,context,locks);
 const complete=entries.filter(e=>e.design.complete),pool=complete.length?complete:entries;
 const suitability=new Map(pool.map(e=>[e,occasionScore(e.design,context.comment)]));
 const best=Math.max(...suitability.values());
 const suitable=entries.filter(e=>suitability.has(e)&&suitability.get(e)>=best-5);
 const preferred=new Set(suitable);
 return [...orderForDate(suitable,recent,context,locks),...orderForDate(entries.filter(e=>!preferred.has(e)),recent,context,locks)];
}
