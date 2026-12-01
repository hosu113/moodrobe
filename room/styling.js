import {classifyGarment} from './garment.js';

export function describeOutfit(parts){
 const slot=cat=>parts.find(p=>p.cat===cat);
 const top=slot('상의'),bottom=slot('하의'),shoe=slot('신발'),outer=slot('아우터');
 const warmth=i=>Number(i?.warmth)||2;
 // Approximate outdoor comfort midpoint. Layers contribute more than accessories.
 let ideal=33-3.2*warmth(top)-1.5*warmth(bottom)-(outer?1.5+3.4*warmth(outer):0)-(slot('모자')?.warmth>=4?1:0);
 const weighted=[[top,2],[bottom,2],[shoe,1],[outer,1]].filter(([item])=>item);
 const formal=weighted.reduce((sum,[item,weight])=>sum+(Number(item.formality)||2)*weight,0)/
  Math.max(1,weighted.reduce((sum,[,weight])=>sum+weight,0));
 const layer=outer?.name||'';
 const kind=/패딩|파카|다운|푸퍼/.test(layer)?'insulated':/쉘|윈드|필드|트랙|바람막이/.test(layer)?'shell':
  /코트/.test(layer)?'wool':/블레이저|정장/.test(layer)?'tailored':/데님|트러커/.test(layer)?'denim':
  /가디건|카디건|니트/.test(layer+' '+(top?.name||''))?'knit':/셔츠|블라우스/.test(top?.name||'')?'shirt':ideal>=24?'summer':'cotton';
 if(kind==='wool')ideal+=4;
 if(outer&&['denim','knit','shell'].includes(kind))ideal+=3;
 if(bottom?.kind==='shorts'||/반바지|쇼츠/.test(bottom?.name||''))ideal+=2;
 const styleWeights=new Map();
 for(const [item,weight] of [[outer,3],[top,3],[bottom,2],[shoe,1]]){
  if(!item)continue;
  const style=item.style||classifyGarment(item).style;
  styleWeights.set(style,(styleWeights.get(style)||0)+weight);
 }
 const casualShoe=/스니커|러너|러닝|운동화|워킹/.test(shoe?.name||'');
 const light=/아이보리|크림|오트밀|화이트|연청|베이지/;
 const dark=/블랙|검정|네이비|차콜|생지|흑청/;
 const upperTone=[top?.name,top?.color].join(' '),lowerTone=[bottom?.name,bottom?.color].join(' ');
 const contrast=(light.test(upperTone)&&dark.test(lowerTone))||(dark.test(upperTone)&&light.test(lowerTone));
 const tonal=light.test(upperTone)&&light.test(lowerTone);
 const complete=Boolean(top&&bottom&&shoe);
 const signature=parts.map(i=>[i.cat,i.name,i.color||''].join(':')).sort().join('|');
 return {ideal,kind,styleWeights,formal,top,bottom,shoe,outer,casualShoe,contrast,tonal,complete,signature};
}

// Judge the outfit by the garments actually worn, including older saved looks
// whose only surviving product information is a category and name.
export function isSuitLike({outer,top,bottom,shoe}){
 const tailoring=/블레이[저져]|테일러드\s*(?:재킷|자켓)|정장|턱시도|(?:^|\s)(?:수트|슈트)(?:$|\s|재킷|자켓|셋업|세트)|\b(?:blazer|tuxedo|suit|tailored jacket|sport coat)\b/i;
 if(outer?.kind==='blazer'||[outer,top].some(i=>tailoring.test(i?.name||'')))return true;
 const shirtName=top?.name||'';
 const shirt=['oxford','blouse','stripe','dress-shirt'].includes(top?.kind)||
  (!/티셔츠|스웨트|스웻|맨투맨|데님|오버셔츠|티[ -]?셔츠|t[ -]?shirt|sweatshirt|denim|overshirt/i.test(shirtName)&&/셔츠|블라우스|\b(?:shirt|blouse)\b/i.test(shirtName));
 const bottomName=bottom?.name||'';
 const dressBottom=bottom?.kind==='slacks'||/슬랙스|정장\s*(?:바지|팬츠|치마)|펜슬\s*스커트|\b(?:slacks|dress pants|pencil skirt)\b/i.test(bottomName)||
  ((bottom?.kind==='skirt'||/스커트|치마/.test(bottomName))&&(/A\s*라인|플리츠/i.test(bottomName)||Number(bottom.formality)>=4)&&!/데님|청치마|denim/i.test(bottomName));
 const dressShoe=['derby','loafers','flats','pumps','oxford'].includes(shoe?.kind)||
  /구두|더비|로퍼|메리제인|플랫|펌프스|옥스퍼드|\b(?:loafers?|derb(?:y|ies)|pumps?|dress shoes?)\b/i.test(shoe?.name||'');
 return shirt&&dressBottom&&dressShoe;
}

