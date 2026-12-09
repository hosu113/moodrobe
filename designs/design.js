'use strict';
const items = {
 jacket:['코튼 퍼티그 재킷','아우터','올리브','item-0'], tee:['아이보리 크루넥','상의','아이보리','item-1'],
 jeans:['스트레이트 데님','하의','인디고','item-2'], sneakers:['레더 스니커즈','신발','아이보리','item-3'],
 blazer:['투 버튼 블레이저','아우터','차콜','item-4'], oxford:['옥스퍼드 셔츠','상의','화이트','item-5'],
 slacks:['셋업 슬랙스','하의','차콜','item-6'], derbies:['레더 더비','신발','블랙','item-7'],
 stripe:['스트라이프 셔츠','상의','스카이 블루','item-8'], chinos:['스트레이트 치노','하의','샌드','item-9'],
 raw:['데님 재킷','아우터','다크 인디고','night-jacket'], gray:['차콜 티셔츠','상의','차콜','night-tee'],
 washed:['워시드 블랙 진','하의','워시드 블랙','night-denim'], runners:['실버 러닝화','신발','실버 그레이','night-shoes'],
 shell:['라이트 셸 재킷','아우터','샌드','shell'], navy:['네이비 치노','하의','네이비','navy-chinos']
};
const looks = {
 day:{paper:['올리브 재킷과','인디고 데님.'],en:['Field','notes.'],title:'올리브 재킷과 인디고 데님',event:'등교',lines:['선선한 등굣길, 아이보리 티 위에','퍼티그 재킷을 가볍게 걸친다.'],photo:'daylight',items:['jacket','tee','jeans','sneakers']},
 night:{paper:['밤 산책을 위한','검은 데님.'],en:['After','hours.'],title:'밤 산책을 위한 데님 룩',event:'저녁 약속',lines:['워시드 블랙 진에 실버 러닝화를 더해','어두운 착장에 밝은 한 점을 남겼어요.'],photo:'midnight',items:['raw','gray','washed','runners']},
 rain:{paper:['비가 그치면,','가벼운 셸.'],en:['Rain','check.'],title:'비에 대비한 가벼운 겹옷',event:'야외 일정',lines:['가벼운 셸 아래에 줄무늬 셔츠를 입고,','네이비 치노와 더비로 색을 차분히 이어요.'],photo:'cloudbreak',items:['shell','stripe','navy','derbies']},
 pitch:{paper:['발표가 있는','수요일.'],en:['On','stage.'],title:'발표를 위한 스트라이프 셔츠',event:'팀 발표',lines:['얼굴 가까이에는 밝은 줄무늬 셔츠를,','아래에는 차콜 슬랙스와 검은 더비를 맞췄어요.'],photo:'presentation',portrait:true,items:['stripe','slacks','derbies']},
 family:{paper:['첫인사에는','옥스퍼드 셔츠.'],en:['Family','table.'],title:'첫인사를 위한 옥스퍼드 룩',event:'상견례',lines:['흰 셔츠의 반듯한 칼라를 살리고,','부드러운 샌드 치노로 편안한 인상을 더했어요.'],photo:'family',portrait:true,items:['oxford','chinos','derbies']},
 interview:{paper:['면접을 위한','차콜 셋업.'],en:['Quiet','form.'],title:'면접을 위한 차콜 테일러링',event:'면접',lines:['재킷과 슬랙스의 차콜 톤을 이어 주고,','흰 옥스퍼드와 검은 구두로 단정하게 마무리해요.'],photo:'interview',portrait:true,items:['blazer','oxford','slacks','derbies']}
};
const paths={save:'M6 3h12v18l-6-4-6 4z',edit:'M4 20l4-1 11-11-3-3L5 16zM14 7l3 3',sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2 M16.5 12a4.5 4.5 0 1 1-9 0a4.5 4.5 0 0 1 9 0',pin:'M12 22S5 14 5 9a7 7 0 1 1 14 0c0 5-7 13-7 13z M14 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0',check:'m4 12 5 5 10-11',prev:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7'};
const $=s=>document.querySelector(s);
const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
const esc=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photo=(key,alt='')=>'<img src="'+media[key]+'" alt="'+esc(alt)+'">';
const validLook=id=>Object.hasOwn(looks,id);
const stateKey='moodrobe.designs.saved.v1';
let saved=[];try{const v=JSON.parse(localStorage.getItem(stateKey)||'[]');if(Array.isArray(v))saved=[...new Set(v.filter(validLook))]}catch{}
const url=new URL(location.href);
let edition=['A','D'].includes(url.searchParams.get('view'))?url.searchParams.get('view'):document.documentElement.dataset.edition;
let current=validLook(url.searchParams.get('look'))?url.searchParams.get('look'):(edition==='A'?'day':'night');
let comment='',noticeTimer,previousFocus=null;
if(validLook(url.searchParams.get('look'))){
 try{comment=sessionStorage.getItem('moodrobe.designs.comment')||''}catch{}
}
function chooseLook(note){
 if(/면접|인터뷰/.test(note))return /정장.{0,3}(말고|없이|빼)|캐주얼/.test(note)?'pitch':'interview';
 if(/상견례|부모님|첫인사/.test(note))return 'family';
 if(/발표|세미나|프레젠테이션|회의/.test(note))return 'pitch';
 if(/비가|비 예보|우천|장마|야외/.test(note))return 'rain';
 if(/저녁|밤|데이트|공연|약속/.test(note))return 'night';
 if(/등교|학교|캠퍼스|일상|수업|데님/.test(note))return 'day';
 return null;
}
function deck(){
 const basis=chooseLook(comment);
 const order=edition==='A'?['day','pitch','night']:['night','day','rain'];
 if(basis)order.unshift(basis);
 const unique=[...new Set(order)].slice(0,3);
 if(!unique.includes(current))unique[unique.length-1]=current;
 return unique;
}
function say(t){const n=$('#notice');n.textContent=t;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{n.textContent=''},2450)}
function saveButton(cls){const on=saved.includes(current);return '<button class="'+cls+'" data-action="save" aria-pressed="'+on+'">'+icon(on?'check':'save')+(on?'저장됨':'이 룩 저장')+'</button>'}
function step(action,label,ico){return '<button class="step" data-action="'+action+'" aria-label="'+label+'">'+icon(ico)+'</button>'}
function pager(){return step('prev','이전 착장','prev')+'<output>'+(deck().indexOf(current)+1)+' / '+deck().length+'</output>'+step('next','다음 착장','next')}
function imageArea(l,extra){return '<figure class="photo '+(l.portrait?'portrait':'')+'">'+photo(l.photo,l.title+' 전신 착장')+'<button class="image-trigger" data-action="zoom" aria-label="전신 착장 확대"></button>'+extra+'</figure>'}
function itemButton(id){const [name,cat,,src]=items[id];return '<button class="item" data-item="'+id+'">'+photo(src)+'<span><small>'+cat+'</small><strong>'+name+'</strong></span></button>'}
function action(name,label,ico=''){return '<button class="text-action" data-action="'+name+'">'+(ico?icon(ico):'')+label+'</button>'}
function lines(arr){return arr.map(s=>'<span>'+s+'</span>').join('')}
function editorial(l){
 return '<div class="datebar"><div class="stamp"><time class="numbers" datetime="2026-11-25">2026. 11. 25</time><span>수요일</span></div><span class="weather" title="비교용 예시 날씨">'+icon('sun')+'아산　12°　습도 48%</span></div>'+
 '<section class="editorial"><div class="editor-copy"><div class="kicker paper-kicker">'+(comment?'일정별 코디':'오늘의 코디')+'</div><h1 class="paper-title">'+lines(l.paper)+'</h1><p class="lead">'+lines(l.lines)+'</p><div class="editor-actions">'+saveButton('solid')+action('brief',comment?'오늘 일정 수정':'오늘 일정 추가','edit')+'</div></div>'+imageArea(l,'<div class="paper-pages">'+pager()+'</div>')+'</section>'+
 '<section class="pieces"><div><h2>착장 구성</h2><p>내 옷장 · '+l.items.length+'벌</p></div><div class="item-list" style="--count:'+l.items.length+'">'+l.items.map(itemButton).join('')+'</div></section>'
}
function film(l){
 const detailIds=[l.items[0],l.items.at(-1)];
 return '<section class="film"><div class="film-main">'+imageArea(l,'<span class="location" title="비교용 예시 날씨">'+icon('pin')+'성수동　/　8°</span>')+
 '<div class="film-foot"><time datetime="2026-11-25">11월 25일　수요일</time><div class="pages">다른 착장 '+pager()+'</div></div></div><div class="film-side"><div class="kicker">'+l.event+'</div><h1 class="film-title" lang="en">'+lines(l.en)+'</h1><h2>'+l.title+'</h2><p class="lead">'+lines(l.lines)+'</p><section class="details"><h3>착장 디테일</h3><div class="detail-grid">'+detailIds.map(id=>'<button class="detail" data-item="'+id+'">'+photo(items[id][3],items[id][0]+' 디테일')+'<small>'+items[id][0]+'</small></button>').join('')+'</div></section>'+saveButton('solid film-save')+'<div class="film-links">'+action('brief',comment?'일정 수정':'오늘 일정','edit')+action('next','다시 추천받기')+'</div></div></section>';
}
function render(){
 const l=looks[current],paper=edition==='A';document.documentElement.dataset.edition=edition;document.title='Moodrobe · '+(paper?'데일리 페이퍼':'심야 룩북');
 $('.brand').innerHTML=paper?'Moodrobe<b>.</b>':'Moodrobe';$('.current').textContent=paper?'오늘의 코디':'룩북';
 $('#main').innerHTML=paper?editorial(l):film(l);
 $('#edition-label').textContent=(paper?'A · 데일리 페이퍼':'D · 심야 룩북')+'　/　시안용 날씨';
 $('.compare').textContent='같은 착장으로 '+(paper?'D안':'A안')+' 보기';
}
function change(id){if(validLook(id)){current=id;render()}}
function cycle(n){const d=deck();change(d[(d.indexOf(current)+n+d.length)%d.length])}
const dialog=$('dialog');
function showDialog(title,body){
 if(!dialog.open)previousFocus=document.activeElement;
 $('#dialog-title').textContent=title;$('#dialog-body').innerHTML=body;
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;dialog.querySelector('.close').focus();
}
dialog.addEventListener('close',()=>{if(previousFocus?.isConnected)previousFocus.focus();else $('main').focus({preventScroll:true})});
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
function brief(){showDialog('오늘 일정','<form id="brief-form"><label class="brief-field">어떤 자리에 가나요? <small>선택</small><textarea maxlength="400" name="note" placeholder="예) 오늘은 팀 발표가 있어.">'+esc(comment)+'</textarea></label><div class="presets">'+['팀 발표','상견례','기업 면접','저녁 약속'].map(t=>'<button type="button" data-example="'+t+'">'+t+'</button>').join('')+'</div><div class="dialog-actions"><button class="solid" type="submit">코디 추천받기</button><button type="button" class="outline" data-action="clear">일정 없이 보기</button></div></form>')}
function applyBrief(note){comment=note.trim();try{sessionStorage.setItem('moodrobe.designs.comment',comment)}catch{}
 const match=chooseLook(comment);change(match||(edition==='A'?'day':'night'));dialog.close();say(!comment?'기본 코디를 표시했어요.':match?'일정에 맞춘 코디를 표시했어요.':'기본 코디를 표시했어요. 발표·면접·상견례 같은 일정을 입력해 보세요.')}
