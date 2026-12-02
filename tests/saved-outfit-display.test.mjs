import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultProfile} from '../room/common.js';
import {photoKey,selectedFitViews} from '../room/fitting.js';
import {fitItemInfo} from '../room/fit-library.js';
import {resolveSavedLook,garmentSwatch,availableSavedLook} from '../room/saved-styling.js';

const person={...defaultProfile,modelId:'personal'};
const shirt={id:'old-hood',cat:'상의',name:'워크샵 디비전 피그먼트 후드티 블랙 차콜',revision:0};
const denim={id:'jeans',cat:'하의',name:'연청 와이드 데님'};
const outfit=[denim,shirt],sampleKey=photoKey(outfit,defaultProfile),personalKey=photoKey(outfit,person);
const front='/room/personal-front.png',side='/room/personal-side.png',other='/room/sample.png';
test('selecting a personal model isolates library and diary images in every direction',()=>{
 const library={[sampleKey]:{front:other,side:other,back:other},[personalKey]:{front}};
 const stockDiary={profile:defaultProfile,archiveKey:sampleKey,photos:library[sampleKey]};
 assert.deepEqual(selectedFitViews(outfit,person,library,sampleKey,stockDiary),{front,side:'',back:''});
 assert.deepEqual(selectedFitViews(outfit,person,{[sampleKey]:library[sampleKey]},sampleKey,stockDiary),{front:'',side:'',back:''});
 const personalDiary={profile:person,archiveKey:personalKey,photos:{side}};
 assert.deepEqual(selectedFitViews(outfit,person,library,personalKey,personalDiary),{front,side,back:''});
 assert.equal(selectedFitViews(outfit,defaultProfile,library,personalKey,personalDiary).front,other);
});

test('old names-only outfits recover the real cover and metadata from other records',()=>{
 const img='data:image/webp;base64,dGVzdA==',old={...shirt,brand:'워크샵 디비전',warmth:4,photos:[{role:'정면',src:img}]};
 const archived={names:[shirt.name,denim.name]};
 const result=resolveSavedLook(sampleKey,archived,person,[denim],undefined,[old]);
 const recovered=result.parts.find(item=>item.cat==='상의');
 assert.equal(recovered.id,shirt.id);assert.equal(recovered.img,img);
 assert.equal(recovered.brand,old.brand);assert.equal(recovered.warmth,4);
 assert.equal(fitItemInfo(old).img,img);assert.notEqual(garmentSwatch(recovered),garmentSwatch(denim));
 const unavailable=resolveSavedLook(sampleKey,archived,person,[denim]).parts.find(item=>item.cat==='상의');
 assert.equal(unavailable.img,'');assert.equal(unavailable.id,shirt.id);
});

test('old photos remain readable while deleted or unresolved pieces cannot re-enter a day',()=>{
 for(const record of [{items:outfit},{names:outfit.map(i=>i.name)}]){
  const saved=resolveSavedLook(sampleKey,record,person,[denim],undefined,[shirt]);
  assert.equal(availableSavedLook(saved,new Set([denim.id])),false);
  assert.equal(availableSavedLook(saved,new Set(outfit.map(i=>i.id))),true);
  const replacements=outfit.map(i=>({...i,id:'new-'+i.id}));
  const legacy=resolveSavedLook(sampleKey,record,person,replacements);
  assert.equal(availableSavedLook(legacy,new Set(replacements.map(i=>i.id))),false);
 }
 assert.equal(availableSavedLook(null,new Set()),false);
});
