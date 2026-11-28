import {categories,findPreset,normalizeSrc} from './common.js';
import {photoKey} from './fitting.js';
import {savedFits,fitPieces,fitProfile} from './fit-library.js';
import {archivedSlot,classifyGarment} from './garment.js';
import {describeOutfit,occasionFor} from './styling.js';

function recoverPieces(key,record,byId,available){
 const tokens=fitPieces(key);
 if(record.items?.length){
  return record.items.filter(i=>i&&i.name).map(i=>{
   const live=byId.get(i.id);
   const same=live&&String(i.revision||0)===String(live.revision||0);
   return {...(same?live:{}),...i,img:normalizeSrc(i.img)||(same?live.img:'')};
  });
 }
 // Keys sort IDs, but the old names array follows the dressing order.
 const names=[...(record.names||[])],parts=[],unmatched=[];
 for(const token of tokens){
  const live=byId.get(token.id),index=names.indexOf(live?.name);
  if(live&&(!record.names?.length||index>=0)){
   if(String(live.revision||0)===token.revision)parts.push(live);
   else{
    const name=index>=0?names[index]:live.name,cat=index>=0?archivedSlot(name):live.cat;
    parts.push({...classifyGarment({cat,name}),id:token.id,revision:token.revision,cat,name});
   }
   if(index>=0)names.splice(index,1);
  }else unmatched.push(token);
 }
 for(const [n,name] of names.entries()){
  if(typeof name!=='string'||!name.trim())continue;
  const matches=available.filter(i=>i.name===name);
  const known=matches.length===1?matches[0]:null,cat=known?.cat||archivedSlot(name);
  const token=unmatched.length===1&&names.length===1?unmatched[0]:null;
  parts.push({...classifyGarment({cat,name}),...known,name,cat,
   id:token?.id||'archived-name:'+n+':'+encodeURIComponent(name),revision:token?.revision||'0'});
 }
 return parts;
}
export function resolveSavedLook(key,record,profile,available,byId=new Map(available.map(i=>[i.id,i]))){
 const original=fitProfile(key);
 const parts=recoverPieces(key,record,byId,available);
 parts.sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat));
 const design=describeOutfit(parts);
 const complete=design.complete;
 const title=[design.outer||design.top,design.bottom].filter(Boolean).map(i=>i.name).join(' · ')||parts[0]?.name||'저장한 AI 코디';
 const exactModel=key.startsWith(photoKey([],profile)+'|');
 const exactItems=parts.length>0&&parts.length===fitPieces(key).length&&parts.every(i=>{
  const live=byId.get(i.id);return live&&live.name===i.name&&live.cat===i.cat&&String(live.revision||0)===String(i.revision||0);
 });
 return {key,ids:parts.map(i=>i.id),parts,design,title,complete,gender:original.gender,
  original,exactModel,exactItems,editable:exactModel&&exactItems&&new Set(parts.map(i=>i.cat)).size===parts.length,
  rankable:parts.some(i=>['아우터','상의','하의','신발'].includes(i.cat))};
}
export function savedLooks(photos,profile,available){
 const byId=new Map(available.map(i=>[i.id,i]));
 return savedFits(photos).filter(([key])=>fitProfile(key).gender===profile.gender)
  .map(([key,record])=>resolveSavedLook(key,record,profile,available,byId));
}

