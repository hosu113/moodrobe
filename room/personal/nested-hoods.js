import {hoodState} from '../garment.js';
import {cached,loadBitmap,surface} from '../photo-cutout.js';
import {neckBase} from './standing-neck.js';
import {hoodFold} from './hood-fold.js';

// Only layer two actual hoods. A high collar on its own is not a hood.
export function nestedHoods(items){
 if(!Array.isArray(items))return false;
 const jacket=items.find(i=>i.cat==='아우터'),shirt=items.find(i=>i.cat==='상의');
 return hoodState(jacket)===true&&hoodState(shirt)===true;
}
const materials=new Map();
const folds={side:[214,206,199,141],back:[169,204,225,161]};
async function material(angle){
 return cached(materials,angle,async()=>{
  const [shell,knit]=await Promise.all([loadBitmap('/room/personal/textures/ripstop-fold-'+angle+'.webp'),
   loadBitmap('/room/studio-fit/hood-g12-'+angle+'.webp')]);
  return {shell,lining:hoodFold({image:knit,box:folds[angle]},angle).image};
 });
}
function remove(ctx,path){
 ctx.save();ctx.clip(new Path2D(path));ctx.clearRect(-100,-60,200,120);ctx.restore();
}

// The cotton falls into a pocket in the shell. The top follows the nape
// loosely. The lower edge is occluded by the jacket, deeper at the centre
// than at the shoulders. Coordinates are hundredths of head height.
export function hoodPocket(u){
 const t=(u-1.5)/(u<1.5?42:39);
 const core=Math.max(0,1-t*t);
 const lip=Math.max(0,1-((Math.abs(u)-38)/19)**2);
 return 15*core*core-(u<0?4.6:5.4)*lip*lip;
}

const pockets=new WeakMap();
function pocketShell(shell){
 if(pockets.has(shell))return pockets.get(shell);
 // Displace only the upper lip of the actual shell. Leave the quilted
 // lower edge and the points where it meets the jacket in their old pose.
 const w=390,h=198,c=surface(w,h),g=c.getContext('2d');
 g.drawImage(shell,0,0,w,h);
 const frame=g.getImageData(0,0,w,h),d=frame.data,src=d.slice();
 for(let col=0;col<w;col++){
  const u=(col+.5)/3-65,drop=hoodPocket(u);
  if(!drop)continue;
  for(let row=0;row<h;row++){
   const v=(row+.5)/3;
   const from=v<drop+7?v-drop:7+(v-drop-7)*59/(59-drop);
   const k=4*(row*w+col),sy=Math.min(h-1,Math.max(0,from*3-.5));
   if(from<=0){d[k+3]=0;continue;}
   const a=4*(Math.floor(sy)*w+col),b=sy>=h-1?a:a+w*4;
   const f=sy-Math.floor(sy),wa=src[a+3]*(1-f),wb=src[b+3]*f;
   d[k+3]=wa+wb;
   if(wa+wb>0)for(let channel=0;channel<3;channel++){
    d[k+channel]=(wa*src[a+channel]+wb*src[b+channel])/(wa+wb);
   }
  }
 }
 g.putImageData(frame,0,0);pockets.set(shell,c);return c;
}

