import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {outfitNotes} from '../room/outfit-notes.js';
import {presetLooks} from '../room/common.js';

const closet=JSON.parse(readFileSync(new URL('../room/closet/catalog.json',import.meta.url),'utf8'));
const pieces=(...ids)=>ids.map(id=>closet.find(i=>i.id===id));
test('guidance follows the actual layers, shoes and skirt instead of a preset caption',()=>{
 const look=pieces('g06','g09','g16','g24','g26');
 const notes=outfitNotes(look);
 assert.match(notes.features,/트러커 재킷.*울 슬랙스/);
 assert.match(notes.wear,/니트 앞자락/);
 const skirt=outfitNotes(pieces('f02','f05','f08','f11'));
 assert.match(skirt.features,/A라인/);
 assert.match(skirt.wear,/메리제인 플랫/);
 assert.doesNotMatch(skirt.wear,/바짓단|바지 주름|셔츠 앞섶/);
 const inner=outfitNotes(look.filter(i=>i.cat!=='아우터'));
 assert.doesNotMatch(JSON.stringify(inner),/트러커|겉옷 사이/);
});
test('forecast notes distinguish observations, probabilities and missing data',()=>{
 const look=pieces('g05','g10','g17','g22'),guide=(weather,thermal)=>outfitNotes(look,{weather,thermal}).wear;
 assert.equal(guide({example:true,feel:-10,icon:'snow'}),outfitNotes(look).wear);
 assert.equal(guide({feel:null,rain:null}),outfitNotes(look).wear);
 assert.match(guide({feel:8,rain:70}),/비가 올 가능성/);
 assert.match(guide({feel:8,icon:'rain'}),/비가 오니/);
 assert.match(guide({feel:1,icon:'snow',rain:80}),/눈에 젖은/);
 assert.match(guide({feel:9},-3),/체감 9°C.*보온 이너/);
 assert.match(guide({feel:25}),/겉옷을 벗어/);
 assert.match(outfitNotes(pieces('g14','g19','g21'),{weather:{feel:5}}).wear,/긴바지/);
});
test('uploaded items and older saved looks use recorded traits and one relevant activity',()=>{
 const look=[{id:'custom',cat:'상의',name:'리넨 셔츠'},{id:'old',cat:'하의',name:'스커트'}];
 const notes=outfitNotes(look,{plan:[{activity:'발표'},{activity:'기타',description:'저녁 상견례'}]});
 assert.match(notes.features,/리넨 셔츠/);
 assert.match(notes.wear,/발표/);
 assert.match(outfitNotes(look,{comment:'상견례'}).wear,/상견례/);
 assert.doesNotMatch(JSON.stringify(notes),/신발|방수|단추|색 대비/);
 assert.equal(outfitNotes([]),null);
 assert.match(outfitNotes([{id:'x',name:'캔버스 볼캡',cat:'모자'}]).wear,/챙/);
});
test('each preset shows exactly two complete sentences even when weather and schedules apply',()=>{
 for(const p of presetLooks){
  for(const weather of [undefined,{feel:1,rain:75},{feel:25}]){
   const n=outfitNotes(pieces(...p.ids),{mood:p.mood,weather,comment:'출근'});
   assert.deepEqual(Object.keys(n),['features','wear']);
   for(const sentence of Object.values(n)){
    assert.match(sentence,/^[^.!?]+[.]$/u,p.key);
    assert.doesNotMatch(sentence,/undefined|null/);
   }
  }
 }
});