const occasions = [
  ['면접', /면접|인터뷰/],
  ['발표', /발표|프레젠테이션|피칭/],
  ['상견례', /상견례|부모님.{0,6}(인사|식사)/],
  ['하객', /하객|결혼식|웨딩/]
];
export function occasionFor(text=''){
  return occasions.find(([,pattern])=>pattern.test(text));
}

export function conditions(reading, date, thermal){
  const w=reading?.example ? {} : (reading||{});
  const month=Number(date.slice(5,7));
  const seasonal=[0,1,8,15,20,25,28,28,23,16,8,2];
  const known=Number.isFinite(w.feel);
  const wet=w.label==='비'||w.icon==='rain'||w.rain>=60;
  const snow=w.label==='눈'||w.icon==='snow';
  const swing=Number.isFinite(w.low)&&Number.isFinite(w.high)&&w.high-w.low>=10;
  const feel=(known?w.feel:seasonal[month-1]??16)+Number(thermal||0);
  return {known,wet,snow,swing,feel,windy:w.wind>=6};
}
// A shirt under a cardigan covers the arms. A sleeveless vest on its own does not.
function shortSleeves(item){
 if(!item||/긴\s*팔|긴\s*소매|롱\s*슬리브|long[ -]?sleeve/i.test(item.name))return false;
 return ['tee','tank','polo','vest'].includes(item.kind)||
  /반\s*팔|반\s*소매|민소매|나시|탱크\s*톱|슬리브리스|조끼|베스트|티셔츠|카라\s*티|폴로|피케|short[ -]?sleeve|sleeveless|tank top|t[ -]?shirt|\b(?:polo|tee|vest)\b/i.test(item.name);
}
export function uncoveredInCoolWeather({outer,top,bottom},feel){
 if(feel>=18)return 0;
 const arms=shortSleeves(top)&&(!outer||shortSleeves(outer));
 const legs=bottom?.kind==='shorts'||/반바지|쇼츠|(?:숏|쇼트|하프)\s*팬츠|버뮤다|\bshorts\b/i.test(bottom?.name||'');
 return Number(arms)+Number(legs);
}
// Distance outside this outfit's useful temperature range. Keep the closest
// available choice when item locks or a small wardrobe leave no exact fit.
export function temperatureMismatch(design,feel){
 const {ideal,outer,top}=design;
 const coldTolerance=feel<=0?8:6;
 const winterOuter=outer&&(Number(outer.warmth)>=4||design.kind==='insulated'||design.kind==='wool');
 const warmTolerance=feel<=7&&winterOuter?10:7;
 const distance=Math.max(0,ideal-feel-coldTolerance,feel-ideal-warmTolerance);
 if(feel<=0&&!winterOuter)return distance+10;
 if(feel<=7&&!winterOuter&&!(outer?.warmth>=3&&top?.warmth>=3))return distance+6;
 if(feel<10&&!outer)return distance+3;
 return distance;
}
// Use the date only as a tiebreaker between looks with similar weather suitability.
function variation(key,date){
  let bits=2166136261;
  for(const c of key+date)bits=Math.imul(bits^c.charCodeAt(0),16777619);
  return (bits>>>0)/4294967296*.025;
}
export const targetFormality={면접:4.6,발표:3.6,상견례:3.7,하객:4.2};
export const casualDay=/등교|통학|수업|캠퍼스|여행|산책/;
export const dateDay=/데이트|소개팅|전시|카페/;
const officeDay=/출근|회의|미팅/;
const outsideDay=/등산|캠핑|트레킹|야외|고프코어/;

