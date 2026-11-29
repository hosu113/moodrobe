import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {events,looksFor,moods} from '../room/common.js';
import {corePieces,rankForDay} from '../room/outfit-rotation.js';
import {describeOutfit,scoreLook,uncoveredInCoolWeather} from '../room/styling.js';

const catalog=JSON.parse(readFileSync(new URL('../room/closet/catalog.json',import.meta.url)));
const byId=new Map(catalog.map(item=>[item.id,item]));
const day={date:'2026-11-30',weather:{feel:11},mood:'꾸안꾸',comment:'',thermal:0};
function rank(gender,context,preferences){
 const entries=looksFor(gender).map(p=>{
  const design=describeOutfit(p.ids.map(id=>byId.get(id)));
  return {p,design,score:scoreLook(design,context)};
 });
 return rankForDay(entries,[],context,[],preferences);
}

test('cool weather takes precedence over exact mood, schedule and outfit rotation',()=>{
 const previousCore=corePieces(looksFor('남성').find(p=>p.key==='puffer').ids.map(id=>byId.get(id)));
 const [casual]=rank('남성',day,{preferMood:true,previousCore});
 assert.equal(casual.design.bottom.kind,'chinos');
 assert.equal(casual.design.outer.kind,'cardigan');
 for(const gender of ['남성','여성'])for(const mood of moods)for(const comment of ['',...events]){
  const ranked=rank(gender,{...day,mood,comment},{preferMood:true,previousCore});
  assert.ok(ranked.length);
  assert.ok(ranked.every(e=>!uncoveredInCoolWeather(e.design,11)));
 }
 assert.ok(rank('남성',day,{}).every(e=>e.p.key!=='m-polo'));
});

test('warm days allow shorts, including when the same mood was used on a cold day',()=>{
 const warm={...day,weather:{feel:27}};
 assert.equal(rank('남성',warm,{preferMood:true})[0].p.key,'m-polo');
 const plan=[{activity:'수업',time:'12:00'},{activity:'여행',time:'20:00'}];
 const hourlyFeels=Array(24).fill(27);hourlyFeels[20]=11;
 assert.ok(rank('남성',{...warm,weather:{feel:27,hourlyFeels},plan},{}).every(e=>e.p.key!=='m-polo'));
});

test('older saved garment names and layered short sleeves use the actual coverage',()=>{
 const outfit={top:{name:'네이비 카라 티'},bottom:{name:'코튼 쇼츠'}};
 assert.equal(uncoveredInCoolWeather(outfit,11),2);
 assert.equal(uncoveredInCoolWeather({...outfit,outer:{name:'니트 조끼'}},11),2);
 assert.equal(uncoveredInCoolWeather({...outfit,outer:{name:'니트 가디건'}},11),1);
 assert.equal(uncoveredInCoolWeather({top:{kind:'tee',name:'긴팔 티셔츠'},bottom:{name:'베이지 치노'}},11),0);
});

test('all dates, moods and schedule chips respect layers before dress code or rotation',()=>{
 const feels=[-2,11,9,9,14,9,10,19,10,11,6,9,4,-4,-6,-6];
 for(const gender of ['남성','여성'])for(const [index,feel] of feels.entries()){
  const date=new Date(Date.UTC(2026,10,29+index)).toISOString().slice(0,10);
  let previousCore;
  for(const mood of moods)for(const comment of ['',...events]){
   const context={date,weather:{feel},thermal:0,mood,comment};
   const [model]=rank(gender,context,{preferMood:true,previousCore});
   const cards=rank(gender,context,{}).filter(e=>e.p.key!==model.p.key).slice(0,2);
   for(const {design} of [model,...cards]){
    assert.ok(feel>0||design.outer?.warmth>=4);
    assert.ok(feel>5||(design.outer&&design.top.warmth>=3));
    assert.ok(feel>=10||design.outer);
    assert.ok(feel<14||design.kind!=='insulated');
    assert.ok(feel<18||design.kind!=='wool');
    assert.equal(uncoveredInCoolWeather(design,feel),0);
   }
   previousCore=corePieces([model.design.top,model.design.bottom,model.design.outer].filter(Boolean));
  }
 }
});
