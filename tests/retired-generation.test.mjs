import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

test('archived versions serve saved pages and close all three generation routes locally',async t=>{
 const net=t.mock.method(globalThis,'fetch',()=>{throw Error('Unexpected network request');});
 const visit=(path,init)=>worker.fetch(new Request('https://studio.test'+path,init),{});
 assert.equal((await visit('/')).status,200);
 assert.deepEqual(await (await visit('/api/status')).json(),{configured:false});
 for(const kind of ['try-on','advice','garment']){
  const path='/api/'+kind;
  assert.equal((await visit(path)).status,405);
  const headers={origin:'https://studio.test'};
  assert.equal((await visit(path,{method:'POST',headers})).status,401);
  const res=await visit(path,{method:'POST',headers:{...headers,'oai-authenticated-user-id':'test-user'}});
  assert.equal(res.status,410);
 }
 assert.equal(net.mock.callCount(),0);
});
