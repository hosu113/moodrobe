import {hoodState} from './garment.js';
import {describeOutfit, occasionFor} from './styling.js';

// Use the garment's own name and recorded details. A category alone does not tell us
// its fabric, length, fastening, or whether it is waterproof.
const detail = item => item ? [item.name,item.kind,item.pattern].filter(Boolean).join(' ') : '';
const named = (item, pattern) => Boolean(item && pattern.test(detail(item)));
const knit = /니트|메리노|케이블|knit|cable|sweater/i;
const skirt = /스커트|치마|skirt/i;
const shorts = /쇼츠|반바지|버뮤다|shorts/i;
const boots = /워커|부츠|boots?/i;
const formalShoes = /로퍼|더비|플랫|메리제인|구두|loafer|derby|flats?/i;
const cardigan = /가디건|카디건|cardigan/i;
const puffer = /패딩|푸퍼|다운 재킷|puffer|down jacket/i;
const trousers = /바지|팬츠|데님|슬랙스|치노|진스|jeans|pants|trousers|slacks|chinos|cargo/i;
const longTrousers = item => named(item,trousers) && !named(item,skirt) && !named(item,shorts) && !named(item,/크롭|칠부|7부|카프리|cropped|capri/i);
const shirt = item => named(item,/셔츠|블라우스|oxford|blouse|\bshirt\b/i) && !named(item,/티셔츠|스웨트|맨투맨|t[ -]?shirt|sweatshirt/i);

// For names ending in a model number or Latin script, attach the particle to '제품'.
function withParticle(value,closed,open){
 const last=value.trim().charCodeAt(value.trim().length-1)-0xac00;
 if(!(last>=0&&last<=11171))return value+' 제품'+closed;
 return value+(last%28?closed:open);
}

function silhouette({outer,top,bottom}, focal){
 if(named(outer,/트러커|trucker|크롭.*데님/i)&&named(bottom,/슬랙스|slacks/i))
  return `${outer.name}의 짧은 밑단 아래로 ${bottom.name}의 곧은 바지선이 길게 이어져요.`;
 if(named(outer,puffer)&&bottom){
  if(named(bottom,/스트레이트|일자|straight/i))return `${outer.name} 아래로 ${withParticle(bottom.name,'이','가')} 곧게 떨어져요.`;
  if(named(bottom,/와이드|wide/i))return `${outer.name}의 볼륨이 ${bottom.name}의 넉넉한 폭으로 이어져요.`;
  return `${outer.name}의 도톰한 밑단에서 ${bottom.name}의 허리선으로 시선이 이어져요.`;
 }
 if(named(outer,/체크|check|plaid/i)&&top)return `${outer.name}의 체크 사이로 ${top.name}의 목선이 드러나요.`;
 if(named(outer,/블레이저|blazer/i)&&shirt(top))return `${outer.name}의 V자 여밈이 ${top.name}의 깃을 또렷하게 보여 줘요.`;
 if(named(outer,cardigan)&&top)return `${outer.name}의 앞섶 사이로 ${top.name}의 색이 세로로 길게 드러나요.`;
 if(named(bottom,/A\s*라인|A-line/i)&&named(bottom,skirt))return `${bottom.name}의 밑단이 허리에서부터 넓게 퍼져요.`;
 if(named(outer,/데님|트러커|denim|trucker/i)&&named(top,/크루넥|crewneck|crewknit/i))return `${outer.name}의 각진 칼라 안에 ${top.name}의 둥근 목선이 포개져요.`;
 if(!outer&&named(top,/골지|ribbed/i))return `${top.name}의 골지 짜임이 상체에 세로선을 만들어요.`;
 if(named(top,/리넨|린넨|\blinen\b/i))return `${top.name}의 자연스러운 주름이 편안한 인상을 줘요.`;
 if(named(top,/케이블|cable/i))return `${top.name}의 도톰한 꼬임 무늬가 상체에 입체감을 더해요.`;
 if(named(top,/그래픽|레터링|graphic|lettering/i))return `${top.name}의 그래픽이 상체에 시선을 모아요.`;
 if(named(top,/스트라이프|stripe/i))return `${top.name}의 줄무늬가 상체에 시선을 모아요.`;
 if(named(bottom,/플리츠|원턱|투턱|pleat/i))return `${bottom.name}의 앞주름이 허리 아래에 여유를 만들어요.`;
 if(named(bottom,/카고|cargo/i))return `${bottom.name}의 옆주머니가 허벅지 쪽에 볼륨을 더해요.`;
 if(hoodState(top)&&hoodState(outer))return '겉옷의 후드 안쪽으로 상의 후드가 둥글게 포개져 목선을 감싸요.';
 if(hoodState(top)&&outer)return `${outer.name} 위로 드러난 후드가 목 뒤에 볼륨을 더해요.`;
 if(focal.cat==='모자')return named(focal,/비니|beanie/i)?'비니의 둥근 윤곽이 얼굴 주변에 시선을 모아요.':'모자가 얼굴 가까이에 색을 더해 코디의 포인트가 돼요.';
 return '';
}

