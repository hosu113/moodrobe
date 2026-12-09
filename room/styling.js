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
const tailoring=/블레이[저져]|테일러드\s*(?:재킷|자켓)|정장|턱시도|(?:^|\s)(?:수트|슈트)(?:$|\s|재킷|자켓|셋업|세트)|\b(?:blazer|tuxedo|suit|tailored jacket|sport coat)\b/i;
function isDressShirt(top){
 const name=top?.name||'';
 return ['oxford','blouse','stripe','dress-shirt'].includes(top?.kind)||
  (!/티셔츠|스웨트|스웻|맨투맨|데님|오버셔츠|티[ -]?셔츠|t[ -]?shirt|sweatshirt|denim|overshirt/i.test(name)&&/셔츠|블라우스|\b(?:shirt|blouse)\b/i.test(name));
}
function isDressShoe(shoe){
 return ['derby','loafers','flats','pumps','oxford'].includes(shoe?.kind)||
  /구두|더비|로퍼|메리제인|플랫|펌프스|옥스퍼드|\b(?:loafers?|derb(?:y|ies)|pumps?|dress shoes?)\b/i.test(shoe?.name||'');
}
export function isSuitLike({outer,top,bottom,shoe}){
 if(outer?.kind==='blazer'||[outer,top].some(i=>tailoring.test(i?.name||'')))return true;
 const name=bottom?.name||'';
 const dressBottom=bottom?.kind==='slacks'||/슬랙스|정장\s*(?:바지|팬츠|치마)|펜슬\s*스커트|\b(?:slacks|dress pants|pencil skirt)\b/i.test(name)||
  ((bottom?.kind==='skirt'||/스커트|치마/.test(name))&&(/A\s*라인|플리츠/i.test(name)||Number(bottom.formality)>=4)&&!/데님|청치마|denim/i.test(name));
 const formalCoat=Number(outer?.formality)>=4&&Number(top?.formality)>=3;
 return (isDressShirt(top)||formalCoat)&&dressBottom&&isDressShoe(shoe);
}

const occasions = [
  ['면접', /면접|인터뷰/],
  ['발표', /발표|프레젠테이션|피칭|학회/],
  ['상견례', /상견례|부모님.{0,6}(인사|식사)/],
  ['하객', /하객|결혼식|웨딩|예식/]
];
export function occasionFor(text=''){
  return occasions.find(([,pattern])=>pattern.test(text));
}