// Use the sweatshirt's own full centre panel, seam and diagonal folds.
// Never draw a continuous rim, piping or horizontal highlights on the neck.
const drapes=new WeakMap();
function tuckedCotton(lining){
 if(drapes.has(lining))return drapes.get(lining);
 const c=surface(336,174),g=c.getContext('2d');
 g.scale(3,3);g.translate(56,18);
 const silhouette=new Path2D('M-47 15 Q-45 2 -39 -2 C-35 -6 -32 -11 -24 -10 Q-13 -7 -5 -7 C7 -5 16 -11 23 -9 Q33 -8 38 -3 Q43 1 47 13 Q41 37 1 39 Q-34 38 -47 15 Z');
 g.clip(silhouette);
 // Keep the photographed folds at their original aspect near the
 // centre. At each side the loose cloth gathers up under the jacket.
 const shifts=new Int16Array(312),swatch=surface(312,156),tex=swatch.getContext('2d');
 tex.drawImage(lining,10,23,204,127,0,0,312,156);
 const pixels=tex.getImageData(0,0,312,156),d=pixels.data;
 for(let i=0;i<312;i++){
  const u=i/3-52;
  const gather=12*Math.min(1,((u+3)/37)**2);
  const depth=3*Math.exp(-(((u-2)/17)**2));
  const light=1.26-.26*Math.min(1,(u/45)**2);
  for(let j=0;j<156;j++){
   const k=(j*312+i)*4;
   for(let ch=0;ch<3;ch++)d[k+ch]*=light;
  }
  // Place one source column per device column on the supersampled patch.
  shifts[i]=Math.round(3*(depth-gather));
 }
 tex.putImageData(pixels,0,0);
 g.save();g.resetTransform();
 for(let i=0;i<312;i++)g.drawImage(swatch,i,0,1,156,i+12,14+shifts[i],1,156);
 g.restore();
 // Shadow falls across the cotton only near the inside of the shell.
 g.globalCompositeOperation='source-atop';
 // Tuck each shoulder behind the lip.
 for(let i=-51;i<51;i++){
  const edge=hoodPocket(i)+2+6*Math.max(0,1-Math.abs(i)/38);
  const grad=g.createLinearGradient(0,edge-8,0,edge+1);
  grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(1,'rgba(0,0,0,.52)');
  g.fillStyle=grad;g.fillRect(i,-13,1,54);
 }
 drapes.set(lining,c);return c;
}

