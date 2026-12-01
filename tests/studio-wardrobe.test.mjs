import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bottomPlacement,personalStudioSelection,studioSelection} from '../room/studio-wardrobe.js';

const room=new URL('../room/',import.meta.url);
const getJSON=async path=>JSON.parse(await readFile(new URL(path,room),'utf8'));
const [items,index,portraits]=await Promise.all(['closet/catalog.json','studio-fit/index.json','portraits/index.json'].map(getJSON));
const catalog=new Map(items.map(item=>[item.id,item]));
const angles=['front','side','back'];
const profile={modelId:'sample'};

test('a long coat preserves trouser proportions and shoes stay under the hems',()=>{
 for(const views of Object.values(index.lower)){
  for(const angle of angles){
   const lower=views[angle];
   const [cx,waist,width]=lower.hip;
   const withHemAt=y=>bottomPlacement({hip:[cx,y,width]},lower);
   const shortJacket=withHemAt(waist+85),longCoat=withHemAt(waist+350);
   assert.deepEqual(longCoat,shortJacket);
   assert.equal(Math.round(waist*longCoat.scaleY+longCoat.dy),waist);
   for(const place of [longCoat,withHemAt(waist-24)]){
    assert.equal(Math.round(1416*place.scaleY+place.dy),1416);
   }
  }
 }
});

test('each shoe has a continuous waistband-to-sole photograph and overlaps every compatible trouser hem',async()=>{
 const shoes=items.filter(item=>item.cat==='신발'),bottoms=items.filter(item=>item.cat==='하의');
 for(const shoe of shoes){
  for(const angle of angles){
   const frame=index.fitted[shoe.id][angle],bottom=index.lower[frame.bottom][angle];
   const [x,y,width,height]=frame.box;
   assert.equal(y,bottom.hip[1]);
   assert.equal(y+height,1416);
   assert.equal(frame.ankles.length,angle==='side'?1:2);
   assert.ok(frame.ankles.every(anchor=>anchor>x&&anchor<x+width));
   assert.ok(['shorts','skirt'].includes(catalog.get(frame.bottom).kind));
   for(const item of bottoms.filter(item=>item.gender===shoe.gender&&item.id!==frame.bottom)){
    assert.ok(index.lower[item.id][angle].hem>frame.shinY+15);
   }
   const bytes=await readFile(new URL('studio-fit/fitted-'+shoe.id+'-'+angle+'.webp',room));
   assert.equal(bytes.toString('ascii',8,12),'WEBP');
  }
 }
});

test('each catalog item can replace its own slot and preserves every other slot',()=>{
 for(const item of items){
  const ids=item.gender==='여성'?['f01','f04','f07','f10']:['g06','g09','g16','g24','g26'];
  const keep=ids.map(id=>catalog.get(id)).filter(original=>original.cat!==item.cat);
  const selected=studioSelection([...keep,item],profile,catalog);
  assert.deepEqual(Object.values(selected).filter(Boolean).sort(),[...keep,item].map(piece=>piece.id).sort());
 }
});

test('every stock garment has decodable WebP resources for all three directions',async()=>{
 async function photo(file){
  const bytes=await readFile(new URL(file,room));
  assert.equal(bytes.toString('ascii',0,4),'RIFF',file);
  assert.equal(bytes.toString('ascii',8,12),'WEBP',file);
  assert.ok(bytes.length>32,file);
 }
 for(const item of items){
  for(const angle of angles){
   const {id,cat}=item;
   if(cat==='모자'){
    assert.ok(portraits.hats['male/'+id+'/'+angle]?.box);
   }else if(cat==='하의'){
    assert.equal(index.lower[id][angle].ankles.length,angle==='side'?1:2);
   }else if(cat==='상의')assert.ok(index.upper[index.tops[id]][angle]);
   else if(cat==='아우터')assert.ok(index.shell[index.outers[id]][angle]);
   else assert.ok(index.shoe[id][angle]);
  }
 }
 for(const kind of ['upper','shell','lower','shoe']){
  for(const [id,views] of Object.entries(index[kind])){
   for(const angle of angles){
    const frame=views[angle];
    assert.ok(frame.box[2]>0&&frame.box[3]>0);
    await photo('studio-fit/'+kind+'-'+id+'-'+angle+'.webp');
    if(kind==='shoe'){
     assert.ok(frame.cuff>0);
     const [left,right]=frame.sockEdge;
     assert.ok(0<=left&&left<right&&right<frame.box[2]);
     await photo('studio-fit/worn-'+id+'-'+angle+'.webp');
    }
    if(frame.legsBox)await photo('studio-fit/legs-'+id+'-'+angle+'.webp');
    if(frame.opening)await photo('studio-fit/opening-'+id+'-'+angle+'.webp');
   }
  }
 }
 for(const angle of angles)await photo('studio-fit/hood-g12-'+angle+'.webp');
 assert.ok(index.upper[index.pairs['g06.g10']]);
 assert.ok(index.upper[index.pairs['g06.g12']]);
});

test('inner view retains the chosen shirt and private garments use their own fitting path',()=>{
 const base=['g06','g10','g16','g24','g26'].map(id=>catalog.get(id));
 assert.deepEqual(studioSelection(base,profile,catalog,true),{outer:'',top:'g10',bottom:'g16',shoe:'g24',hat:'g26'});
 assert.equal(studioSelection([...base,{id:'mine',cat:'가방'}],profile,catalog),null);
 assert.deepEqual(studioSelection(base,{...profile,modelId:'my-model'},catalog),studioSelection(base,profile,catalog));
});

test('a personal shirt uses its own directional photograph inside the selected studio jacket',()=>{
 const shirt={id:'mine',cat:'상의',name:'차콜 후드',img:'/room/closet/g12.webp',photos:[]};
 const outfit=[catalog.get('g05'),shirt,catalog.get('g16'),catalog.get('g21')];
 const p={...profile,gender:'남성',modelId:'personal'};
 const front=personalStudioSelection(outfit,p,catalog,'front');
 assert.equal(front.productTop.src,shirt.img);
 assert.equal(front.outer,'g05');
 assert.equal(front.bottom,'g16');
 assert.equal(personalStudioSelection(outfit,p,catalog,'back'),null);
 assert.equal(personalStudioSelection(outfit,p,catalog,'front',true),null);
});
