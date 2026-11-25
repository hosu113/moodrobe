import {readFile,writeFile,mkdir,copyFile,unlink} from 'node:fs/promises';
import {buildDesigns} from '../designs/build.mjs';
import {buildRoomAssets} from './room-assets.mjs';
const [designs,assets,page,archive,worker]=await Promise.all([buildDesigns(),buildRoomAssets(),readFile('index.html','utf8'),readFile('studio-v4.html','utf8'),readFile('worker/index.js','utf8')]);
designs['/studio-v4.html']=archive;
const source=worker.replace('/* STUDIO_HTML */ ""',()=>JSON.stringify(page))
 .replace('/* DESIGN_PAGES */ {}',()=>JSON.stringify(designs))
 .replace('/* ROOM_ASSETS */ {}',()=>JSON.stringify(assets));
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',source);
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await unlink('dist/index.html').catch(e=>{if(e.code!=='ENOENT')throw e;});
