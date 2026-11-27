import {readFile,writeFile,mkdir,copyFile,unlink} from 'node:fs/promises';
import {buildDesignTemplate,designPaths,names} from '../designs/build.mjs';
import {buildRoomAssets} from './room-assets.mjs';
const [designTemplate,assets,page,archive,worker]=await Promise.all([buildDesignTemplate(),buildRoomAssets(),readFile('index.html','utf8'),readFile('studio-v4.html','utf8'),readFile('worker/index.js','utf8')]);
const editions=Object.fromEntries(designPaths.map((path,index)=>{const edition=index?'D':'A';return [path,{edition,title:names[edition]}];}));
const source=worker.replace('/* STUDIO_HTML */ ""',()=>JSON.stringify(page))
 .replace('/* DESIGN_PAGES */ {}',()=>JSON.stringify({'/studio-v4.html':archive}))
 .replace('/* DESIGN_EDITIONS */ {}',()=>JSON.stringify(editions))
 .replace('/* DESIGN_TEMPLATE */ ""',()=>JSON.stringify(designTemplate))
 .replace('/* ROOM_ASSETS */ {}',()=>JSON.stringify(assets));
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',source);
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await unlink('dist/index.html').catch(e=>{if(e.code!=='ENOENT')throw e;});
