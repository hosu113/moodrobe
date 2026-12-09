import {surface} from '../photo-cutout.js';

const unit=n=>Math.min(1,Math.max(0,n));
const layers=new WeakMap();

// Keep original facial pixels and exposed hands. Leave the crown, wrists and
// collar editable where a hat, sleeves or outerwear can cover the person.
function protectedLayer(person,angle,hat){
 let variants=layers.get(person);
 if(!variants){variants=new Map();layers.set(person,variants);}
 const key=angle+Boolean(hat);
 if(variants.has(key))return variants.get(key);
 const {width:w,height:h}=person.canvas;
 const canvas=surface(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(person.head,0,0);
 const head=ctx.getImageData(0,0,w,h),skin=person.skin.getContext('2d').getImageData(0,0,w,h);
 const box=person.headBox,depth=box.height*h,points=person.landmarks;
 const eyes=[points[2],points[5]].sort((a,b)=>a.x-b.x);
 // The head parser occasionally gives a dark eye, eyeglass lens or mask a
 // low opacity. Inside the face read the actual registered photograph.
 if(angle!=='back'){
  const pixels=person.canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
  const eyeY=(eyes[0].y+eyes[1].y)*h*.5,mouthY=(points[9].y+points[10].y)*h*.5;
  const faceW=box.width*w;
  const earX=(points[7].x+points[8].x)*w*.5;
  const cx=angle==='front'?(eyes[0].x+eyes[1].x)*w*.5:(points[0].x*w+earX)*.5;
  const cy=(eyeY+mouthY)*.5+depth*.025,rx=faceW*(angle==='front'?.41:.35),ry=Math.max(depth*.26,(mouthY-eyeY)*.95);
  for(let y=Math.max(0,Math.floor(cy-ry));y<Math.min(h,cy+ry);y++)for(let x=Math.max(0,Math.floor(cx-rx));x<Math.min(w,cx+rx);x++){
   const i=(y*w+x)*4,coverage=unit((1-((x-cx)/rx)**2-((y-cy)/ry)**2)*9);
   if(!coverage||!pixels[i+3])continue;
   head.data.set(pixels.subarray(i,i+3),i);
   head.data[i+3]=Math.max(head.data[i+3],coverage*pixels[i+3]);
  }
 }
 const dx=(eyes[1].x-eyes[0].x)*w;
 const slope=angle==='front'&&dx>depth*.12?Math.max(-.35,Math.min(.35,(eyes[1].y-eyes[0].y)*h/dx)):0;
 const top=angle==='back'?(box.y+box.height*.66)*h:(eyes[0].y+eyes[1].y)*h*.5-depth*.115;
 const center=(eyes[0].x+eyes[1].x)*w*.5;
 const chin=(box.y+box.height)*h;
 const rearCenter=(box.x+box.width/2)*w,rearRadius=Math.max(1,box.width*w*.38);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const a=4*(y*w+x)+3;
  const brow=hat?unit((y-top-(x-center)*slope)/Math.max(1,depth*.045)):1;
  const across=angle==='back'?unit(1-((x-rearCenter)/rearRadius)**2):1;
  const headEnd=angle==='back'?chin-depth*(.035+.08*(1-across)):chin+depth*.016;
  head.data[a]*=brow*unit((headEnd-y)/Math.max(1,depth*.045));
  // Follow exposed skin into the upper neck. Leave the base of the
  // neck editable so a raised collar or a hood can pass in front of it.
  if(y<chin-depth*.12||y>chin+depth*.25||Math.abs(x-(box.x+box.width/2)*w)>box.width*w*.38)continue;
  const neckEnd=angle==='back'?chin+depth*(.02+.12*across):chin+depth*.25;
  const neck=skin.data[a]*unit((neckEnd-y)/Math.max(1,depth*.18))*brow*(angle==='back'?unit(across*4):1);
  if(neck>head.data[a]){
   head.data.set(skin.data.subarray(a-3,a),a-3);head.data[a]=neck;
  }
 }
 for(const ids of [[15,17,19],[16,18,20]]){
  const [wrist,pinky,index]=ids.map(i=>points[i]);
  if(Math.min(wrist.visibility??1,index.visibility??1)<.5)continue;
  const cx=(pinky.x+index.x)*w/2,cy=(pinky.y+index.y)*h/2;
  const radius=Math.min(depth*.29,Math.hypot(cx-wrist.x*w,cy-wrist.y*h)*.78);
  if(radius<1)continue;
  for(let y=Math.max(0,Math.floor(cy-radius));y<Math.min(h,cy+radius);y++)for(let x=Math.max(0,Math.floor(cx-radius));x<Math.min(w,cx+radius);x++){
   const k=4*(y*w+x),a=skin.data[k+3]*unit((1-Math.hypot(x-cx,y-cy)/radius)*4);
   if(a<=head.data[k+3])continue;
   head.data.set(skin.data.subarray(k,k+3),k);head.data[k+3]=a;
  }
 }
 ctx.putImageData(head,0,0);variants.set(key,canvas);return canvas;
}

