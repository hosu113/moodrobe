// The examples have top-down product photos. Match them to photographed
// on-foot views with the same construction, keeping supplied side/rear photos.
const pairs=new Map([
 ['/room/style-examples/ivory-sneakers.webp',{id:'f12'}],
 ['/room/style-examples/black-loafers.webp',{id:'fw03'}],
 ['/room/style-examples/silver-runners.webp',{id:'f10'}],
 ['/room/style-examples/brown-derbys.webp',{id:'mg02',brownLeather:true}]
]);
const roles={front:'정면',side:'옆면',back:'뒷면'};
export function exampleFootwear(item,angle){
 const pair=pairs.get(item?.img);
 if(!pair)return null;
 const different=(item.photos||[]).some(p=>p.src&&p.src!==item.img&&(p.role===roles.front||p.role===roles[angle]));
 return different?null:pair;
}

// Match the dark-brown upper to the example. The tint leaves glints, black
// outsoles and the exposed ankle intact, including along the shoe opening.
export function brownDerbyUpper(frame,left=0,right=frame.width,top=0){
 const {width:w,height:h,data:p}=frame,depth=h-top;
 for(let x=left;x<right;x++){
  let sole=h-1;
  while(sole>=top&&p[(sole*w+x)*4+3]<96)sole--;
  for(let y=top;y<sole;y++){
   const i=(y*w+x)*4;
   if(!p[i+3]||(p[i]>105&&p[i]-p[i+1]>12&&p[i]-p[i+2]>20))continue;
   const light=(p[i]*.21+p[i+1]*.72+p[i+2]*.07)/255;
   const leather=Math.max(0,Math.min(1,(sole-y-depth*.12)/(depth*.17)));
   const tint=leather*Math.sin(Math.PI*Math.sqrt(light));
   p[i]+=29*tint;p[i+1]+=17*tint;p[i+2]+=11*tint;
  }
 }
}