export function occasionScore(d,comment){
 const occasion=occasionFor(comment)?.[0];
 const shirt=/셔츠|블라우스/.test(d.top?.name||'')&&!/티셔츠|스웨트셔츠/.test(d.top?.name||'');
 const dressShoe=/구두|더비|로퍼|플랫|메리제인|펌프스/.test(d.shoe?.name||'');
 if(occasion){
  const gap=Math.abs(d.formal-targetFormality[occasion]);
  const score=28-12*gap+(dressShoe?4:0);
  switch(occasion){
   case '면접':return score+(d.kind==='tailored'?12:0)+(shirt?8:0)-(d.casualShoe?6:0);
   case '발표':{
    const upperFocus=shirt&&/블루|스트라이프/.test(d.top.name);
    return score+(shirt?9:0)+(upperFocus?9:0)+(d.contrast?3:0);
   }
   case '상견례':return score+(d.kind==='knit'?9:0)+(d.tonal?3:0);
   case '하객':{
    const muted=/네이비|차콜|블랙|플럼|브라운/.test([d.outer?.color||d.top?.color,d.bottom?.color].join(' '));
    return score+(muted?8:0)+(d.kind==='tailored'||/블라우스/.test(d.top?.name||'')?6:0)+(/니트|블라우스/.test(d.top?.name||'')?9:0)+(d.shoe?.kind==='derby'?2:0);
   }
  }
 }
 if(outsideDay.test(comment))return (d.kind==='shell'?14:0)+(d.casualShoe||d.shoe?.kind==='boots'?7:0);
 if(dateDay.test(comment))return 17-8*Math.abs(d.formal-3.2)+(d.tonal||d.contrast?3:0)+(['knit','wool'].includes(d.kind)?5:0);
 if(officeDay.test(comment))return 17-9*Math.abs(d.formal-3.8)+(shirt?4:0)+(/슬랙스|치노/.test(d.bottom?.name||'')?4:0);
 if(casualDay.test(comment))return (d.casualShoe?10:2)-3*Math.abs(d.formal-2);
 return 0;
}

// Both photo sources are scored solely from the garments the user would wear.
export function scoreLook(d,{comment='',mood='알아서',weather,date,thermal=0}){
 const c=conditions(weather,date,thermal),kind=d.kind;
 let score=-Math.abs(c.feel-d.ideal)*1.7+variation(d.signature,date);
 if(!d.complete)score-=16;
 if(c.feel<=7&&kind==='insulated')score+=5;
 if(c.feel>=23&&kind==='insulated')score-=23;
 if(c.feel<=3&&!d.outer)score-=10;
 if(c.snow)score+=kind==='insulated'?7:kind==='wool'?3:0;
 if(c.wet)score+=kind==='shell'?10:['knit','wool','denim'].includes(kind)?-3:0;
 if((c.snow||c.wet)&&/메시|메쉬|스웨이드|샌들/.test(d.shoe?.name||''))score-=6;
 if(c.windy&&c.feel<20)score+=['insulated','shell','wool'].includes(kind)?5:-1;
 if(c.swing&&c.feel>=8&&c.feel<=23&&d.outer)score+=3;
 const total=[...d.styleWeights.values()].reduce((sum,weight)=>sum+weight,0);
 if(total)score+=22*(d.styleWeights.get(mood)||0)/total;
 const clothes=[d.outer?.name,d.top?.name,d.bottom?.name].join(' ');
 if(mood==='미니멀'){
  if(/그래픽|카고|트랙|필드|바시티/.test(clothes))score-=7;
  else if(/슬랙스|골지|크루넥|단색/.test(clothes))score+=4;
 }
 if(mood==='고프코어')score+=(kind==='shell'?10:0)+(/카고|테크/.test(clothes)?4:0);
 if(mood==='스트릿'&&/후드|바시티|그래픽|트랙/.test(clothes))score+=4;
 if(!comment&&mood==='알아서'&&d.formal>4)score-=4;
 score+=occasionScore(d,comment);
 if(/패딩|너무 추워/.test(comment)&&kind==='insulated')score+=18;
 if(/반바지|쇼츠|더워/.test(comment)&&d.ideal>=24)score+=16;
 if(/코트/.test(comment)&&kind==='wool')score+=16;
 if(/(정장|블레이저)\s*(말고|없이|빼)/.test(comment)&&kind==='tailored')score-=150;
 return score;
}