function closet(){showDialog('내 옷장','<div class="shelf">'+Object.entries(items).map(([id,[name,,,src]])=>'<button data-item="'+id+'">'+photo(src)+'<strong>'+name+'</strong></button>').join('')+'</div>')}
function itemDetail(id){
 const [name,cat,color,src]=items[id];
 const first=Object.keys(looks).find(k=>looks[k].items.includes(id));
 showDialog(name,photo(src,name).replace('<img ','<img class="big-photo" ')+'<p class="caption">'+cat+' · '+color+'</p><div class="dialog-actions"><button class="outline" data-action="closet">옷장 목록</button><button class="solid" data-look="'+(looks[current].items.includes(id)?current:first)+'">이 옷의 착장 보기</button></div>');
}
function savedLooks(){
 showDialog('저장한 룩',saved.length?saved.map(k=>'<button class="saved-row" data-look="'+k+'">'+photo(looks[k].photo)+'<strong>'+looks[k].title+'</strong><span>열기</span></button>').join(''):'<p class="subtle">아직 저장한 룩이 없어요. 마음에 드는 착장에서 ‘이 룩 저장’을 눌러 보세요.</p>');
}
function toggleSave(){const on=saved.includes(current);saved=on?saved.filter(k=>k!==current):[current,...saved];let temporary=false;try{localStorage.setItem(stateKey,JSON.stringify(saved))}catch{temporary=true}render();document.querySelector('[data-action=save]').focus({preventScroll:true});say((on?'저장을 해제했어요.':'룩을 저장했어요.')+(temporary?' 이 창에서만 유지돼요.':''))}
function compare(){
 const next=edition==='A'?'D':'A';if(location.protocol.startsWith('http')&&location.pathname.startsWith('/designs/')){
  const to=new URL(next==='A'?'Moodrobe-A.html':'Moodrobe-D.html',location.href);to.searchParams.set('look',current);location.assign(to.href);return;
 }
 edition=next;render();scrollTo({top:0,behavior:'instant'});
}
const actions={home:()=>{if(dialog.open)dialog.close();scrollTo({top:0,behavior:'instant'})},save:toggleSave,saved:savedLooks,closet,brief,clear:()=>applyBrief(''),close:()=>dialog.close(),prev:()=>cycle(-1),next:()=>cycle(1),compare,
 model:()=>showDialog('내 모델','<div class="model-summary">'+photo('model','기본 남성 모델')+'<div><strong>기본 남성 모델</strong><p>165 cm　/　50 kg</p></div></div>'),
 zoom:()=>showDialog(looks[current].title,photo(looks[current].photo,looks[current].title+' 전신 착장').replace('<img ','<img class="big-photo" '))};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.action)actions[b.dataset.action]?.();else if(b.dataset.item)itemDetail(b.dataset.item);else if(b.dataset.look){change(b.dataset.look);dialog.close()}else if(b.dataset.example){const f=$('textarea');f.value=b.dataset.example;f.focus()}});
document.addEventListener('submit',e=>{if(e.target.id==='brief-form'){e.preventDefault();applyBrief(new FormData(e.target).get('note')||'')}});
window.addEventListener('storage',e=>{if(e.key!==stateKey)return;try{const arr=JSON.parse(e.newValue||'[]');if(Array.isArray(arr)){saved=arr.filter(validLook);render();if(dialog.open&&$('#dialog-title').textContent==='저장한 룩')savedLooks()}}catch{}});
document.addEventListener('keydown',e=>{if(dialog.open||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();cycle(e.key==='ArrowRight'?1:-1)}});
render();
