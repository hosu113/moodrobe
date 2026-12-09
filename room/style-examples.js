import {conditions, occasionFor} from './styling.js';

// Images are original studio examples shipped with the app. None is an owned garment.
const examples = [
  ['cream-knit','상의','크림 골지 니트','미니멀 꾸안꾸',3,3,'밝음','잔골지 결은 살리고 밑단 앞쪽만 살짝 넣어 입어 보세요.'],
  ['blue-oxford','상의','블루 스트라이프 셔츠','클래식 시티보이',4,2,'밝음','가는 세로줄이 단색 옷에 변화를 줘요. 소매를 한 번 접으면 한결 편안해 보여요.'],
  ['charcoal-hoodie','상의','차콜 워시드 후디','스트릿 시티보이',1,4,'어두움','품이 넉넉해 밑단을 빼 입었을 때 자연스럽게 떨어져요.'],
  ['white-tee','상의','화이트 박스 티셔츠','꾸안꾸 미니멀 스트릿',2,1,'밝음','탄탄한 목선과 여유 있는 소매 덕에 한 장만 입어도 형태가 살아나요.'],
  ['light-denim','하의','연청 와이드 데님','스트릿 시티보이 꾸안꾸',2,3,'밝음','신발 위로 밑단이 한 번만 접히게 입으면 넓은 바짓단이 깔끔하게 떨어져요.'],
  ['charcoal-slacks','하의','차콜 원턱 슬랙스','미니멀 클래식',4,3,'어두움','허리 아래 턱과 곧은 바지선이 상의의 부피를 정리해 줘요.'],
  ['sand-chinos','하의','샌드 베이지 치노','시티보이 꾸안꾸 클래식',3,2,'밝음','발목 아래에서 일자로 떨어지는 기장으로 입으면 부드러운 베이지가 단정해 보여요.'],
  ['black-skirt','하의','블랙 A라인 롱스커트','미니멀 클래식 꾸안꾸',3,2,'어두움','허리선은 가볍게 드러내고 밑단은 넓게 두면 A라인이 선명해져요.','여성'],
  ['ivory-sneakers','신발','아이보리 코트 스니커즈','꾸안꾸 미니멀 시티보이',2,2,'밝음','낮고 매끈한 앞코가 데님이나 슬랙스 밑단에 가볍게 이어져요.'],
  ['black-loafers','신발','블랙 페니 로퍼','클래식 미니멀',4,2,'어두움','양말을 신발과 비슷한 톤으로 맞추면 발목에서 색이 끊기지 않아요.'],
  ['silver-runners','신발','실버 메시 러너','스트릿 고프코어',1,1,'중간','은빛 메시가 단색 착장의 작은 포인트가 돼요. 바짓단 아래로 앞코가 보이게 입어 보세요.'],
  ['brown-derbys','신발','다크브라운 더비','클래식 시티보이',4,3,'어두움','둥근 앞코와 짙은 갈색이 갖춰 입은 날에도 부드러운 인상을 줘요.'],
  ['olive-shell','아우터','올리브 후드 윈드브레이커','고프코어 스트릿 시티보이',1,2,'중간','가벼운 겉감과 짧은 기장으로 편안하게 겹쳐 입기 좋아요.'],
  ['navy-blazer','아우터','네이비 투버튼 블레이저','클래식 미니멀',5,3,'어두움','어깨선이 잡힌 재킷이라 단추를 열어도 착장의 윤곽이 또렷해요.'],
  ['short-puffer','아우터','차콜 퀼팅 숏패딩','꾸안꾸 스트릿 고프코어',2,5,'어두움','짧은 누빔 패딩으로 상체를 따뜻하게 감싸면서 하의 선은 살릴 수 있어요.'],
  ['oat-cardigan','아우터','오트밀 버튼 가디건','꾸안꾸 미니멀 클래식',3,3,'밝음','맨 아래 단추를 열면 골반에 걸리지 않고 니트가 부드럽게 떨어져요.']
].map(([id, cat, name, styles, formal, warmth, tone, tip, gender]) =>
  ({id, cat, name, styles:styles.split(' '), formal, warmth, tone, tip, gender, img:'/room/style-examples/'+id+'.webp'}));

