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

function occasionScore(d,comment){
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
 if(dateDay.test(comment))return 17-8*Math.abs(d.formal-3.2)+(d.tonal||d.contrast?3:0);
 if(officeDay.test(comment))return 17-9*Math.abs(d.formal-3.8);
 if(casualDay.test(comment))return (d.casualShoe?10:2)-3*Math.abs(d.formal-2);
 return 0;
}

export function moodNote(d,mood){
 if(!mood||mood==='알아서')return '';
 const anchor=[d.outer,d.top,d.bottom,d.shoe].find(i=>i&&(i.style||classifyGarment(i).style)===mood);
 return anchor?mood+' 분위기를 살리는 아이템은 '+anchor.name+'예요.':'';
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
export function weatherTip(reading,date,thermal,occasion,items=[]){
  const c=conditions(reading,date,thermal);
  if(!c.known)return '';
  if(occasion){
    if(c.feel<=7||c.snow)return '이동할 때는 두꺼운 외투를 더하고 실내에서 벗어 주세요.';
    if(c.feel>=26&&items.some(i=>i.cat==='아우터'))return '더운 길에서는 겉옷을 손에 들고 실내에서 걸쳐도 좋아요.';
  }
  if(c.snow)return '눈길에서는 밑창의 접지력을 먼저 확인하세요.';
  if(c.wet&&items.some(i=>i.kind==='skirt'||i.kind==='shorts'))return '비 오는 날에는 물에 젖어 미끄럽지 않도록 신발 밑창을 확인하세요.';
  if(c.wet)return '비가 오는 날엔 바짓단이 땅에 닿지 않도록 한 번 접어 주세요.';
  if(c.windy&&c.feel<16)return '바람이 강해 목과 손목 사이로 찬 공기가 들지 않게 여며 주세요.';
  if(c.swing)return items.some(i=>i.cat==='아우터')?'일교차가 커요. 낮에는 겉옷을 열고 저녁에는 여며 입으세요.':'저녁까지 나가 있다면 얇은 겉옷을 한 겹 더 챙기면 좋아요.';
  return '';
}
