import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {events,looksFor,moods} from '../room/common.js';
import {corePieces,rankForDay} from '../room/outfit-rotation.js';
import {describeOutfit,isSuitLike,scoreLook,uncoveredInCoolWeather} from '../room/styling.js';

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
    assert.ok(feel>7||(design.outer&&design.top.warmth>=3));
    assert.ok(feel>=10||design.outer);
    assert.ok(feel<14||design.kind!=='insulated');
    assert.ok(feel<18||design.kind!=='wool');
    assert.equal(uncoveredInCoolWeather(design,feel),0);
   }
   previousCore=corePieces([model.design.top,model.design.bottom,model.design.outer].filter(Boolean));
  }
 }
});

const suitPresets=new Set(['tailored','m-talk','m-guest','w-interview','w-talk','w-guest']);
test('weather matching excludes suits and dress-shirt ensembles before the forecast and schedule ranking',()=>{
 for(const gender of ['남성','여성']){
  const presets=looksFor(gender),entries=presets.map(p=>({p,score:0,design:describeOutfit(p.ids.map(id=>byId.get(id)))}));
  for(const e of entries){
   assert.equal(isSuitLike(e.design),suitPresets.has(e.p.key),e.p.title);
   // A one-item candidate list also occurs when a garment is locked.
   const singleton=rankForDay([e],[],{...day,mood:'알아서'},[],{});
   assert.equal(singleton.length,suitPresets.has(e.p.key)?0:1);
   assert.equal(rankForDay([e],[],{...day,mood:'클래식'},[],{}).length,1);
  }
  for(const feel of [-6,2,7,11,16,22,29])for(const comment of ['',...events]){
   const context={...day,weather:{feel},mood:'알아서',comment};
   for(const options of [{preferMood:true},{preferMood:false},{}]){
    const result=rank(gender,context,options);
    assert.ok(result.length);
    assert.ok(result.every(e=>!suitPresets.has(e.p.key)));
   }
  }
 }
});

test('saved outfits without current product IDs use garment descriptions',()=>{
 const part=(cat,name)=>({cat,name});
 const formal=describeOutfit([part('상의','화이트 드레스 셔츠'),part('하의','네이비 정장 팬츠'),part('신발','블랙 더비')]);
 const other={...formal,top:part('상의','화이트 티셔츠')};
 const archived={p:{ids:['archived-dress'],exactItems:false},design:formal,score:200};
 const casual={p:{ids:['archived-casual'],exactItems:false},design:other,score:0};
 const weather={...day,mood:'알아서',plan:[{activity:'면접',time:'10:00'},{activity:'하객',time:'16:00'}]};
 assert.deepEqual(rankForDay([archived,casual],[],weather,[],{}).map(e=>e.p),[casual.p]);
 assert.deepEqual(rankForDay([archived],[],weather,[],{}),[]);
 assert.equal(isSuitLike(describeOutfit([part('아우터','차콜 테일러드 재킷')])),true);
});
