import test from 'node:test';
import assert from 'node:assert/strict';
import {roundProfileJaw,photoJawCorrection} from '../room/personal/profile-jaw.js';

function portrait(facing,{mask=true,step=true}={}){
 const width=110,height=125,data=new Uint8ClampedArray(4*width*height);
 for(let y=0;y<height;y++){
  const edge=y<89?22:step?38:22+Math.min(16,y-89);
  const color=y<89&&mask?[36,34,34,255]:[196,147,118,255];
  for(let x=edge;x<83;x++){
   const col=facing==='left'?x:width-1-x;
   data.set(color,4*(y*width+col));
  }
 }
 const face={x:facing==='left'?12:width-12-75,y:8,w:75,h:90};
 return {width,height,data,face};
}

for(const facing of ['left','right']){
 test('rounds the exposed neck under a '+facing+'-facing mask without repainting the face',()=>{
  const frame=portrait(facing),original=frame.data.slice();
  const skin={data:original.slice()};
  assert.equal(roundProfileJaw(frame,frame.face,facing,[frame,skin]),true);
  const changed=[];
  for(let y=0;y<frame.height;y++)for(let x=0;x<frame.width;x++){
   const k=4*(y*frame.width+x);
   if(frame.data[k+3]===original[k+3])continue;
   assert.equal(original[k+3],0);
   assert.ok(y>=89&&y<105);
   changed.push(k);
  }
  assert.ok(changed.length>=12);
  assert.deepEqual(frame.data,skin.data);
  for(let k=0;k<original.length;k+=4){
   if(original[k+3])assert.deepEqual(frame.data.subarray(k,k+4),original.subarray(k,k+4));
  }
 });
}
test('preserves a continuous neck and an unmasked profile',()=>{
 for(const options of [{step:false},{mask:false}]){
  const frame=portrait('left',options),original=frame.data.slice();
  assert.equal(roundProfileJaw(frame,frame.face,'left'),false);
  assert.deepEqual(frame.data,original);
 }
});

test('removes a keyed pink corner and continues the silhouette without a horizontal step',()=>{
 for(const facing of ['left','right']){
  const frame=portrait(facing),{width,data}=frame;
  const index=(x,y)=>4*(y*width+(facing==='left'?x:width-1-x));
  const skin=data.slice(index(45,93),index(45,93)+3);
  for(let y=89;y<98;y++){
   data.set([211,126,158,255],index(38,y));
   data.set([207,134,150,255],index(39,y));
  }
  const mask=data.slice(index(25,88),index(25,88)+4);
  assert.equal(roundProfileJaw(frame,frame.face,facing),true);
  let previous=22;
  for(let y=89;y<102;y++){
   let x=20;while(data[index(x,y)+3]<128)x++;
   assert.ok(x>=previous&&x-previous<=3);
   previous=x;
  }
  for(let y=90;y<98;y++)for(const x of [38,39]){
   const k=index(x,y);
   assert.ok(data[k+1]-data[k+2]>12,'skin at old matte edge has a warm undertone');
   assert.ok(data[k]-data[k+1]<skin[0]-skin[1]+12,'no residual red strip');
  }
  assert.deepEqual(data.slice(index(25,88),index(25,88)+4),mask);
 }
});

test('uses the uploaded contact shadow without changing dark mask pixels or fitting landmarks',()=>{
 for(const facing of ['left','right']){
  const frame=portrait(facing),before=frame.data.slice(),photo=before.slice();
  const index=(x,y)=>4*(y*frame.width+(facing==='left'?x:frame.width-1-x));
  for(let y=0;y<frame.height;y++)for(let x=0;x<frame.width;x++){
   const k=index(x,y);
   if(!photo[k+3])photo.set([48,45,44,255],k);
   if(x>=35&&x<80&&y>=82&&y<98){
    const light=65+Math.min(8,x-35)*12;
    photo.set([light,light*.78,light*.65,255],k);
   }
  }
  const correction=photoJawCorrection(frame,frame.face,facing,photo);
  assert.ok(correction?.pixels.length);
  for(const {x,y,before:old} of correction.pixels){
   const col=facing==='left'?x:frame.width-1-x;
   assert.ok(col>=27&&col<45&&y>=83&&y<96);
   assert.ok(!(old[3]&&old[0]===36),'dark cloth is protected');
  }
  assert.deepEqual(frame.data,before,'body and head geometry are input-only');
  const bare=portrait(facing,{mask:false});
  assert.equal(photoJawCorrection(bare,bare.face,facing,photo),null);
 }
});
