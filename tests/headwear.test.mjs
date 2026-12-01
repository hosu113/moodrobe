import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {hatBox} from '../room/headwear.js';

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
