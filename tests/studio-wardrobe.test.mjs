import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bottomPlacement,studioSelection,waistbandLift} from '../room/studio-wardrobe.js';
import {joinAtCuff} from '../room/studio-lower.js';
import {exampleFootwear,brownDerbyUpper} from '../room/personal/example-footwear.js';

const room=new URL('../room/',import.meta.url);
test('a recommended shoe uses its directional worn view and respects replacement photos',()=>{
 const img='/room/style-examples/brown-derbys.webp';
 const product={img,photos:[{role:'정면',src:img},{role:'옆면',src:'/my-shoe-side.webp'}]};
 assert.deepEqual(exampleFootwear(product,'front'),{id:'mg02',brownLeather:true});
 assert.equal(exampleFootwear(product,'side'),null);
 assert.equal(exampleFootwear(product,'back').id,'mg02');
 assert.equal(exampleFootwear({...product,img:'/my-new-shoe.webp'},'front'),null);
});
test('the brown derby finish keeps transparent edges, ankle and outsole',()=>{
 const upper=[42,40,39,255],skin=[211,158,124,255],sole=[23,23,22,255],transparent=[0,0,0,0];
 const rows=[transparent,skin,upper,upper,upper,upper,upper,sole];
 const data=new Uint8ClampedArray(rows.flat());
 brownDerbyUpper({data,width:1,height:rows.length});
 const pixel=y=>Array.from(data.subarray(y*4,y*4+4));
 assert.deepEqual(pixel(0),transparent);assert.deepEqual(pixel(1),skin);
 assert.ok(pixel(3)[0]>upper[0]&&pixel(3)[0]-pixel(3)[2]>upper[0]-upper[2]);
 assert.deepEqual(pixel(7),sole);assert.equal(pixel(3)[3],255);
});
const getJSON=async path=>JSON.parse(await readFile(new URL(path,room),'utf8'));
const [items,index,portraits]=await Promise.all(['closet/catalog.json','studio-fit/index.json','portraits/index.json'].map(getJSON));
const catalog=new Map(items.map(item=>[item.id,item]));
const angles=['front','side','back'];
const profile={modelId:'sample'};

test('a gap between a photographed hem and waistband closes without raising the soles',()=>{
 const upper={hip:[280,660,160]},lower={hip:[280,654,160]};
 function edge(opaque){
  return {getImageData(x,y,w,h){
   const data=new Uint8ClampedArray(w*h*4);
   for(let row=0;row<h;row++)for(let col=0;col<w;col++)
    if(opaque(y+row))data[4*(row*w+col)+3]=255;
   return {data};
  }};
 }
 const shirt={getContext:()=>edge(y=>y<=643)};
 const lift=waistbandLift(upper,shirt,lower,edge(y=>y>=655));
 assert.equal(lift,15);
 assert.equal(waistbandLift(upper,shirt,lower,edge(y=>y>=637)),0);
 const place=bottomPlacement(upper,lower,lift);
 assert.ok(lower.hip[1]*place.scaleY+place.dy<=643);
 assert.equal(Math.round(1416*place.scaleY+place.dy),1416);
});

test('changing shoes keeps the original calf up to a curved cuff without copying the old toe',()=>{
 const width=6,height=20,ref=new Uint8ClampedArray(width*height*4),data=new Uint8ClampedArray(ref.length);
 const leg=[218,173,142,255],donor=[182,142,120,255],loafer=[126,68,23,255],boot=[24,25,27,255];
 const edge=[10,9,8,9,12,17],at=(x,y)=>4*(y*width+x);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  ref.set(y<14?leg:loafer,at(x,y));
  data.set(y<edge[x]?donor:boot,at(x,y));
 }
 joinAtCuff({data,width,height},ref,[0,width],8,14);
 const pixel=(x,y)=>Array.from(data.slice(at(x,y),at(x,y)+4));
 assert.deepEqual(pixel(0,9),leg);
 assert.deepEqual(pixel(0,10),boot);
 assert.deepEqual(pixel(2,8),boot);
 assert.deepEqual(pixel(5,15),donor);
 assert.deepEqual(pixel(5,17),boot);
});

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
 assert.equal(studioSelection(base,{modelId:'my-model'},catalog),null);
});
