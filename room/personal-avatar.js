import {cached,loadBitmap,surface} from './photo-cutout.js';

const folder='/room/personal/',jobs=new Map(),placed=new WeakMap();
let templates;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const wardrobe=()=>templates??=fetch(folder+'neutral.json').then(r=>{
 if(!r.ok)throw Error('기본 착장 사진을 열 수 없어요.');
 return r.json();
}).catch(e=>{templates=null;throw e});

export async function cutPersonalHead(src,angle='front',headBox){
 const image=await loadBitmap(src);
 const {extractHead}=await import('./personal/head-extraction.js');
 const {canvas,crop,jaw,crown,skin,facing}=await extractHead(image,{angle,headBox});
 const cut=surface(canvas.width,canvas.height),ctx=cut.getContext('2d');
 const mirror=angle==='side'&&facing==='right';
 if(mirror){ctx.translate(cut.width,0);ctx.scale(-1,1);}
 ctx.drawImage(canvas,0,0);ctx.resetTransform();
 const sx=cut.width/crop.width,sy=cut.height/crop.height;
 const jawX=(jaw[0]-crop.x)*sx,jawY=(jaw[1]-crop.y)*sy,top=(crown-crop.y)*sy;
 // Blend only the neck below the chin. A photographed V-neck must not
 // impose its outline on the crewneck, hoodie or open jacket underneath.
 const depth=Math.max(1,jawY-top);
 const fade=ctx.createLinearGradient(0,jawY+.025*depth,0,jawY+.17*depth);
 fade.addColorStop(0,'#000');fade.addColorStop(1,'transparent');
 ctx.globalCompositeOperation='destination-in';ctx.fillStyle=fade;ctx.fillRect(0,0,cut.width,cut.height);
 return {src:cut.toDataURL('image/png'),jaw:[mirror?cut.width-jawX:jawX,jawY],crown:top,skin};
}

export function storedHead(model,angle,src,boxForArchivedView){
 if(!src||!model)throw Error('나에서 이 방향의 모델 사진을 추가해 주세요.');
 if(model.heads?.[angle])return Promise.resolve(model.heads[angle]);
 // Existing registrations retain their original photo. Migrate it with the
 // same extraction path as a new upload, once per direction.
 return cached(jobs,model.id+'|'+angle+'|'+src,async()=>{
  const head=await cutPersonalHead(src,angle,boxForArchivedView&&await boxForArchivedView());
  model.heads??={};model.heads[angle]=head;return head;
 },6);
}
function tone(image,from,to,neutral=false){
 if(!Array.isArray(to)||to.length!==3)return image;
 const c=surface(image.width,image.height),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,0,0);
 const pixels=ctx.getImageData(0,0,c.width,c.height),p=pixels.data;
 const gains=from.map((v,i)=>clamp(to[i]/Math.max(v,1),.46,1.5));
 for(let i=0;i<p.length;i+=4){
  if(!p[i+3]||neutral&&(p[i]-p[i+1]<6||p[i]-p[i+2]<12))continue;
  for(let k=0;k<3;k++)p[i+k]*=gains[k];
 }
 ctx.putImageData(pixels,0,0);return c;
}
export async function fittedPersonalHead(head,canonical,gender,angle){
 let views=placed.get(head);if(!views){views=new Map();placed.set(head,views);}
 return cached(views,gender+'|'+angle,async()=>{
  const data=await wardrobe(),entry=data[gender==='여성'?'female':'male'][angle];
  const [photo,neck]=await Promise.all([loadBitmap(head.src),loadBitmap(folder+entry.neck)]);
  const [cx,cy]=entry.chin,[jx,jy]=head.jaw;
  const depth=cy-canonical.box[1],scale=depth/Math.max(1,jy-head.crown);
  const box=[cx-jx*scale,cy-jy*scale,photo.width*scale,photo.height*scale];
  const headWidth=clamp(photo.width*scale,canonical.hatMount[2]*.85,canonical.hatMount[2]*1.12);
  return {image:photo,box,anchor:canonical.anchor,top:canonical.box[1],
   hatMount:[canonical.hatMount[0],canonical.hatMount[1],headWidth,canonical.hatMount[3]],
   neck:tone(neck,entry.skin,head.skin),neckBox:entry.box,entry,skin:head.skin};
 },6);
}
export async function neutralBody(head){
 const img=await loadBitmap(folder+head.entry.body);
 return tone(img,head.entry.skin,head.skin,true);
}
