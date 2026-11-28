// Each row is a complete outfit. The warmer and lighter options share a style,
// while the pieces that define the silhouette differ across style families.
const wardrobe = {
 남성: {
  미니멀: [
   'u09 u07 g16 mg02',
   'u07 g16 mg02', 'g09 g15 g21', 'g11 g16 g21', 'g02 u07 g16 mg02', 'g01 g09 g15 g21'
  ],
  클래식: [
   'u10 g07 g16 g22',
   'g03 g07 g16 g22', 'g03 g09 g16 mg02', 'g01 g07 g16 mg02', 'mg01 g17 g22', 'g14 g17 mg02'
  ],
  시티보이: [
   'u11 u05 u03 g21 g25', 'u16 g19 g21 g25',
   'u05 u03 g21 g25', 'g06 g10 u03 g21', 'g05 mg01 g20 g22', 'g01 u05 u03 g21 g25', 'g10 g19 g21 g25'
  ],
  스트릿: [
   'u12 g12 u04 g24', 'u15 u04 g23',
   'g12 u04 g24', 'g02 g12 u04 g24 g26', 'g11 g18 g24 g26', 'u05 u04 g23', 'g11 u04 g23'
  ],
  고프코어: [
   'u13 u08 u02 g23',
   'u01 u08 u02 g23', 'g04 u08 g18 g24', 'g02 u08 u02 g23', 'u01 g11 u02 g23', 'g11 u02 g23'
  ],
  꾸안꾸: [
   'u14 g13 u06 g21',
   'g08 u06 g21', 'g05 g11 g20 g21', 'g02 g13 u06 g21', 'g14 g19 g21 g25', 'g11 g17 g21'
  ]
 },
 여성: {
  미니멀: [
   'u09 u07 f09 ww03',
   'u07 f09 ww03', 'f06 f09 f12', 'ww01 u07 f09 ww03', 'f03 f06 f09 f12', 'f05 f08 ww03'
  ],
  클래식: [
   'u10 fw02 f08 fw03',
   'fw01 fw02 f09 fw03', 'fw05 f08 f11', 'fw02 f08 fw03', 'ww01 ww02 f08 fw03', 'fw01 ww02 f08 fw03'
  ],
  시티보이: [
   'u11 u05 u03 f12', 'u16 u03 f12',
   'u05 u03 f12', 'fw04 u03 fw03', 'f02 fw04 u03 f12', 'ww01 u05 u03 f12', 'f04 u03 f12'
  ],
  스트릿: [
   'u12 f06 u04 f10', 'u15 u04 f10',
   'f01 f06 u04 f10', 'u05 u04 f10', 'ww01 u05 u04 f10', 'f04 u04 f10', 'f01 f05 f07 f10'
  ],
  고프코어: [
   'u13 u08 u02 f10',
   'u01 u08 u02 f10', 'u08 u02 f10', 'ww01 u08 u02 f10', 'u01 f04 u02 f10', 'f06 u02 f10'
  ],
  꾸안꾸: [
   'u14 f05 u06 f12',
   'f05 u06 f12', 'f03 f04 u06 f12', 'ww01 f05 u06 f12', 'ww02 f07 f12', 'f04 f07 f12'
  ]
 }
};

const itemKey = ids => [...ids].sort().join('|');
const families = Object.fromEntries(Object.entries(wardrobe).map(([gender, styles]) => [
 gender, Object.fromEntries(Object.entries(styles).map(([mood, rows]) => [mood, rows.map(row => row.split(' '))]))
]));
const styleRules = {
 미니멀: [/테일러드|히든 버튼/, /모크넥|메리노|골지/, /슬랙스|생지/, /첼시|레더 스니커/],
 클래식: [/블레이저|체크 코트|피코트/, /옥스퍼드|타이 블라우스/, /울 슬랙스|A라인/, /로퍼|더비|메리제인/],
 시티보이: [/트러커|데님 재킷|초어 재킷/, /럭비|스트라이프|스카이블루/, /투턱|치노/, /로퍼|코트 스니커/],
 스트릿: [/트랙|봄버|바시티/, /그래픽|후드|후디/, /배럴|와이드.*데님/, /레트로 러너|워커/],
 고프코어: [/필드|윈드|아노락|셸|쉘|바람막이|인슐레이티드 파카/, /플리스|기능성/, /립스탑|테크|트레일|카고/, /러너|러닝화|트레일/],
 꾸안꾸: [/가디건|카디건/, /맨투맨|멜란지|크루넥 티|케이블/, /스웨트|워시 데님|코튼 쇼츠/, /캔버스|코트 스니커/]
};

