import {conditions, occasionFor} from './styling.js';

export const walkingMinutes = [5, 15, 30, 60, 90];
const neutral = /블랙|화이트|아이보리|그레이|차콜|네이비|베이지|오트밀|크림|검정|흰색/;
const packable = ['cardigan', 'field', 'track', 'trucker'];

function layerWarmth(feel, wet) {
  if (feel < 4) return 5;
  if (feel < 10) return 4;
  if (feel < 16) return 3;
  if (feel < 21) return 2;
  return feel < 24 || wet ? 1 : 0;
}

export function walkingLayer({weather, date, thermal, hour, minutes, wardrobe, ownedIds, mood}) {
  const hourly = weather?.example ? null : weather?.hourlyFeels?.[hour];
  const hasHourly = Number.isFinite(hourly);
  const reading = hasHourly ? {...weather, feel: hourly} : weather;
  const c = conditions(reading, date, thermal);
  const exposure = minutes >= 60 ? 4 : minutes >= 30 ? 2 : minutes <= 5 ? -1 : 0;
  const target = layerWarmth(c.feel - (c.feel < 24 ? exposure : 0), c.wet || c.snow);
  const carry = c.swing && target > 0;
  const source = hasHourly ? hour + '시 체감 ' + hourly + '°C'
    : c.known ? '일별 체감 ' + reading.feel + '°C' : '예보가 없어 계절 기준';
  let tip = '이동 시간과 체감에 맞춰 겉옷의 두께를 골랐어요.';
  if (!target) tip = '겉옷 없이 가볍게 걷기 좋은 조건이에요.';
  else if (carry) tip = '일교차가 커요. 따뜻한 시간에는 벗어 들고 쌀쌀해지면 걸쳐요.';
  else if (minutes >= 30 && c.feel < 20) tip = '밖에서 오래 걷는 점을 고려해 보온을 높였어요.';
  const summary = source + ' · 도보 ' + minutes + '분';
  const rainTip = c.wet || c.snow ? '비나 눈에 대비해 우산도 챙기세요.' : '';
  const advice = [target && (carry || (minutes >= 30 && c.feel < 20)) ? tip : '', rainTip].filter(Boolean).join(' ');
  const reason = summary + '. ' + [tip, rainTip].filter(Boolean).join(' ');

  function score(item) {
    let value = -Math.abs((item.warmth || 2) - target) * 6;
    if (ownedIds.has(item.id)) value += 2;
    if (item.style === mood) value += 1;
    if (carry && packable.includes(item.kind)) value += 1.5;
    return value;
  }
  const layer = target ? wardrobe.filter(item => item.cat === '아우터').sort((a, b) => score(b) - score(a))[0] : null;
  return {target, layer, reason, summary, advice};
}

export function wardrobeCombos({owned, candidate, gender, weather, date, thermal, mood, brief}) {
  const {feel} = conditions(weather, date, thermal);
  const slots = ['상의', '하의', '신발'];
  if (feel <= 7) slots.push('아우터');
  const pool = owned.filter(item => (item.gender || '남성') === gender || item.gender === '공용');
  const idealWarmth = feel <= 7 ? 5 : feel < 14 ? 4 : feel < 19 ? 3 : feel < 24 ? 2 : 1;
  const formal = occasionFor(brief) ? 4 : /발표|출근|회의|데이트|소개팅/.test(brief) ? 3 : 2;

  function score(item, pieces) {
    const warmthGap = item.cat === '신발' ? 0 : Math.abs((item.warmth || 2) - idealWarmth);
    let value = -warmthGap - Math.abs((item.formality || 2) - formal);
    if (item.style === mood) value += 2;
    for (const piece of pieces) {
      if (piece.style && piece.style === item.style) value += 1.5;
      if (neutral.test(item.color) || neutral.test(piece.color) || item.color === piece.color) value += 0.6;
      value -= 0.5 * Math.abs((item.formality || 2) - (piece.formality || 2));
    }
    return value;
  }

  let options = [{pieces: candidate ? [candidate] : [], score: 0}];
  const missing = [];
  for (const cat of slots) {
    if (candidate?.cat === cat) continue;
    const choices = pool.filter(item => item.cat === cat);
    if (!choices.length) {
      missing.push(cat);
      continue;
    }
    const expanded = options.flatMap(option => choices.map(item => ({
      pieces: [...option.pieces, item],
      score: option.score + score(item, option.pieces)
    })));
    options = expanded.sort((a, b) => b.score - a.score).slice(0, 6);
  }
  return {missing, looks: options.slice(0, missing.length ? 1 : 3).map(option => option.pieces)};
}
