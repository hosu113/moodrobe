import {cached,loadBitmap,surface} from '../photo-cutout.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,u)=>a+(b-a)*u;
const smooth=u=>{u=clamp(u,0,1);return u*u*(3-2*u)};
const sheets=new Map(),views=new Map(),profiles=new WeakMap();
let layout;
export async function trouserFabric(item,cloth,angle){
 if(!cloth)return null;
 const id=item.id,kind=item.kind;
 const basic={...cloth,trouser:id,kind};
 if(!['g15','g16','g17','g20','f07','f09'].includes(id))return basic;
 return cached(views,id+'/'+angle,async()=>{
  const [index,image]=await Promise.all([
   layout??=fetch('/room/personal/trousers/index.json').then(r=>r.json()).catch(e=>{layout=null;throw e}),
   cached(sheets,id,()=>loadBitmap('/room/personal/trousers/'+id+'.webp'),6)
  ]);
  const box=index[id][angle],cut=surface(box[2],box[3]);
  cut.getContext('2d').drawImage(image,...box,0,0,cut.width,cut.height);
  return {...basic,image:cut};
 },18);
}

function contours(m){
 if(profiles.has(m.image))return profiles.get(m.image);
 const image=m.image,w=image.width,h=image.height,rgba=image.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const [left,top,width,height]=m.box,rows=[],lastY=new Int32Array(w);
 let crotch=-1,split=0;
 for(let y=0;y<h;y++){
  const runs=[];let x=0;
  while(x<w){
   while(x<w&&rgba[(y*w+x)*4+3]<112)x++;
   const start=x;while(x<w&&rgba[(y*w+x)*4+3]>=112)x++;
   if(x-start>Math.max(2,w*.022)){
    runs.push([left+start/w*width,left+(x-1)/w*width]);
    lastY.fill(y,start,x);
   }
  }
  const pair=runs.length>1?[runs[0],runs[runs.length-1]]:null;
  const separate=pair&&pair[1][0]-pair[0][1]>width*.006&&pair[0][1]-pair[0][0]>width*.11&&pair[1][1]-pair[1][0]>width*.11;
  split=separate?split+1:0;
  if(crotch<0&&split>=4&&y>h*.12)crotch=top+(y-3)/h*height;
  rows.push(runs.length?{lo:runs[0][0],hi:runs[runs.length-1][1],pair:separate?pair:null}:null);
 }
 // Fill only the tiny empty edge rows outside the woven silhouette.
 let next=null;for(let i=h-1;i>=0;i--){if(rows[i])next=rows[i];else if(next)rows[i]=next;}
 let prev=null;for(let i=0;i<h;i++){if(rows[i])prev=rows[i];else if(prev)rows[i]=prev;}
 function hem(lo,hi){
  const from=clamp(Math.floor((lo-left)/width*w),0,w-1),to=clamp(Math.ceil((hi-left)/width*w),from+1,w);
  const band=Array.from(lastY.slice(from,to)).filter(y=>y>h*.82).sort((a,b)=>a-b);
  return top+(band.length?band[Math.floor(band.length*.54)]/h:.99)*height;
 }
 const data={at:y=>rows[clamp(Math.round((y-top)/height*(h-1)),0,h-1)],crotch,hem};
 profiles.set(m.image,data);return data;
}
function between(a,b,y){return mix(a.x,b.x,clamp((y-a.y)/(b.y-a.y||1),-.20,1.16));}
function through(x,at,values){
 let i=0;while(i<at.length-2&&x>at[i+1])i++;
 return mix(values[i],values[i+1],(x-at[i])/(at[i+1]-at[i]||1));
}
function silhouette(t,y){
 const runs=[];let left=-1;
 const row=clamp(Math.round(y),0,t.h-1);
 for(let x=0;x<=t.w;x++){
  const sx=t.flip?t.w-1-x:x;
  if(x<t.w&&t.photo[(row*t.w+sx)*4+3]>128){if(left<0)left=x;}
  else if(left>=0){if(x-left>=2)runs.push([left,x-1]);left=-1;}
 }
 return runs;
}
function innerSeam(t){
 const thigh=t.knee.y-t.hip.y;
 if(t.angle!=='side'){
  for(let y=Math.round(t.hip.y+thigh*.26);y<t.hip.y+thigh*.65;y+=2){
   const x=between(t.hip,t.knee,y),runs=silhouette(t,y);
   const a=runs.findLast(r=>r[1]<=x+t.length*.045&&r[1]>x-t.length*.14);
   const b=runs.find(r=>r[0]>=x-t.length*.045&&r[0]<x+t.length*.14);
   if(a&&b&&b[0]>a[1]+1&&a[1]-a[0]>t.length*.15&&b[1]-b[0]>t.length*.15)
    return y;
  }
 }
 return t.hip.y+thigh*.40;
}
function hemAt(t,i,style){
 const side=t.sides[i],ankle=side.ankle,leg=ankle.y-side.knee.y;
 if(style==='shorts')return side.hip.y+(side.knee.y-side.hip.y)*.71;
 if(style==='skirt')return ankle.y-leg*.20;
 let sole=ankle.y+leg*.38,footHeight=leg*.48;
 if(t.feet?.length){
  const original=t.flip?t.w-ankle.x:ankle.x;
  const foot=t.feet.reduce((a,b)=>Math.abs((a.x+a.width*.5)*t.w-original)<Math.abs((b.x+b.width*.5)*t.w-original)?a:b);
  footHeight=foot.height*t.h;sole=(foot.y+foot.height)*t.h;
 }
 const breakAt=style==='cargo'?.60:style==='wide'?.40:.46;
 return clamp(sole-footHeight*breakAt,ankle.y+leg*.035,ankle.y+leg*.225);
}
function legSection(t,side,y,base,style){
 const center=y<side.knee.y?between(side.hip,side.knee,y):between(side.knee,side.ankle,y);
 const length=t.length;
 if(y<side.hip.y+length*.22||y>side.ankle.y+length*.02)return {center,width:base};
 const runs=silhouette(t,y);
 const near=runs.reduce((best,r)=>{
  const distance=x=>Math.max(x[0]-center,center-x[1],0);
  return !best||distance(r)<distance(best)?r:best;
 },null);
 if(!near||near[0]>center+length*.09||near[1]<center-length*.09)return {center,width:base};
 const measured=near[1]-near[0]+1;
 if(measured>length*(t.angle==='side'?.77:.53)||measured<length*.095)return {center,width:base};
 const sx=t.flip?t.w-1-Math.round(center):Math.round(center),yy=clamp(Math.round(y),0,t.h-1);
 const bare=t.skin[(yy*t.w+clamp(sx,0,t.w-1))*4+3]>158;
 const ease=style==='wide'?1.16:style==='cargo'?1.11:1.035;
 const weight=smooth((y-side.hip.y-length*.22)/(length*.17))*smooth((side.ankle.y+length*.015-y)/(length*.12));
 const realCenter=(near[0]+near[1])*.5, width=bare?Math.max(base,measured*ease+length*.015):mix(base,clamp(measured*ease,base*.80,base*1.19),.32);
 return {center:mix(center,clamp(realCenter,center-length*.095,center+length*.095),weight*(bare?.92:.46)),width:mix(base,width,weight)};
}
function legShape(t,side,y,base,style){
 // A trouser falls past the edge of the photographed shorts underneath
 // it. Fit the surrounding length of thigh rather than printing the
 // abrupt shorts-to-bare-skin width transition into the new side seam.
 const range=t.length*.12,center=y<side.knee.y?between(side.hip,side.knee,y):between(side.knee,side.ankle,y);
 let cx=0,width=0,weights=0;
 for(let i=-3;i<=3;i++){
  const sampleY=y+range*i/3,weight=4-Math.abs(i),section=legSection(t,side,sampleY,base,style);
  const axis=sampleY<side.knee.y?between(side.hip,side.knee,sampleY):between(side.knee,side.ankle,sampleY);
  cx+=(section.center-axis)*weight;width+=section.width*weight;weights+=weight;
 }
 return {center:center+cx/weights,width:width/weights};
}
export function mapTrousers(m,t,s){
 const shape=contours(m),[x0,y0,gw,gh]=m.box;
 const style=m.kind==='shorts'?'shorts':m.kind==='skirt'?'skirt':m.kind==='cargo'?'cargo':['g20','f07','f09'].includes(m.trouser)?'wide':'straight';
 const profile=t.angle==='side',short=style==='shorts',skirt=style==='skirt';
 const sourceSpan=profile?gw:Math.abs(s.sides[1].hip.x-s.sides[0].hip.x);
 const targetSpan=profile?Math.max(t.thickness*.79,t.length*.30):Math.abs(t.sides[1].hip.x-t.sides[0].hip.x);
 const factor=profile?clamp(targetSpan/sourceSpan,t.length/s.length*.62,t.length/s.length*1.25):targetSpan/Math.max(1,sourceSpan);
 const targetCrotch=innerSeam(t),sourceCrotch=!profile&&!skirt&&shape.crotch>y0+gh*.14?shape.crotch:y0+gh*(short?.57:.275);
 const waist=t.hip.y-(t.knee.y-t.hip.y)*(m.trouser[0]==='f'?.26:.205);
 const sourceKnee=clamp((s.sides[0].knee.y+s.sides[1].knee.y)*.5,sourceCrotch+gh*.12,y0+gh*.76);
 const hem=y0+gh-1,sideRows=new Map(),whole=shape.at(y0+gh*.16);
 const middle=whole?(whole.lo+whole.hi)/2:x0+gw/2;
 const ends=[hemAt(t,0,style),hemAt(t,1,style)];
 const ankleRow=shape.at(hem-gh*.09);
 const cuffs=[0,1].map(i=>{
  const bounds=profile?[ankleRow.lo,ankleRow.hi]:(ankleRow.pair?.[i]||(i?[middle,ankleRow.hi]:[ankleRow.lo,middle]));
  return shape.hem(mix(...bounds,.30),mix(...bounds,.70));
 });
 const project=(q,area)=>{
  // The final hem row may have just one pleat tip. Use the body of the
  // leg above it as the axis and project the real angled fabric edge past it.
  const row=shape.at(clamp(q.y,y0+gh*.035,hem-gh*.090)),bodyWidth=Math.max(1,whole.hi-whole.lo);
  const part=area??(profile||q.x<middle?0:1),side=t.sides[part];
  const rel=clamp((q.y-y0)/gh,0,1);
  const angleTilt=(t.sides[1].hip.y-t.sides[0].hip.y)*clamp((q.x-middle)/bodyWidth,-.60,.60);
  const top=waist+(profile?0:angleTilt);
  const sourceKnots=short?[y0,sourceCrotch,cuffs[part]]:[y0,sourceCrotch,sourceKnee,cuffs[part]];
  const targetKnots=short?[top,targetCrotch,ends[part]]:[top,targetCrotch,side.knee.y,ends[part]];
  const yy=through(q.y,sourceKnots,targetKnots);
  const pelvicCenter=mix(t.hip.x,t.knee.x,clamp((yy-waist)/(t.knee.y-waist),0,1)*.45);
  const hipX=pelvicCenter+(q.x-middle)*factor;
  if(skirt)return {x:hipX,y:yy};
  const mixLeg=profile?smooth((rel-.10)/.30):smooth((q.y-sourceCrotch)/(gh*.14));
  if(!mixLeg)return {x:hipX,y:yy};
  const region=profile?[row.lo,row.hi]:(row.pair?.[part]||(part?[middle,row.hi]:[row.lo,middle]));
  const center=(region[0]+region[1])*.5,nativeWidth=Math.max(4,region[1]-region[0]);
  const cacheKey=part+'|'+Math.round(q.y),leg=sideRows.get(cacheKey)??legShape(t,side,yy,nativeWidth*factor,style);
  sideRows.set(cacheKey,leg);
  const legX=leg.center+(q.x-center)/nativeWidth*leg.width;
  return {x:mix(hipX,legX,mixLeg),y:yy};
 };
 // Wide hems can touch in the photographed pose. In the wearer's stance
 // they must remain two separate fabric surfaces below the inner seam.
 if(!profile&&!skirt)project.splitX=middle;
 return project;
}