function particle(word,closed,open){
 const code=word.charCodeAt(word.length-1)-0xac00;
 return code>=0&&code<=11171&&code%28?closed:open;
}
// Use the garments saved with the photo, including older outfits with partial metadata.
export function outfitStyleNote(look,{comment='',plan}={}) {
 const d=look.design, top=d.top?.name||'', bottom=d.bottom?.name||'', outer=d.outer?.name||'';
 const shoe=d.shoe?.name||'';
 if (!top&&!bottom&&!outer&&!shoe) return look.parts.some(i=>i.cat==='모자')
  ? '모자의 색을 상의에 한 번 더 쓰면 시선이 얼굴 쪽에 머물러요.' : '사진에 옷 정보가 남아 있지 않아요.';
 const occasion=occasionFor(plan?.map(e=>e.description||e.activity).join(' · ')||comment)?.[0];
 const preset=findPreset(look.parts.map(i=>i.id));
 let composition, tip;
 if (/립스탑|트레일 팬츠/.test(bottom)) {
  composition=/셸|쉘/.test(outer)?'매끈한 셸과 잔격자가 보이는 립스탑 팬츠를 겹쳤어요. 틸과 올리브의 색 차이가 두 소재의 경계를 살려 줘요.':
   (top?top+' 아래로 ':'')+'립스탑 팬츠가 곧게 떨어져서 포켓과 허리 벨트가 자연스럽게 눈에 들어와요.';
  tip='바짓단 조임끈은 신발 혀가 보일 만큼만 당겨 보세요. 발목에 원단이 조금 남아야 무릎을 굽힐 때도 편해요.';
 } else if (/배럴/.test(bottom)) {
  composition=(/트랙/.test(outer)?'허리에서 끝나는 트랙 재킷 덕분에':/후드/.test(top)?'후드의 넉넉한 어깨 아래로':'허리 아래로')+' 배럴 데님의 둥근 옆선이 잘 보여요. 무릎 부근에 볼륨이 모이고 발목에서 다시 좁아지는 조합이에요.';
  tip=/트랙/.test(outer)?'재킷 지퍼를 가슴 아래까지 열어 이너 색을 세로로 보여 주세요. 바짓단은 러너의 앞코가 보이는 길이가 좋아요.':'상의 밑단은 허리 바로 아래에서 한 번 접어 길이를 잡아 보세요. 데님 밑단이 신발 뒤축에 밟히지 않으면 옆선이 그대로 살아요.';
 } else if (/투턱/.test(bottom)) {
  composition=/럭비/.test(top)?'럭비 셔츠의 굵은 가로줄과 치노의 세로 주름이 만나 상하의가 모두 넉넉해도 허리 위치가 보여요.':
    (top?top+'에 ':'')+'앞주름 두 개가 잡힌 치노를 받쳐 허벅지부터 여유 있게 떨어지는 실루엣을 만들었어요.';
  tip='상의 앞자락은 바지 중앙에만 가볍게 넣어 보세요. 양옆의 턱이 눌리지 않아 걸을 때 주름이 자연스럽게 열려요.';
 } else if (/스웨트팬츠/.test(bottom)) {
  composition=/가디건/.test(outer)?'가디건의 짜임과 스웨트팬츠의 부드러운 표면에 차이가 있어 편한 차림에도 층이 보여요.':
   (/맨투맨|멜란지/.test(top)?'상의와 팬츠에 반복되는 멜란지 그레이가 자연스럽게 이어져요.':'그레이 스웨트팬츠의 곧은 통이 상의 아래로 부드럽게 떨어져요.');
  tip='허리 끈으로 바지 위치부터 맞추고 밑단이 신발 등에 한 번만 접히게 입어 보세요. 밑단이 바닥에 끌리지 않아 옆모습도 단정해요.';
 } else if (/피코트/.test(outer)) {
  composition='피코트의 넓은 라펠과 두 줄 단추가 상체에 무게를 줘요.'+(/스커트/.test(bottom)?' 그 아래에서 A라인 스커트가 퍼지면서 옆선이 부드러워져요.':' 곧게 내려오는 하의와 로퍼를 매치하면 단추선 아래로 시선이 이어져요.');
  tip='셔츠 깃은 코트 라펠 안에 넣고 양쪽 높이를 맞춰 주세요. 앉을 때 앞단추를 풀어 두면 겹친 앞섶이 배 쪽에서 들뜨지 않아요.';
 } else if (/모크넥/.test(top)) {
  composition='블랙 모크넥이 목선에서 짧게 올라와 얼굴 주변이 간결해요.'+(bottom?' '+bottom+'의 허리선을 드러내면 상체부터 다리까지 선이 이어져요.':'');
  tip='니트 밑단을 얇게 접어 넣고 옆구리에 남는 원단만 살짝 빼 주세요. 목둘레는 접지 않고 세워 두는 편이 단정해요.';
 } else if (/체크 코트/.test(outer)&&/케이블/.test(top)) {
  composition='큰 체크와 케이블 짜임이 모두 도드라져서, 코트 사이로 보이는 니트의 폭이 인상을 바꿔요.';
  tip='실내에서는 코트 앞을 손바닥 너비로 열어 짜임을 보여 주세요. 치노 밑단은 스니커즈 위에 살짝 닿게 두면 긴 코트 아래 발끝이 가벼워 보여요.';
 } else if (/블레이저/.test(outer)&&top) {
  composition=outer+'의 각진 어깨선이 중심을 잡고, '+top+particle(top,'이','가')+' 라펠 사이로 보여 얼굴 쪽에 시선이 모여요.';
  tip=/셔츠|블라우스/.test(top)?'상의 앞뒤를 고르게 넣고 깃을 재킷 라펠 안에 정리해 보세요. 팔을 내렸을 때 셔츠 소매가 살짝 보이면 두 겹이 구분돼요.':'니트가 뭉치지 않게 겨드랑이와 소매부터 펴고 재킷을 걸쳐 주세요. 앉을 때는 앞단추를 풀면 허리 주름이 덜 잡혀요.';
 } else if (/스커트/.test(bottom)) {
  composition=bottom+particle(bottom,'이','가')+' 아래로 퍼지면서 '+(top?top+'의 밑단이':'상의 끝이')+' 허리 비율을 결정해요.';
  tip=/타이/.test(top)?'블라우스는 스커트 안에 넣고 목의 타이는 느슨하게 한 번 묶어 보세요. 타이 끝이 허리 위에서 멈추면 매듭과 스커트 선이 모두 보여요.':'상의 앞자락을 허리선에 맞추고 양옆을 조금 빼 주세요. 옆에서 봤을 때 스커트가 허리부터 자연스럽게 퍼지면 잘 맞은 거예요.';
 } else if (/패딩|파카/.test(outer)) {
  composition=outer+'의 볼륨이 상체에 모여요.'+(bottom?' '+bottom+'의 옆선이 보이면 겉옷 아래 비율이 또렷해져요.':'');
  tip=/후드|후디/.test(top)?'후드는 목 뒤에서 한 번 펴서 패딩 밖으로 빼 주세요. 두께가 뒷목에 몰리지 않아 옆에서 봐도 어깨가 편안해 보여요.':'안쪽 상의 밑단이 패딩 아래로 길게 겹치면 앞부분만 접어 주세요. 실내에서 지퍼를 조금 열면 이너 색도 보여요.';
 } else if (/가디건/.test(outer)&&top) {
  composition=outer+'의 단추선을 따라 '+top+particle(top,'이','가')+' 세로로 보여 포근한 상의에 윤곽이 생겨요.';
  tip='위아래 단추를 하나씩 풀어 목과 허리에 여유를 주세요. 앉았다 일어날 때 밑단이 말려 올라가는 것도 줄어들어요.';
 } else if (top&&bottom) {
  const color=d.contrast?'상하의의 밝기 차이로 허리선이 또렷해요.':d.tonal?'두 옷의 밝은 톤이 이어져 실루엣이 길어 보여요.':
   /데님/.test(bottom)?'데님의 결이 상의와 다른 질감을 더해 줘요.':/슬랙스|치노/.test(bottom)?'바지가 곧게 떨어져 상의의 여유가 살아나요.':'상의와 바지가 만나는 위치에 따라 다리 비율이 달라 보여요.';
  composition=top+'에 '+bottom+particle(bottom,'을','를')+' 매치했어요. '+color;
  tip=preset&&look.parts.every(i=>!Number(i.revision))?preset.reason:
   /쇼츠/.test(bottom)?'상의 끝이 쇼츠 주머니 입구를 살짝 덮도록 정리해 보세요. 서 있을 때와 앉을 때 모두 하의 길이가 보여요.':
   /와이드|카고/.test(bottom)?'상의 앞자락을 조금 넣고, 바짓단은 신발 앞코가 보일 만큼만 내려 주세요. 바지의 넉넉한 폭이 더 잘 보여요.':
   /셔츠/.test(top)?'셔츠 앞자락을 넣은 뒤 양옆을 한 번 당겨 여유를 주세요. 앉아도 단추선이 팽팽해지지 않는 정도면 좋아요.':
   '상의 밑단을 허리 근처에 맞춘 뒤 옆모습을 확인해 보세요. 바짓단이 신발 위에 가볍게 닿으면 위아래 길이가 균형을 이뤄요.';
 } else {
  const piece=outer||top||bottom||shoe;
  composition=piece+particle(piece,'을','를')+' 중심으로 입는 조합이에요.';
  tip=top||outer?'팔을 앞으로 뻗었을 때 어깨가 당기지 않도록 소매와 어깨선을 정리해 보세요.':bottom?'앉았을 때 허리가 조이지 않는 위치에 맞춰 주세요.':'발등에 압박이 생기지 않는지 몇 걸음 걸어 확인해 주세요.';
 }
 if (occasion==='면접'&&/블레이저/.test(outer)) tip+=' 면접에서는 앉기 직전에 재킷 단추를 풀면 앞섶이 들뜨지 않아요.';
 if (occasion==='발표'&&/셔츠/.test(top)&&!/티셔츠/.test(top)) tip+=' 발표 전 손을 들어 소매 끝이 손바닥까지 내려오지 않는지도 확인해 보세요.';
 return composition+'\n'+tip;
}
