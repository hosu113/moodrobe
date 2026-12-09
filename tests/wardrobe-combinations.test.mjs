import assert from 'node:assert/strict';
import test from 'node:test';
import {styleExamples} from '../room/style-examples.js';
import {wardrobeCombos} from '../room/wardrobe-planner.js';

const day={gender:'남성',date:'2026-12-01',weather:{feel:11},mood:'꾸안꾸',brief:''};
const hoodie={id:'own-top',cat:'상의',name:'등록한 후드티',gender:'남성'};
const jeans={id:'jeans',cat:'하의',name:'스트레이트 데님',gender:'공용'};
const cap={id:'cap',cat:'모자',name:'볼캡',gender:'공용'};

test('manual fitting keeps selected items, optional accessories and missing slots',()=>{
 const draft=wardrobeCombos({...day,owned:[hoodie,jeans,cap],manual:true});
 assert.deepEqual(draft.looks,[[hoodie,jeans,cap]]);
 assert.deepEqual(draft.missing,['신발']);
 const empty=wardrobeCombos({...day,owned:[],manual:true});
 assert.deepEqual(empty.looks,[[]]);
 assert.deepEqual(empty.missing,['상의','하의','신발']);
});

test('a purchase candidate keeps its slot and a different profile is filtered',()=>{
 const candidate={...hoodie,id:'candidate'};
 const other={...cap,id:'other',gender:'여성'};
 const draft=wardrobeCombos({...day,owned:[hoodie,jeans,other],candidate,manual:true});
 assert.deepEqual(draft.looks,[[candidate,jeans]]);
 assert.deepEqual(draft.missing,['신발']);
});

test('the full ranked list is available beyond the first two examples',()=>{
 for(const gender of ['남성','여성'])for(const cat of ['상의','하의','신발','아우터']){
  const ranked=styleExamples(cat,[hoodie],{...day,gender});
  assert.ok(ranked.length>2);
  assert.equal(new Set(ranked.map(e=>e.example.id)).size,ranked.length);
  assert.ok(ranked.every(e=>!e.example.gender||e.example.gender===gender));
 }
});
