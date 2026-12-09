import test from 'node:test';
import assert from 'node:assert/strict';
import {softenRearOpening} from '../room/personal/rear-neckline.js';

function rearPhoto({center=140,curve=0,skin=[188,137,115],open=false,covered=false}={}){
 const width=280,height=550,data=new Uint8ClampedArray(4*width*height);
 for(let y=15;y<532;y++)for(let x=center-67;x<center+68;x++){
  const u=x-center;
  let rgb;
  if(y>=98||!open&&y>=84&&Math.abs(u)<43)rgb=[98+(x+y)%7,103,97];
  if(!covered&&y>=80&&y<=101+curve*Math.max(0,1-(u/19)**2)&&Math.abs(u)<=19)rgb=skin;
  if(y<83&&Math.abs(u)<27)rgb=[29,26,26];
  if(rgb)data.set([...rgb,255],4*(y*width+x));
 }
 return {width,height,data};
}

test('only a flat rear opening moves, using the existing skin and lining',()=>{
 for(const [center,skin] of [[140,[237,181,155]],[102,[103,75,63]]]){
  const frame=rearPhoto({center,skin}),before=frame.data.slice();
  assert.equal(softenRearOpening(frame),true);
  const byte=(x,y)=>4*(y*frame.width+x);
  assert.deepEqual(frame.data.slice(0,byte(0,93)),before.slice(0,byte(0,93)));
  assert.deepEqual(frame.data.slice(byte(0,120)),before.slice(byte(0,120)));
  assert.ok(frame.data[byte(center,103)]-frame.data[byte(center,103)+2]>25);
  assert.deepEqual(frame.data.slice(byte(center+25,103),byte(center+25,103)+4),before.slice(byte(center+25,103),byte(center+25,103)+4));
  const once=frame.data.slice();
  assert.equal(softenRearOpening(frame),false);
  assert.deepEqual(frame.data,once);
 }
});

test('natural openings, hair-covered napes and bare neck silhouettes stay intact',()=>{
 for(const options of [{curve:7},{covered:true},{open:true}]){
  const frame=rearPhoto(options),before=frame.data.slice();
  assert.equal(softenRearOpening(frame),false);
  assert.deepEqual(frame.data,before);
 }
});