const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('모델 편집 사진을 준비하지 못했어요.')),'image/png'));
function placement(person,w,h){
 const scale=Math.min(w*(476/512)/person.canvas.width,h*(964/1024)/person.canvas.height);
 const width=person.canvas.width*scale,height=person.canvas.height*scale;
 return [(w-width)/2,(h-height)/2,width,height];
}
export function protectedHeadBottom(person,w,h){
 const box=placement(person,w,h);
 return box[1]+(person.headBox.y+person.headBox.height*1.25)*box[3];
}
const plates=new WeakMap();
function wearerPlate(person,w,h){
 let plate=plates.get(person);
 if(plate?.width===w&&plate.height===h)return plate;
 plate=surface(w,h);
 plate.getContext('2d',{willReadFrequently:true}).drawImage(person.canvas,...placement(person,w,h));
 plates.set(person,plate);return plate;
}
// Outside the wearer, keep the studio screen fixed. Leave a generous halo
// around the silhouette for outerwear, hems and headwear, including the gaps
// between limbs. Empty view panels remain fully editable.
function protectBackdrop(keep,person,box){
 const w=512,h=1024,ctx=surface(w,h).getContext('2d',{willReadFrequently:true});
 ctx.drawImage(person.canvas,...box);
 const {data}=ctx.getImageData(0,0,w,h);
 const left=new Int16Array(h).fill(w),right=new Int16Array(h).fill(-1);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(data[(y*w+x)*4+3]<32)continue;
  left[y]=Math.min(left[y],x);right[y]=x;
 }
 keep.fillStyle='#fff';
 const halo=Math.ceil(box[3]*.055);
 for(let y=0;y<h;y++){
  let l=w,r=-1;
  for(let j=Math.max(0,y-halo);j<=Math.min(h-1,y+halo);j++){
   l=Math.min(l,left[j]);r=Math.max(r,right[j]);
  }
  if(r<l){keep.fillRect(0,y,w,1);continue;}
  keep.fillRect(0,y,Math.max(0,l-halo),1);
  keep.fillRect(r+halo+1,y,Math.max(0,w-r-halo-1),1);
 }
}
export async function wearerSheet(people,hat,screen,lockFrame=false){
 const sheet=surface(1536,1024),mask=surface(1536,1024),photo=sheet.getContext('2d'),keep=mask.getContext('2d');
 photo.fillStyle=screen==='green'?'#00ff00':'#ff00ff';photo.fillRect(0,0,1536,1024);
 for(const [i,angle] of ['front','side','back'].entries()){
  const person=people[angle];if(!person)continue;
  const box=placement(person,512,1024);
  if(lockFrame){
   const bg=surface(512,1024);
   protectBackdrop(bg.getContext('2d'),person,box);keep.drawImage(bg,i*512,0);
  }
  box[0]+=i*512;
  photo.drawImage(wearerPlate(person,512,1024),i*512,0);
  keep.drawImage(protectedLayer(person,angle,hat),...box);
 }
 const [image,protectedPixels]=await Promise.all([png(sheet),png(mask)]);
 return {image,mask:protectedPixels,angles:Object.keys(people)};
}

