import {loadBitmap,surface} from '../photo-cutout.js';
import {portraitFace} from './head-extraction.js';

// Supply the actual detail that otherwise occupies very few pixels in a full-length photo.
export async function portraitReference(src){
 const image=await loadBitmap(src),face=await portraitFace(image);
 if(!face)return null;
 const size=384,detail=surface(size,size),ctx=detail.getContext('2d');
 ctx.fillStyle='#ddd';ctx.fillRect(0,0,size,size);
 ctx.translate(size/2,size*.44);
 const scale=size/(face.span*3.1);
 ctx.scale(scale,scale);ctx.translate(-face.x,-face.y);
 ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0);
 const blob=await new Promise(resolve=>detail.toBlob(resolve,'image/png'));
 return {image,face,blob};
}

// Both eyes must already be in register. An uncertain detector landmark can otherwise
// put a second eyelid above the real one, especially with bangs or a face covering.
function eyesAligned(patch,target,size,span,cos,sin){
 const stats=[[],[]];
 const luma=(rgba,i)=>(rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114);
 for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
  const u=(x+.5-size/2)/span,v=(y+.5-size/2)/span;
  const across=u*cos+v*sin,down=v*cos-u*sin;
  if(Math.abs(Math.abs(across)-.5)>.31||Math.abs(down)>.115)continue;
  const i=(y*size+x)*4,step=size*4;
  if(patch[i+3]<240||target[i+3]<240)return false;
  // Compare the vertical contrast at the lid and lash line, independent of skin tone.
  stats[Number(across>0)].push([luma(patch,i+step)-luma(patch,i-step),luma(target,i+step)-luma(target,i-step)]);
 }
 return stats.every(pairs=>{
  let aa=0,bb=0,ab=0;
  for(const [a,b] of pairs){aa+=a*a;bb+=b*b;ab+=a*b;}
  return pairs.length>24&&aa>0&&bb>0&&ab/Math.sqrt(aa*bb)>.6;
 });
}

export async function restorePortraitEyes(canvas,source){
 if(!source||source.face.span<32)return false;
 const target=await portraitFace(canvas).catch(()=>null),from=source.face;
 if(!target||Math.abs(target.yaw-from.yaw)>.12||target.span/from.span>1.5)return false;
 const span=target.span,extent=Math.ceil(span),tile=surface(extent*2,extent*2);
 const g=tile.getContext('2d',{willReadFrequently:true});
 const left=Math.round(target.x)-extent,top=Math.round(target.y)-extent;
 g.translate(target.x-left,target.y-top);g.rotate(target.roll);g.scale(span/from.span,span/from.span);
 g.rotate(-from.roll);g.translate(-from.x,-from.y);g.imageSmoothingQuality='high';
 g.drawImage(source.image,0,0);
 const pixels=g.getImageData(0,0,tile.width,tile.height),cos=Math.cos(target.roll),sin=Math.sin(target.roll);
 const ctx=canvas.getContext('2d');
 if(!eyesAligned(pixels.data,ctx.getImageData(left,top,tile.width,tile.height).data,tile.width,span,cos,sin))return false;
 for(let y=0;y<tile.height;y++)for(let x=0;x<tile.width;x++){
  const u=(x+.5-extent)/span,v=(y+.5-extent)/span;
  const across=Math.abs(u*cos+v*sin)-.5,down=v*cos-u*sin;
  const radius=Math.hypot(across/.47,down/(down>0?.18:.29));
  const t=Math.max(0,Math.min(1,(1-radius)/.44));
  pixels.data[(y*tile.width+x)*4+3]*=t*t*(3-2*t);
 }
 g.putImageData(pixels,0,0);
 ctx.save();ctx.globalCompositeOperation='source-atop';
 ctx.drawImage(tile,left,top);ctx.restore();
 return true;
}
