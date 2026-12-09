import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, writeFile, readdir, lstat, realpath, rm, stat} from 'node:fs/promises';
import path from 'node:path';

const lifetime = 24 * 60 * 60 * 1000;
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const allowed = new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]);
const missing = error => error.code === 'ENOENT';

function mediaType(bytes) {
  if (bytes.length < 16) return '';
  if (bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) &&
      bytes.subarray(-8,-4).toString() === 'IEND') return 'image/png';
  if (bytes.readUInt16BE(0) === 0xffd8 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9) return 'image/jpeg';
  if (bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP' &&
      bytes.readUInt32LE(4) + 8 === bytes.length) return 'image/webp';
  return '';
}

export class PhotoJobs {
  constructor(root) {
    this.root = path.resolve(root);
    this.preparing = new Map();
  }

  async folder(id) {
    if (!idPattern.test(id)) throw new Error('unknown');
    const parent = await realpath(this.root);
    const dir = path.join(parent,id);
    if ((await lstat(dir)).isSymbolicLink() || path.relative(parent,await realpath(dir)) !== id) throw new Error('unknown');
    return dir;
  }

  async prepare(form) {
    await mkdir(this.root,{recursive:true,mode:0o700});
    const files = [];
    const hash = createHash('sha256');
    const prompt = form.get('prompt');
    hash.update(prompt);
    for (const [index,photo] of form.getAll('image[]').entries()) {
      const bytes = Buffer.from(await photo.arrayBuffer());
      const name = 'ref-' + String(index+1).padStart(2,'0') + '.' + allowed.get(photo.type);
      files.push({name,bytes});
    }
    const mask = form.get('mask');
    if (mask) files.push({name:'mask.png',bytes:Buffer.from(await mask.arrayBuffer())});
    for (const {name,bytes} of files) hash.update(name).update(createHash('sha256').update(bytes).digest());
    const key = hash.digest('hex');
    if (this.preparing.has(key)) return this.preparing.get(key);
    const task = this.reuseOrCreate(key,prompt,files);
    this.preparing.set(key,task);
    try { return await task; } finally { this.preparing.delete(key); }
  }

  async reuseOrCreate(key,prompt,files) {
    for (const entry of await readdir(this.root,{withFileTypes:true})) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      const dir = await this.folder(entry.name).catch(()=>null);
      if (!dir) continue;
      const meta = await readFile(path.join(dir,'job.json'),'utf8').then(JSON.parse).catch(()=>null);
      if (!meta) continue;
      if (Date.now() - meta.created > lifetime) {
        await rm(dir,{recursive:true,force:true});
      } else if (meta.key === key && !(await stat(path.join(dir,'received')).then(()=>true,()=>false)) &&
          !(await stat(path.join(dir,'error.txt')).then(()=>true,()=>false))) {
        return this.descriptor(entry.name,dir);
      }
    }
    const id = randomUUID(), dir = path.join(await realpath(this.root),id);
    await mkdir(dir,{mode:0o700});
    await Promise.all(files.map(f=>writeFile(path.join(dir,f.name),f.bytes,{mode:0o600})));
    const request = [
      'Use the built-in ChatGPT image generation tool with the attached references. Create the actual photograph.',
      'Read the reference files from this folder, in this order: ' + files.filter(f=>f.name.startsWith('ref-')).map(f=>f.name).join(', ') + '.',
      files.some(f=>f.name==='mask.png')?'mask.png is a protection guide for reference 1: retain opaque pixels and edit the transparent clothing region.':'',
      prompt,
      'Save the actual generated image at result.png in THIS folder. If the tool saves it elsewhere, copy the generated file here. Do not substitute a source image, draw an approximation, or call a paid API. If generation fails, write a short Korean explanation to error.txt.'
    ].filter(Boolean).join('\n\n');
    await writeFile(path.join(dir,'request.txt'),request,{mode:0o600});
    await writeFile(path.join(dir,'job.json'),JSON.stringify({key,created:Date.now()}),{mode:0o600});
    return this.descriptor(id,dir);
  }

  descriptor(id,dir) {
    const url = new URL('codex://threads/new');
    url.searchParams.set('path',dir);
    url.searchParams.set('prompt','이 폴더의 request.txt와 참고 사진을 읽고 ChatGPT 내장 이미지 생성으로 무드로브용 이미지를 만들어 주세요. 완성 이미지를 같은 폴더의 result.png로 저장해 주세요.');
    return {id,chatUrl:url.href};
  }

  async result(id) {
    const dir = await this.folder(id);
    const file = path.join(dir,'result.png');
    const info = await lstat(file).catch(e=>{if (!missing(e)) throw e;});
    if (info) {
      if (!info.isFile() || info.isSymbolicLink() || info.nlink!==1 || info.size>24*1024*1024) throw new Error('invalid-image');
      const bytes = await readFile(file), mime = mediaType(bytes);
      if (mime) return {status:'ready',photo:'data:'+mime+';base64,'+bytes.toString('base64')};
      // A format trailer may not be present until the writer finishes.
      if (Date.now()-info.mtimeMs>10000) throw new Error('invalid-image');
    }
    const failure = await lstat(path.join(dir,'error.txt')).catch(e=>{if (!missing(e)) throw e;});
    return failure?.isFile()?{status:'failed'}:{status:'waiting'};
  }

  async received(id) {
    await writeFile(path.join(await this.folder(id),'received'),'',{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  }
}
