import {scoreLook} from './styling.js';

export const otherActivity='기타';
export const activityTextLimit=80;
export const activities=['수업','소개팅','면접','발표','상견례','하객','출근','여행','야외 활동',otherActivity];
// Desired formality (1–5) and how much footwear comfort matters for this event.
const needs={
 '수업':[2,1], '소개팅':[3.4,.45], '면접':[4.8,.15], '발표':[3.7,.55],
 '상견례':[4,.35], '하객':[4.5,.35], '출근':[3.5,.75], '여행':[2,1], '야외 활동':[1.6,1], [otherActivity]:[2.8,.6]
};
const walking={runners:1,sneakers:1,flats:.8,loafers:.7,boots:.55,derby:.5};
const customContexts=[
 ['면접',/면접|인터뷰/],['하객',/하객|예식|결혼식/],['상견례',/상견례|부모님.{0,6}인사/],
 ['발표',/발표|피칭|학회/],['야외 활동',/야외|등산|산책|캠핑|트레킹|피크닉|운동회/],
 ['수업',/수업|강의|실습|등교|시험|스터디/],['출근',/출근|회의|미팅|인턴/],
 ['소개팅',/소개팅|데이트/],['여행',/여행|관광/]
];
function planEvent(activity,time,description){
 if(!activities.includes(activity))throw Error('두 일정을 선택해 주세요.');
 if(activity!==otherActivity)return {activity,time};
 const text=String(description??'').trim();
 if(!text||text.length>activityTextLimit)throw Error('기타 일정 이름을 1~'+activityTextLimit+'자로 입력해 주세요.');
 return {activity,time,description:text};
}
export function makePlan(first,firstTime,second,secondTime,firstText='',secondText=''){
 if(![firstTime,secondTime].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))throw Error('두 일정의 시간을 선택해 주세요.');
 if(secondTime<=firstTime)throw Error('두 번째 일정은 첫 일정보다 늦게 설정해 주세요.');
 return [planEvent(first,firstTime,firstText),planEvent(second,secondTime,secondText)];
}
const eventName=e=>e.activity===otherActivity?e.description||otherActivity:e.activity;
export const planLabel=plan=>plan.map(e=>e.time+' '+eventName(e)).join(' · ');
function atHour(weather,event){
 const feel=weather?.hourlyFeels?.[Number(event.time.slice(0,2))];
 return Number.isFinite(feel)?{...weather,feel}:weather;
}
export function scorePlan(design,plan,parts,context){
 if(!parts.length)return -Infinity;
 const clothes=parts.filter(i=>i.cat!=='모자'&&i.cat!=='가방');
 const formal=clothes.reduce((n,i)=>n+(i.formality||2),0)/Math.max(1,clothes.length);
 const shoe=parts.find(i=>i.cat==='신발');
 const scores=plan.map(e=>{
  const activity=e.activity===otherActivity?(customContexts.find(([,pattern])=>pattern.test(e.description))?.[0]||otherActivity):e.activity;
  const [target,walk]=needs[activity]||needs[otherActivity];
  const comment=(activity==='소개팅'?'데이트':activity)+(e.activity===otherActivity?' '+eventName(e):'');
  const weather=atHour(context.weather,e);
  const comfort=scoreLook(design,{...context,weather,comment:''});
  const specific=scoreLook(design,{...context,weather,comment})-comfort;
  // Campus clothing can be dressier than usual. Falling below an interview dress code matters much more.
  const formalityGap=formal<target?(target-formal)*(activity==='면접'?29:14):(formal-target)*(walk>=.9?3:7);
  const occasionBonus=activity==='소개팅'||activity==='면접'?Math.min(21,specific):Math.min(12,specific);
  return comfort-formalityGap+walk*((walking[shoe?.kind]??.6)-.6)*20+Math.max(-10,occasionBonus);
 });
 // A poor match for either appointment should count more than excelling at just one.
 return Math.min(...scores)*.7+(scores[0]+scores[1])*.15;
}
export function planReason(plan,parts,weather){
 const shoes=parts.find(i=>i.cat==='신발'),bottom=parts.find(i=>i.cat==='하의'),layer=parts.find(i=>i.cat==='아우터');
 const fixed=[bottom?.name,shoes?.name].filter(Boolean).join(' · ');
 const readings=plan.filter(e=>Number.isFinite(weather?.hourlyFeels?.[Number(e.time.slice(0,2))])).map(e=>e.time+' 체감 '+atHour(weather,e).feel+'°C');
 return planLabel(plan)+'에 한 벌로 입는 조합이에요. '+(fixed?fixed+' 조합을 하루 종일 유지하세요. ':'')+(layer?layer.name+'은 실내에서 벗고 이동할 때 다시 걸칠 수 있어요. ':'')+readings.join(' / ');
}
