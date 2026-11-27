import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
const base=new URL('./',import.meta.url);
export const designPaths=['/designs/Moodrobe-A.html','/designs/Moodrobe-D.html'];
export const names={'A':'데일리 페이퍼','D':'심야 룩북'};
export async function buildDesignTemplate(){
 const [template,css,js,files]=await Promise.all([readFile(new URL('page.html',base),'utf8'),readFile(new URL('design.css',base),'utf8'),readFile(new URL('design.js',base),'utf8'),readdir(new URL('assets/',base))]);
 const media={};const fonts={};
 for(const file of files.sort()){
  const value=(await readFile(new URL('assets/'+file,base))).toString('base64');
  if(file.endsWith('.webp'))media[file.slice(0,-5)]='data:image/webp;base64,'+value;
  if(file.endsWith('.woff'))fonts[file.slice(0,-5)]='data:font/woff;base64,'+value;
 }
 const faces=[['MR Print','print','italic'],['MR Korean Serif','kor-serif','normal'],['MR Condensed','condensed','normal']].map(([family,key,style])=>
  '@font-face{font-family:"'+family+'";src:url("'+fonts[key]+'") format("woff");font-weight:700;font-style:'+style+';font-display:swap}').join('\n');
 return template.replace('/* DESIGN_CSS */',()=>css.replace('/* EMBEDDED_FONTS */',()=>faces)).replace('/* MEDIA */ {}',()=>JSON.stringify(media)).replace('/* DESIGN_JS */',()=>js);
}
export async function buildDesigns(){
 const common=await buildDesignTemplate();
 return Object.fromEntries(designPaths.map((path,i)=>{const edition=i?'D':'A';return [path,common.replace('__EDITION__',edition).replace('__TITLE__',names[edition])]}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dir=resolve(process.argv[2]||'dist/designs');await mkdir(dir,{recursive:true});const pages=await buildDesigns();
 for(const [path,page] of Object.entries(pages))await writeFile(join(dir,path.split('/').at(-1)),page);
}
