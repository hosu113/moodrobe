import { readFile, writeFile, mkdir, copyFile, unlink } from 'node:fs/promises';
const html = await readFile('index.html','utf8');
const code = await readFile('worker/index.js','utf8');
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',code.replace('/* STUDIO_HTML */ ""',()=>JSON.stringify(html)));
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await unlink('dist/index.html').catch(e=>{if(e.code!=='ENOENT')throw e});