// A sleeve or a different shoe may change appearance. Test coverage only,
// at visible photographed extremities, with tolerance for small pose shifts.
function keepsExtremities(landmarks,original,result,w,h,box){
 const radius=Math.max(3,Math.round(box[3]*.012));
 for(const [joint,inner,outer] of [[15,17,19],[16,18,20],[27,29,31],[28,30,32]]){
  const base=landmarks[joint],a=landmarks[inner],b=landmarks[outer];
  if(Math.min(base.visibility??1,Math.max(a.visibility??1,b.visibility??1))<.5)continue;
  const cx=Math.round(box[0]+(base.x*.35+(a.x+b.x)*.325)*box[2]);
  const cy=Math.round(box[1]+(base.y*.35+(a.y+b.y)*.325)*box[3]);
  // Feet can sit closer together under a skirt, or shift laterally inside a boot.
  const foot=joint>=27,sideTravel=foot?Math.round(box[3]*.03):0;
  const otherAnkle=foot?landmarks[joint===27?28:27]:base;
  const inward=(otherAnkle.x-base.x)*box[2];
  const left=inward>radius?0:-sideTravel,right=inward< -radius?0:sideTravel;
  let visible=0,covered=0;
  for(let y=Math.max(0,cy-radius);y<=Math.min(h-1,cy+radius);y++){
   for(let x=Math.max(0,cx-radius);x<=Math.min(w-1,cx+radius);x++){
    if((x-cx)**2+(y-cy)**2>radius**2)continue;
    const alpha=(y*w+x)*4+3;
    if(original[alpha]<=160)continue;
    visible++;
    for(let dx=left;dx<=right;dx+=2){
     if(x+dx<0||x+dx>=w||result[alpha+dx*4]<=128)continue;
     covered++;break;
    }
   }
  }
  if(visible>Math.PI*radius**2*.2&&covered<visible*(foot?.35:.14))return false;
 }
 return true;
}

