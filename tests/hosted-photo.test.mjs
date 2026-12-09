import test from 'node:test';
import assert from 'node:assert/strict';
import {absoluteFolder,referenceFiles,writeReferences} from '../room/hosted-photo.js';
import worker from '../worker/index.js';

test('owner can prepare all portrait directions without an API key and references keep their order',async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected outbound call')});
  const form=new FormData();
  for(const role of ['back','side','front','faceDetail'])form.set(role,new Blob([role],{type:'image/png'}),role+'.png');
  const origin='https://studio.test';
  const response=await worker.fetch(new Request(origin+'/api/model-portrait',{method:'POST',body:form,headers:{
    origin,'oai-authenticated-user-id':'test','oai-authenticated-user-email':'test@example.test'
  }}),{MOODROBE_OWNER_EMAIL:'test@example.test'});
  assert.equal(response.status,200);
  const brief=await response.json(),files=referenceFiles('/api/model-portrait',form,brief);
  assert.deepEqual(await Promise.all(files.slice(0,-1).map(f=>f.blob.text())),['front','side','back','faceDetail']);
  assert.match(await files.at(-1).blob.text(),/ref-01.png, ref-02.png, ref-03.png, ref-04.png/);
  assert.equal(network.mock.callCount(),0);
  assert.throws(()=>referenceFiles('/api/model-portrait',form,{...brief,referenceCount:1}));
  assert.equal(absoluteFolder('"C:\\Users\\Alice\\My Folder"','My Folder'),'C:\\Users\\Alice\\My Folder');
  assert.throws(()=>absoluteFolder('C:\\Other','My Folder'));
  const written=new Map(), dir={getFileHandle:async name=>({createWritable:async()=>({
    write:async blob=>written.set(name,await blob.text()),close:async()=>{}
  })})};
  const root={getDirectoryHandle:async name=>{assert.equal(name,'Moodrobe-test');return dir;}};
  assert.equal(await writeReferences(root,'Moodrobe-test',files),dir);
  assert.equal(written.get('ref-01.png'),'front');
  assert.match(written.get('request.txt'),/result.png/);
  assert.deepEqual([...written.keys()],files.map(f=>f.name));
});
