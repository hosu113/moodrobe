import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {hatBox,clearBrows} from '../room/headwear.js';

const folder=new URL('../room/portraits/',import.meta.url);
const index=JSON.parse(await readFile(new URL('index.json',folder),'utf8'));

test('cap and beanie fit the measured temples in each camera view',async()=>{
 for(const [id,views] of Object.entries(index.headwear)){
  for(const [angle,part] of Object.entries(views)){
   const bytes=await readFile(new URL(part.file+'.webp',folder));
   assert.equal(bytes.toString('ascii',8,12),'WEBP');
   assert.ok(part.crown[0][0]<.03&&part.crown.at(-1)[0]>.97);
   for(const head of Object.values(index.heads)){
    const [cx,brow,temples,depth]=head.hatMount;
    const [x,y,w,h]=hatBox(part,head.hatMount);
    assert.ok(temples>0&&depth>0);
    assert.ok(x<=cx-temples*.44&&x+w>=cx+temples*.44);
    assert.ok(y<brow-depth*.48);
    assert.ok(y+h<brow+depth*.32);
    if(id==='g25'&&angle==='side')assert.ok(x<cx-temples*.65);
   }
  }
 }
});

test('a curved brim clears each eye independently and can sit lower at the temples',()=>{
 const original=[40,10,68,43],eyes=[{x:60,y:52},{x:84,y:51}],depth=65;
 for(const part of Object.values(index.headwear)){
  const {hem}=part.front,[x,y,w,h]=clearBrows(original,hem,eyes,depth);
  assert.deepEqual([x,w,h],[original[0],original[2],original[3]]);
  for(const [i,t] of hem.entries()){
   const position=x+w*i/(hem.length-1);
   for(const eye of eyes)if(Math.abs(position-eye.x)<=depth*.065)assert.ok(y+h*t<=eye.y-depth*.075+1e-6);
  }
  assert.ok(y+h*Math.max(...hem)>eyes[1].y-depth*.075);
 }
 const lowTemple=[1,.55,.5,.55,1],seated=[0,20,100,45];
 assert.deepEqual(clearBrows(seated,lowTemple,[{x:42,y:53},{x:58,y:53}],65),seated);
});