// The generated panel is one exposure from head to feet. Check its protected
// pixels and pose on the original edit grid before any display crop or scale.
export function matchesWearer(panel,person,angle,hat,headOnly=false){
 const w=panel.width,h=panel.height,box=placement(person,w,h);
 const ref=surface(w,h).getContext('2d',{willReadFrequently:true});
 ref.drawImage(protectedLayer(person,angle,hat),...box);
 const source=ref.getImageData(0,0,w,h).data;
 const result=panel.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const {headBox,landmarks}=person;
 const faceBottom=box[1]+(headBox.y+headBox.height)*box[3];
 const mouth=box[1]+(landmarks[9].y+landmarks[10].y)*box[3]/2;
 const faceWidth=headBox.width*box[2];
 let samples=0,matches=0,brokenRows=0;
 for(let y=0;y<Math.min(h,faceBottom);y+=2){
  let row=0,changed=0;
  for(let x=0;x<w;x+=2){
   const i=4*(y*w+x);
   if(source[i+3]<210)continue;
   samples++;row++;
   const delta=Math.max(Math.abs(source[i]-result[i]),Math.abs(source[i+1]-result[i+1]),Math.abs(source[i+2]-result[i+2]));
   if(result[i+3]>180&&delta<=48)matches++;
   if(result[i+3]<100||delta>65)changed++;
  }
  // A horizontal break across the mask or chin can affect too few pixels
  // to register in the whole-head score. Check neighbouring rows as well.
  brokenRows=angle!=='back'&&y>=mouth&&row>faceWidth*.12&&changed>row*.5?brokenRows+1:0;
  if(brokenRows>=2)return false;
 }
 if(samples<8||matches<samples*.73)return false;
 if(headOnly)return true;
 // Check the interior of the torso, both hips and legs. A larger coat or
 // different shoes can change the outline without moving these points.
 const mid=(a,b,t=.5)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
 const shoulders=mid(landmarks[11],landmarks[12]),hips=mid(landmarks[23],landmarks[24]);
 const original=wearerPlate(person,w,h).getContext('2d').getImageData(0,0,w,h).data;
 const inside=(p,pixels=result)=>{
  const x=Math.round(box[0]+p.x*box[2]),y=Math.round(box[1]+p.y*box[3]);
  return x>=0&&y>=0&&x<w&&y<h&&pixels[(y*w+x)*4+3]>160;
 };
 if(!inside(mid(shoulders,hips))||!inside(hips))return false;
 if(!keepsExtremities(landmarks,original,result,w,h,box))return false;
 const legPoints=[[23,25],[24,26],[25,27],[26,28]].filter(([a,b])=>
  Math.min(landmarks[a].visibility??1,landmarks[b].visibility??1)>.5);
 // An occluded leg landmark can lie outside the silhouette even in the
 // unedited side photograph. Only compare points the source actually shows.
 // An uncovered calf can be narrower than the trousers worn for registration.
 const calfMargin=box[3]*.012/box[2];
 return legPoints.map(([a,b])=>mid(landmarks[a],landmarks[b])).filter(p=>inside(p,original)).every(p=>
  inside(p)||inside({x:p.x-calfMargin,y:p.y})||inside({x:p.x+calfMargin,y:p.y}));
}

// Restore registered pixels in the same full-body coordinate system used for
// the edit. There is no independent resize or positioning of head and torso.
export function preserveRegisteredFace(panel,person,angle,hat){
 if(!matchesWearer(panel,person,angle,hat))return false;
 return restoreProtectedPixels(panel,person,angle,hat);
}
// A pose warning must not skip the original eyes and mask in a review.
export function restoreProtectedPixels(panel,person,angle,hat){
 const w=panel.width,h=panel.height,box=placement(person,w,h);
 const ctx=panel.getContext('2d',{willReadFrequently:true});
 const frame=ctx.getImageData(0,0,w,h);
 const layer=surface(w,h).getContext('2d',{willReadFrequently:true});
 layer.drawImage(protectedLayer(person,angle,hat),...box);
 const mask=layer.getImageData(0,0,w,h).data;
 const original=wearerPlate(person,w,h).getContext('2d').getImageData(0,0,w,h).data;
 const head=person.headBox,cx=box[0]+(head.x+head.width*.5)*box[2];
 const top=box[1]+head.y*box[3],depth=head.height*box[3],cy=top+depth*.51;
 const rx=head.width*box[2]*.49,ry=depth*.5;
 const eyeY=box[1]+(person.landmarks[2].y+person.landmarks[5].y)*.5*box[3];
 const bottom=Math.min(h,Math.ceil(top+depth*1.25));
 for(let y=0;y<bottom;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;
  if(!original[i+3])continue;
  // Dark eyes and a dark face covering may have very little semantic-mask
  // confidence. Inside the face use the photographed foreground itself.
  const inner=angle==='back'?0:unit((1-((x-cx)/rx)**2-((y-cy)/ry)**2)*9);
  const visible=hat?unit((y-eyeY+depth*.065)/Math.max(1,depth*.04)):1;
  const weight=Math.max(unit((mask[i+3]-8)/232),inner*visible)*Math.min(1,original[i+3]/245);
  if(!weight)continue;
  frame.data[i+3]=Math.max(frame.data[i+3],weight*original[i+3]);
  for(let c=0;c<3;c++)frame.data[i+c]+=weight*(original[i+c]-frame.data[i+c]);
 }
 ctx.putImageData(frame,0,0);return true;
}