export const exampleItems=examples.map(example=>({...example,id:'style-example:'+example.id,
 gender:example.gender||'공용',brand:'AI 추천 예시',style:example.styles[0],formality:example.formal,
 pairedFront:example.cat==='신발',photos:[{role:'정면',src:example.img}]}));
export const exampleById=id=>exampleItems.find(item=>item.id===id);

function garmentStyles(item) {
  const styles = new Set([item.style]);
  if (/후디|후드티|카고|러너|피그먼트/.test(item.name)) styles.add('스트릿');
  if (/블레이저|슬랙스|로퍼|더비/.test(item.name)) styles.add('클래식');
  if (/치노|옥스퍼드|데님/.test(item.name)) styles.add('시티보이');
  if (/윈드|바람막이|등산/.test(item.name)) styles.add('고프코어');
  return styles;
}

// Use the outfit ranking for a search term; product photos and links come from Musinsa.
const shoppingTerms={
  'cream-knit':'니트','blue-oxford':'스트라이프 셔츠','charcoal-hoodie':'후드티','white-tee':'반팔 티셔츠',
  'light-denim':'와이드 데님','charcoal-slacks':'슬랙스','sand-chinos':'치노 팬츠','black-skirt':'롱스커트',
  'ivory-sneakers':'스니커즈','black-loafers':'로퍼','silver-runners':'러닝화','brown-derbys':'더비 슈즈',
  'olive-shell':'바람막이','navy-blazer':'블레이저','short-puffer':'숏 패딩','oat-cardigan':'가디건'
};
export function plannerShoppingNeed(cat,pieces,context){
  const best=styleExamples(cat,pieces,context)[0];
  if(!best)return null;
  const term=shoppingTerms[best.example.id];
  return {cat,query:term,term};
}

export function styleExamples(cat, pieces, {gender, mood, weather, date, thermal, brief}) {
  const {feel, wet, windy} = conditions(weather, date, thermal);
  const warmth = feel <= 7 ? 5 : feel < 14 ? 4 : feel < 20 ? 3 : feel < 24 ? 2 : 1;
  const formal = occasionFor(brief) ? 4 : /출근|회의/.test(brief) ? 3 : 0;
  const anchors = pieces.map(item => ({item, styles:garmentStyles(item)}));
  const styles = new Set(anchors.flatMap(a => [...a.styles]));
  function ranked(example) {
    const anchor = anchors.find(a => example.styles.some(style => a.styles.has(style))) || anchors[0];
    let score = example.styles.filter(style => styles.has(style)).length * 2;
    if (example.styles.includes(mood)) score += 2;
    if (formal) score -= 2 * Math.abs(example.formal - formal);
    else if (anchor) score -= Math.abs(example.formal - (anchor.item.formality || 2));
    if (cat !== '신발') score -= Math.abs(example.warmth - warmth) * (cat === '아우터' ? 3 : 0.8);
    const dark = anchor && /블랙|검정|차콜|흑청|네이비/.test((anchor.item.color || '') + anchor.item.name);
    const light = anchor && /화이트|아이보리|크림|베이지|연청/.test((anchor.item.color || '') + anchor.item.name);
    const contrast = (dark && example.tone === '밝음') || (light && example.tone === '어두움');
    if (contrast) score += 1.4;
    if ((wet || windy) && example.id === 'olive-shell' && feel > 7) score += 3;
    const text = anchor ? (contrast ? '명도 차이로 두 옷의 윤곽이 잘 보여요.' :
      example.styles.some(style => anchor.styles.has(style)) ? '두 아이템의 스타일이 자연스럽게 이어져요.' : '') : '';
    return {example, score, reason:[text, example.tip].filter(Boolean).join(' ')};
  }
  return examples.filter(item => item.cat === cat && (!item.gender || item.gender === gender))
    .map(ranked).sort((a,b) => b.score-a.score);
}
