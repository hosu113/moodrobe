import {readFile,writeFile,mkdir,copyFile,unlink} from 'node:fs/promises';
import {buildDesignTemplate,designPaths,names} from '../designs/build.mjs';
import {buildRoomAssets} from './room-assets.mjs';
import {build} from 'esbuild';
const [login, wardrobe, projectPhotos, pcJobs, stylist, naver] = await Promise.all([
 readFile('worker/login.html','utf8'),
 build({entryPoints:['worker/wardrobe.js'],bundle:true,write:false,format:'iife',globalName:'wardrobeApi',platform:'browser',target:'es2022'}),
 build({entryPoints:['worker/project-photos.js'],bundle:true,write:false,format:'iife',globalName:'projectPhotos',platform:'browser',target:'es2022'}),
 build({entryPoints:['worker/pc-jobs.js'],bundle:true,write:false,format:'iife',globalName:'pcJobs',platform:'browser',target:'es2022'}),
 build({entryPoints:['worker/stylist.js'],bundle:true,write:false,format:'iife',globalName:'stylist',platform:'browser',target:'es2022'}),
 build({entryPoints:['worker/naver.js'],bundle:true,write:false,format:'iife',globalName:'naverAuth',
   platform:'browser',target:'es2022',minify:true,define:{'process.env':'{}'}})
]);
const [designTemplate,assets,page,archive,worker]=await Promise.all([buildDesignTemplate(),buildRoomAssets(),readFile('index.html','utf8'),readFile('studio-v4.html','utf8'),readFile('worker/index.js','utf8')]);
const editions=Object.fromEntries(designPaths.map((path,index)=>{const edition=index?'D':'A';return [path,{edition,title:names[edition]}];}));
const source=worker.replace('/* STUDIO_HTML */ ""',()=>JSON.stringify(page))
 .replace("import * as wardrobeApi from './wardrobe.js';",()=>wardrobe.outputFiles[0].text)
 .replace("import * as projectPhotos from './project-photos.js';",()=>projectPhotos.outputFiles[0].text)
 .replace("import * as pcJobs from './pc-jobs.js';",()=>pcJobs.outputFiles[0].text)
 .replace("import * as stylist from './stylist.js';",()=>stylist.outputFiles[0].text)
 .replace("import * as naverAuth from './naver.js';",()=>naver.outputFiles[0].text)
 .replace('/* LOGIN_HTML */ ""',()=>JSON.stringify(login))
 .replace('/* DESIGN_PAGES */ {}',()=>JSON.stringify({'/studio-v4.html':archive}))
 .replace('/* DESIGN_EDITIONS */ {}',()=>JSON.stringify(editions))
 .replace('/* DESIGN_TEMPLATE */ ""',()=>JSON.stringify(designTemplate))
 .replace('/* ROOM_ASSETS */ {}',()=>JSON.stringify(assets));
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',source);
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await unlink('dist/index.html').catch(e=>{if(e.code!=='ENOENT')throw e;});