// Offset from the photographed throat in hundredths of head height. The
// brushed cotton rests inside the U of the padded shell, never over its edge.
export function drawNestedHoods(ctx,angle,{shell,lining},anchor){
 const {x,y,unit,right}=anchor;
 ctx.save();ctx.translate(x,y);ctx.scale(right?-unit:unit,unit);
 if(angle==='back'){
  for(const sign of [-1,1]){
   ctx.save();ctx.scale(sign,1);
   remove(ctx,'M31 -29 H74 V16 Q60 16 54 10 Q43 1 26 -2 L27 -14 Z');ctx.restore();
  }
  ctx.drawImage(tuckedCotton(lining),-56,-18,112,58);
  ctx.drawImage(pocketShell(shell),-65,-2,130,66);
 }else if(angle==='side'){
  // A rising inner fold crosses the full throat and turns down behind
  // the nape. Remove only the old hood peak outside the new curved crest.
  remove(ctx,'M32 -7 C43 -14 57 -12 65 -4 Q67 -7 67 -14 L65 -33 H37 Z');
  const rim='M-19 18 C-12 9 -9 4 0 0 C14 -6 25 -8 36 -13 C45 -17 53 -19 60 -14 Q69 -9 74 6 L62 20 C37 10 10 17 -16 24 Q-20 23 -19 18 Z';
  ctx.save();ctx.clip(new Path2D(rim));
  ctx.drawImage(lining,57,22,105,40,-23,-19,103,47);
  const shadow=ctx.createLinearGradient(0,-12,5,18);
  shadow.addColorStop(0,'rgba(255,255,255,.045)');shadow.addColorStop(.57,'rgba(0,0,0,.04)');shadow.addColorStop(1,'rgba(0,0,0,.4)');
  ctx.fillStyle=shadow;ctx.fillRect(-24,-20,110,55);
  ctx.restore();
  ctx.drawImage(shell,-38,-8,129,66);
 }else{
  // Place the photographed cotton opening in front of the throat, but
  // behind the padded lapels. The original chest pixels continue below it.
  ctx.save();
  ctx.globalCompositeOperation='destination-over';
  ctx.drawImage(shell,-74,-18,148,81);
  ctx.restore();
  ctx.save();
  const opening='M-51 -22 H51 C47 -9 38 8 30 17 Q21 27 11 34 Q0 40 -11 34 Q-21 27 -30 17 C-38 8 -47 -9 -51 -22 Z';
  ctx.clip(new Path2D(opening));
  ctx.drawImage(lining,-54,-13,108,58);
  ctx.restore();
  ctx.save();
  ctx.clip(new Path2D('M-90 -25 H-46 Q-49 2 -66 24 H-90 Z M90 -25 H46 Q49 2 66 24 H90 Z'));
  ctx.drawImage(shell,-74,-18,148,81);ctx.restore();
 }
 ctx.restore();
}
// Use the light ripstop texture unchanged for the matching jacket. For
// other colourways preserve its seams but take the dye from the garment.
function dye(image,base,color){
 if(!/^#[0-9a-f]{6}$/i.test(color))return image;
 const rgb=color.slice(1).match(/../g).map(s=>parseInt(s,16));
 const c=surface(image.width,image.height),ctx=c.getContext('2d');
 ctx.drawImage(image,0,0);
 const frame=ctx.getImageData(0,0,c.width,c.height),d=frame.data;
 for(let i=0;i<d.length;i+=4){
  if(!d[i+3])continue;
  const light=(d[i]*.3+d[i+1]*.59+d[i+2]*.11)/base;
  for(let k=0;k<3;k++)d[i+k]=rgb[k]*Math.pow(light,.78);
 }
 ctx.putImageData(frame,0,0);return c;
}
// Lightweight shells share the rim geometry, not the puffer quilting.
// Preserve the silhouette while shading it with the soft cloth folds.
function softShell(shell,lining,angle){
 const w=shell.width,h=shell.height,c=surface(w,h),ctx=c.getContext('2d');
 ctx.drawImage(shell,0,0);
 ctx.globalCompositeOperation='source-in';
 ctx.fillStyle='#252525';ctx.fillRect(0,0,w,h);
 ctx.globalCompositeOperation='source-atop';
 const [x,y,width,height]=angle==='back'?[.14,.17,.72,.7]:angle==='side'?[.06,.14,.9,.76]:[0,0,1,1];
 ctx.drawImage(lining,x*lining.width,y*lining.height,width*lining.width,height*lining.height,0,0,w,h);
 const shade=ctx.createLinearGradient(0,0,0,h);
 shade.addColorStop(0,'rgba(255,255,255,.045)');shade.addColorStop(.55,'transparent');shade.addColorStop(1,'rgba(0,0,0,.35)');
 ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
 return c;
}
// The closet swatch is a search label. Sample the jacket in this exposure,
// below the hood, so the back and profile use the same fabric as the shoulders.
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
export function jacketTone(frame,angle,{x,y,unit,right},fallback){
 const {width:w,height:h,data}=frame,channels=[[],[],[]];
 const areas=angle==='side'?[[0,46,66,99]]:[[-66,-19,62,91],[19,66,62,91]];
 for(const [left,end,top,bottom] of areas){
  for(let v=top;v<bottom;v+=2)for(let u=left;u<end;u+=2){
   const col=Math.round(x+(right?-u:u)*unit),row=Math.round(y+v*unit);
   if(col<0||col>=w||row<0||row>=h)continue;
   const k=(row*w+col)*4;
   if(data[k+3]<238)continue;
   for(let c=0;c<3;c++)channels[c].push(data[k+c]);
  }
 }
 if(channels[0].length<48)return fallback;
 return '#'+channels.map(a=>median(a).toString(16).padStart(2,'0')).join('');
}

// Retain the grain, seams and light of the jacket where its real fold is
// visible. Only use the template to bridge missing fabric or a wrong hue.
function followFabric(ctx,anchor,angle,cloth){
 const w=cloth.width,h=cloth.height,layer=surface(w,h),g=layer.getContext('2d');
 g.drawImage(cloth,0,0);
 const frame=g.getImageData(0,0,w,h),d=frame.data;
 const {x,y,unit,right}=anchor;
 const [l,t,dx,dy]=angle==='side'?[-38,-8,129,66]:[-65,-2,130,66];
 const sample=surface(w,h).getContext('2d');
 if(right){sample.translate(w,0);sample.scale(-1,1);}
 sample.drawImage(ctx.canvas,x+(right?-l-dx:l)*unit,y+t*unit,dx*unit,dy*unit,0,0,w,h);
 const src=sample.getImageData(0,0,w,h).data;
 for(let i=0;i<d.length;i+=4){
  if(!d[i+3]||src[i+3]<225)continue;
  const light=(src[i]+2*src[i+1]+src[i+2])/4,target=(d[i]+2*d[i+1]+d[i+2])/4;
  const diff=Math.max(...[0,1,2].map(k=>Math.abs((src[i+k]-light)-(d[i+k]-target))));
  const confidence=Math.max(0,1-diff/28)*Math.max(0,1-Math.abs(light-target)/(25+target*.7));
  const blend=.80*confidence;
  for(let k=0;k<3;k++)d[i+k]+=blend*(src[i+k]-d[i+k]);
 }
 g.putImageData(frame,0,0);return layer;
}

// Reconstruct the small patch of throat between the photographed jaw and
// the fold. Work in the registered pose, not the midpoint of the AI panel.
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Only borrow pixels from a registered mask when its position and tone
// agree with this saved view. A matching image size alone is insufficient.
function matchingMask(frame,pose,anchor,x0,y0,dx,dy){
 const {unit,right}=anchor;
 let count=0,hits=0;
 for(let v=-21;v<=-12;v++)for(let u=-33;u<=-12;u++){
  const x=Math.round(anchor.x+(right?-u:u)*unit),y=Math.round(anchor.y+v*unit);
  const i=4*((y-y0)*frame.width+x-x0),k=4*((y-dy)*pose.w+x-dx);
  const a=pose.raw,b=frame.data;
  if(a[k+3]<225||a[k]>90)continue;
  count++;
  if(b[i+3]>210&&Math.abs(a[k]-b[i])+Math.abs(a[k+1]-b[i+1])+Math.abs(a[k+2]-b[i+2])<48)hits++;
 }
 return count>=24&&hits>count*.72;
}
function restoreThroat(ctx,person,pose,map,angle,anchor){
 const neck=neckBase(person,pose,angle);
 if(!neck)return;
 const {dx,dy,scale}=map,{unit,right}=anchor;
 const x0=Math.floor(anchor.x-42*unit),y0=Math.floor(anchor.y-23*unit);
 const w=Math.ceil(84*unit),h=Math.ceil(56*unit);
 const src=surface(w,h).getContext('2d');
 src.drawImage(neck.canvas,dx+neck.x*scale-x0,dy+neck.y*scale-y0,neck.canvas.width*scale,neck.canvas.height*scale);
 const original=src.getImageData(0,0,w,h).data,frame=ctx.getImageData(x0,y0,w,h),d=frame.data;
 const jaw=neck.photoJaw&&angle==='side'&&scale===1&&Number.isInteger(dx)&&Number.isInteger(dy)&&
  matchingMask(frame,pose,anchor,x0,y0,dx,dy);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=(x+x0+.5-anchor.x)/unit*(right?-1:1),v=(y+y0+.5-anchor.y)/unit;
  const i=(y*w+x)*4;
  // A saved garment can have overwritten the original chin after the
  // photographed head was placed. Restore its actual alpha, including
  // the background under the tip. Never extend this into the collar.
  if(jaw&&v>=-11&&v<=6&&u< -6){
   const j=neck.photoJaw,px=x+x0-dx,py=y+y0-dy;
   if(px>=j.x&&px<j.x+j.width&&py>=j.y&&py<j.y+j.height){
    const k=4*(py*pose.w+px);
    const mix=smooth((v+11)/4)*smooth((6-v)/4)*smooth((-6-u)/5);
    const a=mix*pose.raw[k+3],b=(1-mix)*d[i+3];
    for(let c=0;c<3;c++)d[i+c]=a+b?(a*pose.raw[k+c]+b*d[i+c])/(a+b):0;
    d[i+3]=a+b;
    continue;
   }
  }
  // The neck layer may also include the chin, mask and hair.
  if(original[i+3]<80||original[i]<original[i+1]+5||original[i]<original[i+2]+10)continue;
  const side=angle==='side';
  const top=side?Math.max(-11,-3-u*.36):-11;
  const lower=side?17-.53*u:angle==='front'?29-.37*Math.abs(u):6;
  const width=side?smooth((u+8)/7)*smooth((37-u)/8):smooth((31-Math.abs(u))/7);
  const chin=angle==='front'&&v<3&&d[i+3]>110&&d[i]<112&&Math.abs(u)<21;
  if(chin)continue;
  const weight=width*smooth((v-top)/7)*smooth((lower-v)/4)*smooth((original[i+3]-80)/150);
  if(!weight)continue;
  for(let k=0;k<3;k++)d[i+k]+=weight*(original[i+k]-d[i+k]);
  d[i+3]=Math.max(d[i+3],255*weight);
 }
 ctx.putImageData(frame,x0,y0);
}