export function moodAffinity(design, mood) {
 const rules = styleRules[mood];
 if (!rules) return 0;
 const pieces = [design.outer, design.top, design.bottom, design.shoe];
 const weights = [7, 9, 9, 4];
 return pieces.reduce((sum, item, i) => !item ? sum : sum +
  (rules[i].test(item.name) ? weights[i] : 0) + (item.style === mood ? weights[i] * .6 : 0), 0);
}

function nearestStyle(parts) {
 const slot = cat => parts.find(item => item.cat === cat);
 const design = {outer:slot('아우터'), top:slot('상의'), bottom:slot('하의')};
 let best = '', score = 0;
 for (const style of Object.keys(styleRules)) {
  const value = moodAffinity(design, style);
  if (value > score) { best = style; score = value; }
 }
 return best;
}
const separates = parts => parts.filter(item => item.cat === '상의' || item.cat === '하의');
const pairKey = parts => itemKey(separates(parts).map(item => item.id));

function pairFamilies(styles, byId) {
 const votes = new Map();
 for (const [style, rows] of Object.entries(styles)) {
  for (const ids of rows) {
   const parts = ids.map(id => byId.get(id));
   if (parts.some(item => !item || Number(item.revision))) continue;
   const key = pairKey(parts);
   if (!votes.has(key)) votes.set(key, new Map());
   const counts = votes.get(key);
   counts.set(style, (counts.get(style) || 0) + 1);
  }
 }
 return new Map([...votes].map(([key, counts]) => [
  key, [...counts].sort((a, b) => b[1] - a[1])[0][0]
 ]));
}

function familyOf(parts, assigned) {
 const pair = separates(parts);
 if (pair.some(item => Number(item.revision))) return nearestStyle(pair);
 return assigned.get(pairKey(pair)) || nearestStyle(pair);
}

function wardrobeAlternatives(byId,gender,mood,assigned) {
 const pieces=[...byId.values()].filter(i=>(i.gender||'남성')===gender||i.gender==='공용');
 function choices(category,slot){
  return pieces.filter(i=>i.cat===category)
   .sort((a,b)=>moodAffinity({[slot]:b},mood)-moodAffinity({[slot]:a},mood)).slice(0,3);
 }
 const tops=choices('상의','top'),bottoms=choices('하의','bottom');
 const shoe=choices('신발','shoe')[0],outers=[null,...choices('아우터','outer')];
 if(!shoe)return [];
 const result=[];
 for(const top of tops)for(const bottom of bottoms)for(const outer of outers){
  const parts=[outer,top,bottom,shoe].filter(Boolean);
  const family=familyOf(parts,assigned);
  if(family!==mood)continue;
  const ids=parts.map(i=>i.id);
  result.push({ids,key:'mix-'+ids.join('-'),title:(outer||top).name+' · '+bottom.name});
 }
 return result;
}

export function optionsForMood(base, gender, mood, byId) {
 const recipes = families[gender]?.[mood];
 if (!recipes) return base;
 const looks = new Map();
 const assigned = pairFamilies(families[gender], byId);
 for (const look of base) {
  const parts = look.parts || look.ids.map(id => byId.get(id));
  if (!parts.length || parts.some(i => !i) || !['상의','하의','신발'].every(cat=>parts.some(i=>i.cat===cat))) continue;
  const signature = itemKey(look.ids);
  const family = familyOf(parts, assigned);
  if (family === mood && (!looks.has(signature) || look.exactModel)) looks.set(signature, look);
 }
 for (const ids of recipes) {
  const signature = itemKey(ids);
  if (looks.has(signature)) continue;
  const parts = ids.map(id => byId.get(id));
  if (parts.some(i => !i || i.gender && i.gender !== gender && i.gender !== '공용')) continue;
  const anchor = parts.find(i => i.cat === '아우터') || parts.find(i => i.cat === '상의');
  const bottom = parts.find(i => i.cat === '하의');
  if (!anchor || !bottom || !parts.some(i => i.cat === '신발') || !parts.some(i => i.cat === '상의')) continue;
  if (familyOf(parts, assigned) !== mood) continue;
  looks.set(signature, {key:'mix-'+ids.join('-'), ids, title:anchor.name+' · '+bottom.name});
 }
 return looks.size ? [...looks.values()] : wardrobeAlternatives(byId,gender,mood,assigned);
}
