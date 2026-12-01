import {readdir, readFile} from 'node:fs/promises';
import {posix as path} from 'node:path';
const root=new URL('../room/',import.meta.url);
const mimes={'.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.wasm':'application/wasm','.bin':'application/octet-stream','.tflite':'application/octet-stream','.txt':'text/plain; charset=utf-8'};
export async function buildRoomAssets(){
 const assets={};
 async function walk(relative){
  for(const entry of await readdir(new URL(relative,root),{withFileTypes:true})){
   const name=path.join(relative,entry.name);
   if(entry.isDirectory()){await walk(name+'/');continue;}
   const mime=mimes[path.extname(name)];if(!mime)continue;
   assets['/room/'+name]={type:mime,data:(await readFile(new URL(name,root))).toString('base64')};
  }
 }
 await walk('');return assets;
}
