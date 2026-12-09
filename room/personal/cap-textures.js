const clamp=(value,low=0,high=1)=>Math.min(high,Math.max(low,value));
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];

export function isBallCap({cat,kind,name}){
 return cat==='모자'&&(kind==='cap'||
  /볼\s*캡|야구\s*모자|베이스볼\s*캡|스냅백|(?:ball|baseball)[ -]*cap|snapback|\bcap\b/i.test(name||''));
}

export function capAppearance({data,width,height}){
 const left=[],right=[],tones=[[],[],[]];
 // Measure the upper crown above the brim. An oblique product photo leaves
 // extra width on the side where the visor projects.
 for(let y=Math.floor(height*.22);y<height*.50;y++){
  const offset=y*width*4;
  let l=0,r=width-1;
  while(l<width&&data[offset+4*l+3]<145)l++;
  while(r>l&&data[offset+4*r+3]<145)r--;
  if(r-l<width*.2)continue;
  left.push(l/width);right.push((r+1)/width);
  const stride=Math.max(1,Math.floor(width/40));
  for(let x=Math.ceil(l+(r-l)*.22);x<=r-(r-l)*.22;x+=stride){
   const i=offset+4*x;
   if(data[i+3]<215)continue;
   for(let channel=0;channel<3;channel++)tones[channel].push(data[i+channel]);
  }
 }
 const min=median(left)??.18,max=median(right)??.82;
 return {center:(min+max)/2,span:max-min,color:tones.map(samples=>median(samples)??38)};
}

export function capView(angle,directed,{center}){
 if(angle==='side'){
  if(!directed)return 'guide';
  // The studio side view is left-facing. The wearer renderer can mirror
  // this result as a whole for a right-facing registered photograph.
  return center<.41?'mirror':'photo';
 }
 if((angle==='back'&&!directed)||Math.abs(center-.5)>.095)return 'guide';
 return 'photo';
}

function shade(data,at){
 return data[at]*.299+data[at+1]*.587+data[at+2]*.114;
}

// Reuse the actual cutout's cloth colour against the photographed shape of a
// forward-facing cap. Only the front can borrow the product's embroidery;
// a front logo, brim or sticker must not appear on an inferred rear view.
export function projectCap(original,guide,angle,appearance=capAppearance(original)){
 const {data:source,width:sw,height:sh}=original;
 const {data:template,width,height}=guide;
 const {color,center,span}=appearance;
 const result=new Uint8ClampedArray(template.length);
 const baseLight=shade(color,0);
 const sourceCenter=center+clamp((.5-center)*.72,-.17,.17);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=4*(y*width+x);
  if(!template[i+3])continue;
  const light=(shade(template,i)-208)*(.24+baseLight*.0019);
  let mark=0,si=0;
  if(angle==='front'){
   const u=(x+.5)/width,v=(y+.5)/height;
   const feather=clamp((.32-Math.abs(u-.5))/.10)*clamp((v-.14)/.12)*clamp((.65-v)/.12);
   if(feather){
    const sx=Math.floor(clamp(sourceCenter+(u-.5)*span*1.28,0,.9999)*sw);
    const sy=Math.floor(clamp(.18+(v-.14)*.88,0,.9999)*sh);
    si=4*(sy*sw+sx);
    const difference=Math.max(...color.map((value,k)=>Math.abs(source[si+k]-value)));
    mark=feather*clamp((difference-22)/48)*source[si+3]/255;
   }
  }
  for(let channel=0;channel<3;channel++){
   const cloth=color[channel]+light;
   result[i+channel]=cloth+(source[si+channel]-cloth)*mark;
  }
  result[i+3]=template[i+3];
 }
 return result;
}