const usableColor = item => typeof item?.color==='string' && item.color.trim() && !/^(기타|혼합|미정|모름|없음|직접 입력|#)/.test(item.color) ? item.color.trim() : '';
function colorDetail(layers){
 const colored=layers.filter(i=>usableColor(i));
 if(colored.length<2)return '';
 const hat=colored.find(i=>i.cat==='모자'),shoe=colored.find(i=>i.cat==='신발');
 if(hat&&shoe&&usableColor(hat)===usableColor(shoe))return `${hat.name}에서 시작한 ${usableColor(hat)} 톤이 ${shoe.name}까지 이어져요.`;
 const [a,b]=colored;
 const first=usableColor(a),second=usableColor(b);
 if(first===second)return `${withParticle(a.cat,'과','와')} ${b.cat}의 ${first} 색이 이어져 두 아이템이 한 덩어리처럼 보여요.`;
 const light=/화이트|흰색|백색|아이보리|크림|연청|오트밀|white|ivory|cream/i;
 const dark=/네이비|블랙|차콜|검정|흑청|black|navy|charcoal/i;
 if((light.test(first)&&dark.test(second))||(dark.test(first)&&light.test(second)))
  return `${first} 계열의 ${withParticle(a.cat,'과','와')} ${second} 계열의 ${withParticle(b.cat,'이','가')} 맞닿아 밝고 어두운 경계가 또렷해요.`;
 if([first,second].every(c=>/아이보리|크림|오트밀|베이지|샌드|버터/.test(c)))
  return `${withParticle(first,'과','와')} ${withParticle(second,'은','는')} 따뜻한 밝은색끼리 이어져 색 경계가 부드러워요.`;
 if(/인디고|네이비|블루/.test(first)&&/브라운|카멜|베이지/.test(second))
  return `${a.cat}의 ${first} 옆에 ${second} 톤이 들어가 차분한 배색에 온기를 더해요.`;
 return `${withParticle(a.cat,'과','와')} ${b.cat} 사이에 ${first}·${second} 배색이 생겨 두 옷의 윤곽이 나뉘어 보여요.`;
}

function garmentTip({outer,top,bottom,shoe},hat,mood){
 if(mood==='클래식'&&named(outer,/블레이저|blazer/i)&&top)return '안쪽 상의가 접히지 않도록 블레이저 뒷깃을 한 번 펴 주세요.';
 if(mood==='시티보이'&&shirt(top)&&bottom)return '셔츠 뒤쪽은 내려 두고 앞자락만 허리에 느슨하게 넣어 보세요.';
 if(hoodState(top)&&hoodState(outer))return '상의 후드를 겉옷 후드 안에 넣고 목 뒤에서 양옆으로 고르게 펴 주세요.';
 if(hoodState(top)&&outer)return '겉옷을 입은 뒤 상의 후드가 목 뒤에서 뭉치지 않게 펴 주세요.';
 if(named(top,/타이\s*블라우스|리본\s*블라우스|tie.neck/i))return '목의 타이를 느슨하게 한 번 묶어 끝을 앞으로 내려 주세요.';
 if(shirt(top)&&outer)return '셔츠 뒷깃을 반듯하게 접은 뒤 겉옷을 걸쳐 주세요.';
 if(named(bottom,skirt)&&shoe)return `${withParticle(shoe.name,'을','를')} 신고 계단을 오를 때 스커트 밑단이 발끝에 걸리지 않는지 확인해 보세요.`;
 if(named(top,knit)&&bottom)return '니트 앞자락만 살짝 넣어 허리선을 보여 주세요.';
 if(longTrousers(bottom)&&shoe){
  if(named(shoe,boots))return `${shoe.name}의 발등에서 바짓단이 한 번만 접히도록 길이를 맞춰 보세요.`;
  if(named(shoe,formalShoes))return `${shoe.name}의 발등이 살짝 보이도록 바짓단을 정리해 보세요.`;
  return `${withParticle(shoe.name,'을','를')} 신었을 때 바짓단이 밑창에 끌리지 않도록 길이를 맞춰 보세요.`;
 }
 if(named(bottom,shorts)&&top)return '상의 앞자락을 살짝 넣어 쇼츠의 허리선이 드러나게 해 보세요.';
 if(shirt(top)&&bottom)return '셔츠를 넣어 입은 뒤 허리의 여유분을 양옆에 고르게 나눠 주세요.';
 if(outer&&top)return '안쪽 소매와 밑단을 펴고 겉옷을 걸쳐 원단이 한쪽에 몰리지 않게 해 주세요.';
 if(top&&bottom)return '상의 앞쪽만 살짝 넣어 하의 허리선이 보이게 해 보세요.';
 if(named(hat,/비니|beanie/i))return '비니의 접힌 단을 눈썹 위에 두고 귀가 조이지 않게 맞춰 보세요.';
 if(named(hat,/볼캡|cap/i))return '볼캡 챙을 눈썹 위에 두고 고개를 숙여도 밀리지 않게 둘레를 맞춰 보세요.';
 if(shoe)return '몇 걸음 걸어 뒤꿈치가 들뜨거나 발가락이 눌리지 않는지 확인해 보세요.';
 if(bottom)return '앉았다 일어날 때 허리가 조이지 않도록 허리 위치를 맞춰 보세요.';
 if(top||outer)return '팔을 앞으로 뻗었을 때 어깨와 겨드랑이가 당기지 않는지 확인해 보세요.';
 return '거울 앞에서 착용 위치를 맞춘 뒤 움직여도 밀리지 않는지 확인해 보세요.';
}

function weatherTip(d,weather,thermal){
 if(!weather||weather.example||(!d.top&&!d.bottom&&!d.outer))return '';
 if(weather.icon==='snow'||weather.label==='눈')return longTrousers(d.bottom)?'눈에 젖은 바닥에 닿지 않게 바짓단을 평소보다 조금 올려 주세요.':'눈길을 걷기 전 신발 밑창의 접지 상태를 확인해 보세요.';
 const raining=weather.icon==='rain'||weather.label==='비';
 if(raining||weather.rain>=60){
  const why=raining?'비가 오니':'비가 올 가능성이 높으니';
  return why+(longTrousers(d.bottom)?' 바짓단이 젖지 않게 살짝 올려 주세요.':' 외출할 때 우산을 챙겨 주세요.');
 }
 if(!Number.isFinite(weather.feel))return '';
 const feel=weather.feel+(Number(thermal)||0);
 if(feel<=7&&named(d.bottom,shorts))return '밖에 오래 머문다면 반바지 대신 긴바지를 입어 다리를 따뜻하게 해 주세요.';
 if(feel<=7&&!d.outer)return '밖에 오래 머문다면 지금 착장 위에 걸칠 보온용 겉옷을 챙기세요.';
 if(feel<=7&&!named(d.outer,puffer)&&Number(d.outer.warmth||0)<4)return `체감 ${Math.round(weather.feel)}°C이니 ${d.outer.name} 안에 얇은 보온 이너를 더해 보세요.`;
 if(feel>=24&&d.outer)return '이동할 때는 겉옷을 벗어 들고 냉방이 강한 곳에서만 걸쳐 보세요.';
 if(Number.isFinite(weather.high)&&Number.isFinite(weather.low)&&weather.high-weather.low>=10)return d.outer?'낮에 겉옷을 벗어도 편하도록 안쪽 상의의 소매와 밑단을 정리해 두세요.':'저녁에 쌀쌀해질 때를 대비해 가볍게 걸칠 겉옷을 챙겨 보세요.';
 return '';
}

function occasionTip(d,brief){
 if(!brief)return '';
 const event=occasionFor(brief)?.[0];
 if(event==='발표')return '발표 전 팔을 들어 손짓할 때 소매가 손등을 덮지 않도록 정리해 보세요.';
 if(event==='면접'||event==='상견례')return shirt(d.top)?`${event} 전 의자에 앉아 셔츠 앞섶이 벌어지지 않도록 허리 여유분을 정리해 보세요.`:`${event} 전 의자에 앉아 허리나 어깨가 당기지 않는지 확인해 보세요.`;
 if(event==='하객')return '예식 전 앉았다 일어나며 허리와 옷자락에 주름이 몰리지 않는지 살펴보세요.';
 if(/여행|산책|야외|등산|통학/.test(brief)&&d.shoe)return `${withParticle(d.shoe.name,'을','를')} 신고 몇 걸음 걸어 뒤꿈치가 들뜨지 않는지 확인해 보세요.`;
 if(/출근|회의|수업/.test(brief)&&(shirt(d.top)||named(d.top,knit)||d.outer))return '책상에 앉을 때는 소매를 손목까지 걷어 주세요.';
 if(/데이트|소개팅/.test(brief)&&d.outer&&d.top)return `실내에서 겉옷을 벗을 때를 생각해 ${d.top.name}의 어깨와 밑단을 정리해 두세요.`;
 return '';
}

export function outfitNotes(parts,context={}){
 if(!parts.length)return null;
 const d=describeOutfit(parts),hat=parts.find(i=>i.cat==='모자');
 const layers=[d.outer,d.top,d.bottom,d.shoe,hat].filter(Boolean),focal=layers[0]||parts[0];
 const features=silhouette(d,focal)||colorDetail(layers)||`이번 코디의 중심은 ${withParticle(focal.name,'이에요','예요')}.`;
 const events=context.plan?.length?context.plan.map(e=>e.description||e.activity):[context.comment];
 const wear=weatherTip(d,context.weather,context.thermal)||events.map(e=>occasionTip(d,e)).find(Boolean)||garmentTip(d,hat,context.mood);
 return {features,wear};
}