const excludesSuit=/(정장|블레이저|수트|슈트)\s*(?:은|는|을|를)?\s*(?:말고|없이|빼|제외|금지|안\s*입)/;
export function matchesDressCode(design,{mood='알아서',comment='',plan}){
 if(!isSuitLike(design))return true;
 const briefs=[comment,...(plan||[]).map(event=>event.description||event.activity)];
 if(briefs.some(brief=>excludesSuit.test(brief)))return false;
 return mood!=='알아서'||briefs.some(brief=>occasionFor(brief));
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
export const targetFormality={면접:4.6,발표:3.9,상견례:3.7,하객:4.2};
export const casualDay=/등교|통학|수업|캠퍼스|여행|산책/;
export const dateDay=/데이트|소개팅|전시|카페/;
const officeDay=/출근|회의|미팅/;
const outsideDay=/등산|캠핑|트레킹|야외|고프코어/;

export function occasionScore(d,comment){
 const occasion=occasionFor(comment)?.[0];
 const shirt=isDressShirt(d.top),dressShoe=isDressShoe(d.shoe);
 if(occasion){
  const gap=Math.abs(d.formal-targetFormality[occasion]);
  const score=28-12*gap+(dressShoe?4:0);
  switch(occasion){
   case '면접':{
    const whiteShirt=shirt&&/화이트|흰색|백색|white/i.test(d.top.name+' '+(d.top.color||''));
    return score+(d.kind==='tailored'?14:isSuitLike(d)?9:0)+(shirt?8:0)+(whiteShirt?6:0)-(d.casualShoe?6:0);
   }
   case '발표':{
    const upperFocus=shirt&&/블루|스트라이프/.test(d.top.name);
    return score+(shirt?9:0)+(upperFocus?9:0)+(d.contrast?3:0)+(isSuitLike(d)?7:0);
   }
   case '상견례':return score+(d.kind==='knit'?9:0)+(d.tonal?3:0);
   case '하객':{
    const muted=/네이비|차콜|블랙|플럼|브라운/.test([d.outer?.color||d.top?.color,d.bottom?.color].join(' '));
    return score+(muted?8:0)+(isSuitLike(d)||/블라우스/.test(d.top?.name||'')?6:0)+(/니트|블라우스/.test(d.top?.name||'')?9:0)+(d.shoe?.kind==='derby'?2:0);
   }
  }
 }
 if(outsideDay.test(comment))return (d.kind==='shell'?14:0)+(d.casualShoe||d.shoe?.kind==='boots'?7:0);
 if(dateDay.test(comment))return 17-8*Math.abs(d.formal-3.2)+(d.tonal||d.contrast?3:0)+(['knit','wool'].includes(d.kind)?5:0);
 if(officeDay.test(comment))return 17-9*Math.abs(d.formal-3.8)+(shirt?4:0)+(/슬랙스|치노/.test(d.bottom?.name||'')?4:0);
 if(casualDay.test(comment))return (d.casualShoe?10:2)-3*Math.abs(d.formal-2);
 return 0;
}

const moodColors=[
 [/화이트|백색|오프화이트|아이보리|크림|버터|오트밀|white|ivory|cream/i,'light'],
 [/블랙|검정|흑청|차콜|그레이|회색|멜란지|실버|black|charcoal|gr[ae]y|silver/i,'gray'],
 [/네이비|인디고|생지|데님|연청|중청|블루|하늘|navy|indigo|denim|blue/i,'blue'],
 [/베이지|브라운|갈색|카멜|탄색|beige|brown|camel/i,'brown'],
 [/올리브|카키|세이지|녹색|그린|olive|khaki|green/i,'green']
];

export function moodAffinity({kind,outer,top,bottom,shoe,styleWeights,formal,casualShoe,contrast},mood){
 if(!mood||mood==='알아서')return 0;
 const clothes=[outer,top,bottom].filter(Boolean);
 const upper=[outer?.name,top?.name].join(' '),lower=bottom?.name||'',feet=shoe?.name||'';
 const colors=new Set(clothes.map(item=>{
  const color=item.color||item.name||'';
  return moodColors.find(([pattern])=>pattern.test(color))?.[1]||color;
 }).filter(Boolean));
 const tagged=(styleWeights.get(mood)||0)*1.5;
 const graphic=/그래픽|프린트|로고|graphic|print/i.test(upper);
 const hoodie=/후드|후디|hoody|hoodie/i.test(top?.name||'');
 const knit=/니트|메리노|캐시미어|카디건|가디건|knit|cardigan/i.test(upper);
 const tailored=/슬랙스|플리츠|테일러드|울 팬츠|slacks|pleated/i.test(lower);
 const denim=/데님|청바지|연청|생지|denim|jeans/i.test(lower);
 const roomy=/와이드|루즈|릴랙스|벌룬|오버사이즈|wide|relaxed|oversize/i.test(upper+' '+lower);
 const cargo=/카고|테크|cargo/i.test(lower);
 const track=/트랙|바시티|봄버|track|varsity|bomber/i.test(upper);
 const utility=/쉘|필드|바람막이|윈드|아노락|마운틴|shell|field|windbreaker|anorak/i.test(outer?.name||'');
 const runner=/러닝|러너|트레일|등산화|워커|runner|trail|hiking/i.test(feet);
 const leather=/로퍼|더비|구두|메리제인|플랫|첼시|loafer|derby|dress shoe/i.test(feet);
 const polished=['wool','tailored'].includes(kind)||Boolean(outer&&Number(outer.formality)>=4);
 const quiet=colors.size>0&&colors.size<=2;
 switch(mood){
  case '미니멀':
   return tagged+(quiet?5:0)+(tailored?6:0)+(knit?4:0)+(casualShoe&&!runner?3:0)-(graphic?9:0)-(track||cargo?8:0);
  case '클래식':
   return tagged+(polished?8:0)+(leather?5:0)+(tailored||/A라인|스커트|치노/.test(lower)?5:0)+(knit||isDressShirt(top)?4:0)
    -(graphic||track||cargo?8:0);
  case '시티보이':
   return tagged+(kind==='denim'||/필드|체크|스트라이프|옥스퍼드/.test(upper)?8:0)+(denim||/치노|롱스커트/.test(lower)?5:0)
    +(roomy?3:0)+(contrast?2:0)+(casualShoe&&!runner?2:0)-(graphic?3:0)-(kind==='tailored'?5:0);
  case '스트릿':
   return tagged+(graphic?7:0)+(hoodie||track?7:0)+(roomy||cargo?4:0)+(denim?3:0)
    +(runner||/워커|실버/.test(feet)?4:0)-(polished?6:0);
  case '고프코어':
   return tagged+(utility?11:0)+(cargo?7:0)+(runner?5:0)+(kind==='insulated'||track?4:0)-(kind==='tailored'||leather?5:0);
  case '꾸안꾸':
   return tagged+(knit||/맨투맨|크루넥|폴로|카라 티|스웨트/.test(upper)?6:0)
    +(denim||/치노|쇼츠|롱스커트/.test(lower)?5:0)+(casualShoe&&!runner?4:0)+(quiet?3:0)
    -(graphic||cargo?6:0)-(Math.max(0,formal-3)*3);
  default:return 0;
 }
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
 score+=moodAffinity(d,mood);
 if(!comment&&mood==='알아서'&&d.formal>4)score-=4;
 score+=occasionScore(d,comment);
 if(/패딩|너무 추워/.test(comment)&&kind==='insulated')score+=18;
 if(/반바지|쇼츠|더워/.test(comment)&&d.ideal>=24)score+=16;
 if(/코트/.test(comment)&&kind==='wool')score+=16;
 return score;
}
