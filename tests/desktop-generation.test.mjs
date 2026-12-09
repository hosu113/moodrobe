import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createStudio} from '../desktop/start.mjs';

test('personal desktop prepares matching requests, resumes after restart and returns only the completed job photo', async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'moodrobe-jobs-test-'));
  let server,origin;
  async function start(){
    server=createStudio({jobRoot:root}).listen(0,'127.0.0.1');
    await once(server,'listening');
    origin='http://127.0.0.1:'+server.address().port;
  }
  const stop=async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));};
  await start();
  t.after(async()=>{await stop();await rm(root,{recursive:true,force:true});});
  const post=(p,body)=>fetch(origin+p,{method:'POST',headers:{origin},body});
  const get=p=>fetch(origin+p);
  assert.match(await (await get('/')).text(),/id="wordmark"/);
  assert.match(await (await get('/studio?view=today')).text(),/data-personal-studio/);
  assert.equal((await (await get('/api/session')).json()).provider,'desktop');
  assert.equal((await fetch(origin+'/api/try-on',{method:'POST',headers:{origin:'https://example.org'}})).status,403);
  assert.equal((await get('/.git/config')).status,404);

  // Use an existing catalogue thumbnail only as a transport fixture.
  const sample=await readFile(new URL('../room/closet/ww03.webp',import.meta.url));
  const form=new FormData();
  form.set('front',new Blob([sample],{type:'image/webp'}),'front.webp');
  const make=async()=>{
    const r=await post('/api/model-portrait',form);
    assert.equal(r.status,202);
    return r.json();
  };
  const [a,b]=await Promise.all([make(),make()]);
  assert.equal(a.id,b.id);
  const dir=path.join(root,a.id), link=new URL(a.chatUrl);
  assert.equal(link.protocol,'codex:');
  assert.equal(link.searchParams.get('path'),dir);
  assert.deepEqual(await readFile(path.join(dir,'ref-01.webp')),sample);
  assert.match(await readFile(path.join(dir,'request.txt'),'utf8'),/THREE equal vertical columns/);
  const endpoint='/local/photos/'+a.id;
  assert.deepEqual(await (await get(endpoint)).json(),{status:'waiting'});
  await stop();await start();
  assert.equal((await make()).id,a.id);
  await writeFile(path.join(dir,'result.png'),sample.subarray(0,16));
  assert.deepEqual(await (await get(endpoint)).json(),{status:'waiting'});
  await writeFile(path.join(dir,'result.png'),sample);
  const result=await (await get(endpoint)).json();
  assert.equal(result.status,'ready');
  assert.equal(result.photo,'data:image/webp;base64,'+sample.toString('base64'));
  assert.equal((await post(endpoint+'/received')).status,200);
  assert.notEqual((await make()).id,a.id);

  const fitting=new FormData();
  fitting.set('views','triptych');
  fitting.set('references',JSON.stringify([{kind:'model',role:'front'},{kind:'item',cat:'상의',name:'케이블 니트',role:'정면'}]));
  for(const file of ['wearer','knit'])fitting.append('photo',new Blob([sample],{type:'image/webp'}),file+'.webp');
  const response=await post('/api/try-on',fitting);
  assert.equal(response.status,202);
  const fit=await response.json();
  assert.notEqual(fit.id,a.id);
  const prompt=await readFile(path.join(root,fit.id,'request.txt'),'utf8');
  assert.match(prompt,/케이블 니트/);
  assert.match(prompt,/ref-01.webp, ref-02.webp/);
  assert.match(prompt,/Preserve any face mask/);
  await writeFile(path.join(root,fit.id,'error.txt'),'generation unavailable');
  assert.equal((await (await get('/local/photos/'+fit.id)).json()).status,'failed');
  assert.notEqual((await (await post('/api/try-on',fitting)).json()).id,fit.id);
  assert.equal((await post('/api/try-on',new FormData())).status,400);
});