// Do not paint over a printed chest, zipper or cords. Only neutralise the
// warm knit visible through a missing charcoal hood, inside the placket.
function matchInnerFabric(ctx,anchor){
 const {x,y,unit}=anchor;
 const left=Math.floor(x-34*unit),top=Math.floor(y+18*unit);
 const frame=ctx.getImageData(left,top,Math.ceil(68*unit),Math.ceil(138*unit)),d=frame.data;
 // A small brown graphic on a correct hoodie is not a knit neckline.
 let warm=0,total=0;
 for(let v=33;v<56;v++)for(let u=-9;u<=9;u++){
  const i=4*(Math.round((v-18)*unit)*frame.width+Math.round(x-left+u*unit));
  if(d[i+3]<180)continue;
  total++;
  if(d[i]<105&&d[i]>=d[i+1]+6&&d[i+1]>=d[i+2])warm++;
 }
 if(total<80||warm<total*.55)return;
 for(let row=0;row<frame.height;row++)for(let col=0;col<frame.width;col++){
  const i=4*(row*frame.width+col),v=18+row/unit,u=Math.abs((left+col+.5-x)/unit);
  const r=d[i],g=d[i+1],b=d[i+2];
  if(d[i+3]<180||r<g+6||g<b||r>104||u>32)continue;
  const t=smooth((r-b-7)/13)*smooth((104-r)/23)*smooth((Math.max(13,34-.28*v)-u)/4)*smooth((156-v)/25);
  const grey=(r+g*2+b)*.25;
  for(let k=0;k<3;k++)d[i+k]+=(grey*.93+k*1.35-d[i+k])*t;
 }
 ctx.putImageData(frame,left,top);
}
// Registered edits can also be archived in a centred 512 x 1024 panel.
// Align the two alpha silhouettes on the crown and temple rows. Never fit a
// hood to a background rectangle or an uncertain/differently posed head.
export function panelMap(source,pose){
 const {width,height,data}=source,{w,h,face,raw}=pose;
 if(width!==512||height!==1024)return null;
 function crown(d,stride,depth){
  for(let y=0;y<depth*.11;y++){
   let count=0;
   for(let x=0;x<stride;x++)if(d[(y*stride+x)*4+3]>175&&++count>=4)return y;
  }
  return -1;
 }
 const y0=crown(raw,w,h),y1=crown(data,width,height);
 if(y0<0||y1<0)return null;
 let foot=h-1;
 while(foot>y0&&!raw.subarray(foot*w*4,(foot+1)*w*4).some((v,i)=>i%4===3&&v>128))foot--;
 if(foot-y0<h*.75)return null;
 const scale=(height*.95)/(foot-y0+1);
 const shifts=[];
 function span(d,stride,y){
  const a=(Math.round(y)*stride)*4;
  let lo=0,hi=stride-1;
  while(lo<hi&&d[a+lo*4+3]<160)lo++;
  while(hi>lo&&d[a+hi*4+3]<160)hi--;
  return [lo,hi];
 }
 for(let j=25;j<=60;j+=5){
  const [a,b]=span(raw,w,y0+face.h*j/100),[l,r]=span(data,width,y1+face.h*scale*j/100);
  if(b-a>face.w*.42&&Math.abs((b-a)*scale-(r-l))<face.w*.14*scale)
   shifts.push((l+r-(a+b)*scale)/2);
 }
 if(shifts.length<5)return null;
 const dx=median(shifts);
 if(shifts.filter(x=>Math.abs(x-dx)<face.h*scale*.035).length<5)return null;
 return {dx,dy:y1-scale*y0,scale};
}
// Reconcile the photographed neck with the fabric *after* restoring the
// head. A rectangular restore can leave a dark notch on each side at y=0.
// Measure each side independently, avoiding that row and the jaw itself.
export function finishThroat(ctx,{x,y,unit}){
 const left=Math.floor(x-34*unit),top=Math.floor(y-11*unit);
 const w=Math.ceil(68*unit)+2,h=Math.ceil(31*unit)+2;
 const frame=ctx.getImageData(left,top,w,h),d=frame.data,src=d.slice();
 const skin=k=>src[k+3]>195&&src[k]>60&&src[k]>src[k+1]+6&&src[k]>src[k+2]+12&&src[k+1]>=src[k+2]*.88;
 for(const sign of [-1,1]){
  const at=(row,u)=>4*(row*w+Math.floor(x-left+sign*u*unit));
  const spans=[];
  for(let row=0;row<h;row++){
   const v=(top+row+.5-y)/unit;
   if(v< -7||v>6||Math.abs(v)<2.3)continue;
   let u=13;
   if(!skin(at(row,u)))continue;
   while(u<30&&skin(at(row,u)))u+=.5;
   if(u>=16&&u<29)spans.push(u);
  }
  if(spans.length<3)continue;
  const width=median(spans);
  for(let row=0;row<h;row++){
   const v=(top+row+.5-y)/unit;
   const fade=smooth((v+5)/3)*smooth((16-v)/6);
   if(fade<=0)continue;
   // The contour widens slowly at the base of the neck, then bends
   // inward to meet the existing V without a square corner or hard join.
   const edge=width+.85*smooth((v+3)/8)-.054*Math.max(0,v-5)**2;
   const outer=at(row,edge+5.5);
   if(skin(outer)||src[outer+3]<150)continue;
   // A single sample may itself fall on the dark old collar. Take the
   // median of the continuous skin farther inside, away from that seam.
   const candidates=[];
   for(let depth=7;depth<=13;depth++){
    const k=at(row,edge-depth);
    if(skin(k))candidates.push(k);
   }
   if(candidates.length<4)continue;
   candidates.sort((a,b)=>src[a]-src[b]);
   const inner=candidates[Math.floor(candidates.length/2)];
   for(let col=0;col<w;col++){
    const u=sign*(left+col+.5-x)/unit,k=4*(row*w+col);
    const distance=edge-u;
    if(distance< -5.5||distance>10)continue;
    const weight=fade*smooth((distance+5.5)/3)*smooth((10-distance)/3.5);
    const coverage=smooth(.5+distance/Math.max(1.6,1.55/unit));
    const shadow=1-.09*smooth((4.5-distance)/4.5);
    const retain=skin(k)&&src[k]>=src[inner]*.88?smooth((distance-1.5)/3.5):0;
    for(let c=0;c<3;c++){
     const target=src[outer+c]*(1-coverage)+(src[inner+c]*(1-retain)+src[k+c]*retain)*shadow*coverage;
     d[k+c]+=weight*(target-src[k+c]);
    }
    d[k+3]+=weight*(255-src[k+3]);
   }
  }
 }
 ctx.putImageData(frame,left,top);
}

