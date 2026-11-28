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
export const thermalOffset=3;
export function normalizeThermal(value){
 const offset=Number(value);
 return Number.isFinite(offset)?Math.sign(offset)*thermalOffset:0;
}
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
export const initialPreset=['g12','g20','g21'];
export const femaleInitial=['f01','f04','f07','f10'];
export const hairChoices=gender=>gender==='여성'?['내린 머리','묶음']:['짧게','없음'];
export function basePhoto(profile){
 const sex=profile.gender==='여성'?'female':'male';
 const hair=profile.hair===hairChoices(profile.gender)[1]?'alternate':'default';
 return '/room/models/'+sex+(profile.build==='듬직'?'-stocky-':'-')+hair+'.webp';
}
export function looksFor(gender){return presetLooks.filter(p=>(p.gender||'남성')===gender);}

export const presetLooks=[
 {key:'campus',ids:initialPreset,title:'후디와 미드 워시 데님',short:'후디 & 데님',reason:'넉넉한 후디에 일자로 떨어지는 청바지를 맞췄어요. 흰 스니커즈가 검은 상의와 균형을 잡아 줘요.'},
 {key:'m-layer',ids:['g05','g10','g17','g22','g25'],title:'스트라이프 셔츠와 가디건',short:'가디건 레이어드',reason:'셔츠의 잔줄무늬가 보이도록 가디건을 열어 입고, 코튼 팬츠와 로퍼를 더했어요.'},
 {key:'m-trucker',ids:['g06','g09','g16','g24','g26'],title:'데님 트러커와 메리노 니트',short:'트러커 & 니트',reason:'짧은 데님 재킷 아래로 니트 밑단이 살짝 보이게 입어요. 짙은 슬랙스가 재킷의 색을 살려 줘요.'},
 {key:'m-polo',ids:['g14','g19','g21','g25'],title:'네이비 폴로와 코튼 쇼츠',short:'폴로 & 쇼츠',reason:'카라 티에 여유 있는 쇼츠와 낮은 스니커즈를 맞춘 가벼운 조합이에요.'},
 {key:'w-campus',gender:'여성',ids:femaleInitial,title:'트랙 재킷과 와이드 데님',short:'트랙 & 데님',reason:'짧은 네이비 트랙 재킷에 밝은 와이드 데님을 입어요. 옆선의 흰 줄과 실버 러너가 가볍게 이어져요.'},
 {key:'w-denim',gender:'여성',ids:['f02','f05','f08','f11'],title:'데님 재킷과 롱스커트',short:'데님 & 롱스커트',reason:'짧은 데님 재킷 아래로 검은 A라인 스커트를 길게 떨어뜨리고, 메리제인으로 마무리해요.'},
 {key:'w-knit',gender:'여성',ids:['f03','f06','f09','f12'],title:'버터 가디건과 플리츠 슬랙스',short:'가디건 & 슬랙스',reason:'버터색 가디건과 아이보리 골지가 부드럽게 이어져요. 차콜 슬랙스의 주름이 실루엣을 정리해 줘요.'},
 {key:'m-talk',ids:['mg01','g16','g22'],title:'스카이블루 셔츠와 울 슬랙스',short:'옥스퍼드 & 슬랙스',reason:'연한 블루 셔츠가 얼굴 주변을 밝게 보여 줘요. 셔츠를 차콜 슬랙스 안으로 넣고 소매 끝을 단정하게 맞추세요.'},
 {key:'m-family',ids:['g05','g07','g17','g22'],title:'오트밀 가디건과 베이지 치노',short:'가디건 & 치노',reason:'오트밀 가디건 밑으로 흰 셔츠 깃만 살짝 보여 주세요. 베이지 치노와 브라운 로퍼가 이어져 첫인상이 부드러워요.'},
 {key:'m-guest',ids:['g03','g09','g16','mg02'],title:'체크 블레이저와 메리노 니트',short:'블레이저 & 더비',reason:'네이비 체크 안쪽은 짙은 메리노 니트 한 색으로 정리해요. 차콜 팬츠를 구두 위에 살짝 닿게 입으면 예식 사진에서도 선이 깔끔해요.'},
 {key:'w-interview',gender:'여성',ids:['fw01','fw02','f09','fw03'],title:'네이비 블레이저와 화이트 옥스퍼드',short:'블레이저 & 로퍼',reason:'네이비 재킷에 흰 셔츠를 받치면 얼굴 쪽으로 시선이 모여요. 주름선이 곧은 차콜 슬랙스와 검은 로퍼로 단정하게 마무리해요.'},
 {key:'w-talk',gender:'여성',ids:['fw04','f09','fw03'],title:'스카이블루 셔츠와 플리츠 슬랙스',short:'블루 셔츠 & 슬랙스',reason:'밝은 블루 셔츠가 상체에 포인트를 줘요. 셔츠 자락을 플리츠 슬랙스 안에 넣으면 움직일 때도 허리선이 정돈돼요.'},
 {key:'w-family',gender:'여성',ids:['f03','f04','f08','f11'],title:'버터 가디건과 A라인 롱스커트',short:'가디건 & 메리제인',reason:'버터색 가디건 아래로 흰 티의 목선만 보이게 입어요. 검은 A라인 스커트와 메리제인이 부드러운 색감에 단정함을 더해요.'},
 {key:'w-guest',gender:'여성',ids:['fw05','f08','f11'],title:'더스티 플럼 블라우스와 블랙 스커트',short:'플럼 블라우스 & 스커트',reason:'채도를 낮춘 플럼색이 예식에 어울리는 포인트예요. 블라우스의 타이는 느슨하게 묶고 스커트와 구두는 검정으로 이어 주세요.'},
 {key:'w-winter',gender:'여성',ids:['ww01','ww02','f09','ww03'],title:'차콜 숏 패딩과 크림 케이블 니트',short:'패딩 & 첼시 부츠',reason:'숏 패딩 안으로 도톰한 케이블 니트를 겹쳐 보온을 챙겨요. 와이드 슬랙스 밑단이 첼시 부츠 위에 살짝 얹히도록 입어요.'},
 {key:'w-summer',gender:'여성',ids:['f04','f07','f10'],title:'화이트 티와 라이트 워시 데님',short:'화이트 티 & 연청',reason:'밝은 데님에 흰 티를 가볍게 입고 실버 러너로 마무리해요. 티 앞부분만 살짝 넣으면 와이드 팬츠의 길이가 살아나요.'},
 {key:'coat',ids:['g01','g13','g17','g21','g25'],title:'그레이 체크 코트와 케이블 니트',reason:'체크 코트 안에 케이블 니트를 겹쳐 입고, 베이지 치노로 색을 이어 줘요.'},
 {key:'tailored',ids:['g03','g07','g16','g22'],title:'네이비 블레이저와 옥스퍼드 셔츠',reason:'네이비 블레이저와 울 슬랙스의 선을 살리고, 밝은 셔츠로 얼굴 주변을 정돈해요.'},
 {key:'field',ids:['g04','g11','g18','g24'],title:'필드 재킷과 차콜 카고',reason:'필드 재킷과 와이드 카고를 겹쳐 입고 검은 워커로 발목을 잡아 줘요.'},
 {key:'puffer',ids:['g02','g08','g15','g23','g26'],title:'숏 패딩과 인디고 데님',reason:'볼륨 있는 패딩에 스트레이트 데님을 맞추고, 운동화로 편하게 마무리해요.'}
];
export function signature(ids){return ids.filter(Boolean).slice().sort().join('|');}
export function findPreset(ids){return presetLooks.find(p=>signature(p.ids)===signature(ids));}
