// Outdoor comfort for a complete look, before the wearer's temperature adjustment.
// The midpoints distinguish, for example, a lined puffer from an open cardigan.
const looks = {
  puffer:      [-3, ['스트릿', '꾸안꾸'], 'insulated'],
  coat:        [5,  ['클래식', '미니멀'], 'wool'],
  'm-trucker': [10, ['시티보이', '스트릿'], 'denim'],
  field:       [13, ['고프코어', '시티보이'], 'shell'],
  'm-layer':   [16, ['미니멀', '시티보이'], 'knit'],
  campus:      [18, ['꾸안꾸', '스트릿'], 'cotton'],
  tailored:    [15, ['클래식'], 'tailored'],
  'm-polo':    [28, ['미니멀', '꾸안꾸'], 'summer'],
  'm-talk':    [22, ['미니멀', '시티보이'], 'shirt'],
  'm-family':  [16, ['꾸안꾸', '클래식'], 'knit'],
  'm-guest':   [12, ['클래식', '미니멀'], 'tailored'],
  'w-winter':  [-2, ['미니멀', '꾸안꾸'], 'insulated'],
  'w-denim':   [12, ['시티보이', '스트릿'], 'denim'],
  'w-campus':  [16, ['스트릿', '고프코어'], 'shell'],
  'w-knit':    [19, ['꾸안꾸', '미니멀'], 'knit'],
  'w-summer':  [28, ['꾸안꾸', '스트릿'], 'summer'],
  'w-interview':[13,['클래식', '미니멀'], 'tailored'],
  'w-talk':    [22, ['미니멀', '시티보이'], 'shirt'],
  'w-family':  [17, ['클래식', '꾸안꾸'], 'knit'],
  'w-guest':   [21, ['클래식'], 'shirt']
};

const occasions = [
  ['면접', /면접|인터뷰/, 'tailored', 'w-interview'],
  ['발표', /발표|프레젠테이션|피칭/, 'm-talk', 'w-talk'],
  ['상견례', /상견례|부모님.{0,6}(인사|식사)/, 'm-family', 'w-family'],
  ['하객', /하객|결혼식|웨딩/, 'm-guest', 'w-guest']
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
  return (bits>>>0)/4294967296*2;
}
export const targetFormality={면접:4.6,발표:3.6,상견례:3.7,하객:4.2};
export const casualDay=/등교|통학|수업|캠퍼스|여행|산책/;
export const dateDay=/데이트|소개팅|전시|카페/;
const officeDay=/출근|회의|미팅/;
const outsideDay=/등산|캠핑|트레킹|야외/;

function savedOccasionScore(d,comment){
 const occasion=occasionFor(comment)?.[0];
 if(occasion){
  const target=targetFormality[occasion],gap=Math.abs(d.formal-target);
  // A close match can compete with the editorial outfit for this occasion.
  return d.formal>=target-.55&&gap<=.85?100-gap*12:18-Math.max(0,target-d.formal)*12;
 }
 if(casualDay.test(comment))return (d.casualShoe?10:2)-3*Math.abs(d.formal-2);
 if(dateDay.test(comment))return 15-8*Math.abs(d.formal-3.2)+(d.tonal||d.contrast?2:0);
 if(officeDay.test(comment))return 17-10*Math.abs(d.formal-3.8);
 if(outsideDay.test(comment))return (d.kind==='shell'?16:0)+(d.casualShoe?4:0);
 return 0;
}

export function scoreLook(p,{comment='',mood='알아서',weather,date,thermal=0}){
  const [ideal,styles,kind]=p.design?[p.design.ideal,p.design.styles,p.design.kind]:(looks[p.key]||[16,[],'cotton']);
  const female=p.gender==='여성';
  const c=conditions(weather,date,thermal);
  let score=-Math.abs(c.feel-ideal)*1.35+variation(p.key,date);
  if(c.wet)score+=kind==='shell'?11:kind==='insulated'&&c.feel<9?5:['knit','wool','denim'].includes(kind)?-4:0;
  if(c.feel<=7&&p.key==='w-winter')score+=9;
  if(c.snow)score+=kind==='insulated'?13:kind==='wool'?3:-3;
  if(c.windy&&c.feel<20)score+=['insulated','shell','wool'].includes(kind)?4:-1;
  if(c.swing&&c.feel>=8&&c.feel<=23&&['knit','denim','shell','tailored'].includes(kind))score+=2;
  if(styles.includes(mood))score+=styles[0]===mood?13:8;
  if(['tailored','w-interview','m-guest','w-guest'].includes(p.key)&&!comment&&mood==='알아서')score-=5;
  const occasion=occasionFor(comment);
  if(p.design){
    score+=savedOccasionScore(p.design,comment)+(p.complete?4:-5);
    if(c.feel<=7&&kind==='insulated')score+=7;
    if(c.feel>19&&kind==='insulated')score-=20;
    if((c.snow||c.wet)&&/메시|메쉬|스웨이드|샌들/.test(p.design.shoe?.name||''))score-=5;
  }else if(occasion){
    if(p.key===occasion[female?3:2])score+=100;
    else if(['tailored','shirt','knit'].includes(kind))score+=18;
  }else{
    if(/여행|등교|통학|수업|대학|캠퍼스/.test(comment)&&['campus','m-polo','field','w-campus','w-summer'].includes(p.key))score+=10;
    if(/데이트|전시|카페/.test(comment)&&['m-family','m-layer','w-knit','w-denim','w-family'].includes(p.key))score+=14;
    if(/출근|미팅|포멀/.test(comment)&&['tailored','m-talk','w-interview','w-talk'].includes(p.key))score+=17;
    if(/등산|캠핑|고프/.test(comment)&&kind==='shell')score+=20;
  }
  if(/패딩|너무 추워/.test(comment)&&kind==='insulated')score+=22;
  if(/반바지|쇼츠|더워/.test(comment)&&kind==='summer')score+=22;
  if(/코트/.test(comment)&&p.key==='coat')score+=18;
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