// Trim the old outer hood and the new shell together. The tangent starts
// on the cotton crown and ends on the descending padded edge.
export function settleSide(ctx,anchor){
 ctx.save();ctx.translate(anchor.x,anchor.y);ctx.scale(anchor.right?-anchor.unit:anchor.unit,anchor.unit);
 remove(ctx,'M51 -18 C60 -17 63 -12 68 -6 C75 3 82 10 86 25 H99 V-30 H51 Z');
 ctx.restore();
}
const displayed=new WeakMap();
export function nestedPhoto(src,angle,person,pose,items){
 if(!nestedHoods(items))return Promise.resolve(src);
 const jacket=items.find(i=>i.cat==='아우터'),shirt=items.find(i=>i.cat==='상의');
 const padded=/패딩|다운|푸퍼|puff|\bdown\b/i.test([jacket.name,jacket.kind].join(' '));
 const shellColor=padded&&/시어\s*립스탑/i.test(jacket.name)?null:jacket.swatch||'#52545a';
 const charcoal=/차콜|블랙|black|charcoal/i.test(shirt.name||'')||/^#(?:[0-2][a-f0-9]){3}$/i.test(shirt.swatch||'');
 const liningColor=charcoal?null:shirt.swatch;
 if(!displayed.has(person))displayed.set(person,new Map());
 return cached(displayed.get(person),JSON.stringify([src,angle,padded,shellColor,liningColor,charcoal]),async()=>{
  const img=await loadBitmap(src);
  const {w,h,face}=pose,pad=(img.width-w)/2;
  const native=img.height===h&&pad>=0&&Number.isInteger(pad);
  const c=surface(img.width,img.height),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  const frame=ctx.getImageData(0,0,c.width,c.height);
  const map=native?{dx:pad,dy:0,scale:1}:panelMap(frame,pose);
  if(!map)return src;
  const {dx,dy,scale}=map;
  const {shell,lining}=await material(angle);
  const anchor={x:dx+(face.x+face.w/2)*scale,y:dy+(face.y+face.h-1)*scale,unit:face.h*scale/100,right:angle==='side'&&person.facing==='right'};
  const tone=shellColor&&jacketTone(frame,angle,anchor,shellColor);
  let cloth=padded?dye(shell,144,tone):dye(softShell(shell,lining,angle),37,tone);
  if(angle!=='front'&&tone)cloth=followFabric(ctx,anchor,angle,cloth);
  restoreThroat(ctx,person,pose,map,angle,anchor);
  if(angle==='front'&&charcoal)matchInnerFabric(ctx,anchor);
  const base=ctx.getImageData(0,0,c.width,Math.ceil(anchor.y+anchor.unit*5));
  drawNestedHoods(ctx,angle,{shell:cloth,lining:dye(lining,37,liningColor)},anchor);
  // Preserve photographed eye, hair, mask and jaw pixels in both coordinate systems.
  const mask=person.head.getContext('2d').getImageData(0,0,w,h).data;
  const top=Math.max(0,Math.floor(anchor.y-36*anchor.unit)),bottom=Math.floor(dy+(face.y+face.h*(angle==='back'?.89:1))*scale);
  const after=ctx.getImageData(0,top,c.width,bottom-top);
  for(let row=top;row<bottom;row++)for(let col=0;col<c.width;col++){
   const x=(col-anchor.x)/anchor.unit*(anchor.right?-1:1),y=(row-anchor.y)/anchor.unit;
   const px=Math.floor((col-dx)/scale),py=Math.floor((row-dy)/scale);
   const head=px>=0&&px<w&&py>=0&&py<h&&mask[4*(py*w+px)+3]>0;
   // The old vertical half-plane cut through the throat and left a
   // rectangular tongue of skin on top of the inner hood.
   const protectedHead=angle==='side'?(x<=-17||y<Math.max(-15,-5-.50*x)):
    angle==='front'?(Math.abs(x)<20||y<-15):true;
   if(protectedHead&&(head||angle==='front'&&Math.abs(x)<24||angle==='side'&&x<=-17)){
    const k=4*(row*c.width+col);
    after.data.set(base.data.subarray(k,k+4),k-top*c.width*4);
   }
  }
  ctx.putImageData(after,0,top);
  if(angle==='front')finishThroat(ctx,anchor);
  if(angle==='side')settleSide(ctx,anchor);
  return c.toDataURL('image/png');
 },6).catch(()=>src);
}
