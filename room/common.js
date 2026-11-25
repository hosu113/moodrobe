export const $ = selector => document.querySelector(selector);
export const escapeHTML = text => String(text ?? '').replace(/[&<>"']/g, value => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[value]));
export const dayKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
export const dateAt = (day, offset=0) => { const date = new Date(day+'T12:00:00'); date.setDate(date.getDate()+offset); return date; };
export const weekday = day => '일월화수목금토'[dateAt(day).getDay()];
export const longDate = day => { const d=dateAt(day); return (d.getMonth()+1)+'월 '+d.getDate()+'일 ('+weekday(day)+')'; };
export const categories = ['아우터','상의','하의','신발','모자','가방'];
export const moods = ['알아서','미니멀','클래식','시티보이','스트릿','고프코어','꾸안꾸'];
export const events = ['면접','발표','상견례','데이트','하객','여행','출근'];
export const viewNames={front:'앞',side:'옆',back:'뒤'};
export const defaultProfile={gender:'남성',height:165,weight:50,build:'슬림',skin:'#e1c4a9',hair:'짧게',thermal:0,top:'M',waist:'28',shoe:'255',modelId:'sample'};
const glyphs={
 pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Zm-4.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
 sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
 cloud:'M6 18a4.5 4.5 0 1 1 .8-8.9A6 6 0 0 1 18 10a4 4 0 1 1 .3 8Z',
 partly:'M13 8a4.2 4.2 0 1 0-8 1M8 1v2M1 7h2M3 2l1.5 1.5m9-1.5-1.2 1.4 M8 20a3.4 3.4 0 1 1 .2-6.8 5.4 5.4 0 0 1 10.3-.3A3.7 3.7 0 1 1 19 20Z',
 rain:'M6 15a4 4 0 1 1 .6-7.9A5.5 5.5 0 0 1 17.2 8a3.6 3.6 0 1 1 .4 7M7 18l-1 3m6-3-1 3m6-3-1 3',snow:'M12 2v20M3.4 7l17.2 10M3.4 17 20.6 7M9 3.5l3 2.5 3-2.5m-6 17 3-2.5 3 2.5',
 drop:'M12 2c-2 5-7 9.8-7 13a7 7 0 0 0 14 0c0-3.2-5-8-7-13Z',umbrella:'M2 13a10 10 0 0 1 20 0c-2-2-4-2-6 0-2-2-6-2-8 0-2-2-4-2-6 0Zm10 0v6a2 2 0 0 0 4 0',
 wind:'M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h4',
 calendar:'M4 6h16v15H4zM8 3v5m8-5v5M4 10h16',search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',plus:'M12 4v16M4 12h16',photos:'M7 5V3h14v14h-2M3 7h14v14H3Z',
 prev:'m14.8 5-7 7 7 7',next:'m9.2 5 7 7-7 7',arrow:'M4 12h15m-6-6 6 6-6 6',undo:'M3 5v6h6M3.7 10a8 8 0 1 1 .6 7',redo:'M21 5v6h-6m5.3-1a8 8 0 1 0-.6 7',
 lock:'M5 10h14v11H5zM8.5 10V7a3.5 3.5 0 1 1 7 0v3',unlock:'M5 10h14v11H5zM8.5 10V7a3.5 3.5 0 0 1 6.6-1.7',shuffle:'M3 6h3c4 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-4m3-6c2-2 3-2 5-2h3m-3-3 3 3-3 3',
 heart:'M20.7 4.5a5.5 5.5 0 0 0-8.7 2 5.5 5.5 0 0 0-8.7-2C-1 9 4 15 12 21c8-6 13-12 8.7-16.5Z',
 check:'m3.5 12 5.5 5.5L21 5.5',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 9v9m4-9v9',upload:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',download:'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',close:'m5 5 14 14m0-14L5 19'};
export const icon=(id,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+(glyphs[id]||'')+'"/></svg>';
export function notify(text){ const bar=$('#notice');bar.textContent=text;bar.classList.add('visible');clearTimeout(notify.timer);notify.timer=setTimeout(()=>bar.classList.remove('visible'),3400); }
export const normalizeSrc=src=>typeof src==='string' && (src.startsWith('/room/')||/^data:image\/(?:webp|png|jpeg);base64,/.test(src))?src:'';
export const swatch=v=>/^#[0-9a-f]{3,8}$/i.test(v||'')?v:'#98948b';
export const initialPreset=['g01','g13','g17','g21','g25'];
export const presetLooks=[
 {key:'coat',ids:initialPreset,title:'그레이 체크 코트와 케이블 니트',reason:'체크 코트 안에 케이블 니트를 겹쳐 입고, 베이지 치노로 색을 이어 줘요.'},
 {key:'tailored',ids:['g03','g07','g16','g22'],title:'네이비 블레이저와 옥스퍼드 셔츠',reason:'네이비 블레이저와 울 슬랙스의 선을 살리고, 밝은 셔츠로 얼굴 주변을 정돈해요.'},
 {key:'field',ids:['g04','g11','g18','g24'],title:'필드 재킷과 차콜 카고',reason:'필드 재킷과 와이드 카고를 겹쳐 입고 검은 워커로 발목을 잡아 줘요.'},
 {key:'puffer',ids:['g02','g08','g15','g23','g26'],title:'숏 패딩과 인디고 데님',reason:'볼륨 있는 패딩에 스트레이트 데님을 맞추고, 운동화로 편하게 마무리해요.'}
];
export function signature(ids){return ids.filter(Boolean).slice().sort().join('|');}
export function findPreset(ids){return presetLooks.find(p=>signature(p.ids)===signature(ids));}
