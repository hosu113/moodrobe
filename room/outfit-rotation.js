import {conditions,occasionFor,targetFormality} from './styling.js';
import {moodAffinity} from './mood-outfits.js';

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
  const offMood=moodAffinity(d,context.mood)<moodAffinity(best.design,context.mood)-10;
  if(entry!==best&&(entry.score<best.score-18||best.design.complete&&!d.complete||tooLight||tooHeavy||tooCasual||offMood)){
   rest.push(entry);continue;
  }
  const {penalty,age}=overlap(d,previous,locks);
  suitable.push({entry,age,score:entry.score-penalty});
 }
 suitable.sort((a,b)=>b.age-a.age||b.score-a.score);
 return [...suitable.map(x=>x.entry),...rest];
}
