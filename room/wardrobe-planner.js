import {conditions, occasionFor} from './styling.js';

const neutral = /블랙|화이트|아이보리|그레이|차콜|네이비|베이지|오트밀|크림|검정|흰색/;

export function wardrobeCombos({owned, candidate, gender, weather, date, thermal, mood, brief, manual=false}) {
  const {feel} = conditions(weather, date, thermal);
  const slots = ['상의', '하의', '신발'];
  if (feel <= 7) slots.push('아우터');
  const pool = owned.filter(item => (item.gender || '남성') === gender || item.gender === '공용');
  if (manual) {
    const pieces = new Map(pool.map(item => [item.cat, item]));
    if (candidate) pieces.set(candidate.cat, candidate);
    return {looks:[[...pieces.values()]], missing:slots.filter(cat => !pieces.has(cat))};
  }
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
