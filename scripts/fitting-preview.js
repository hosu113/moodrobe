import {state,load,persist,getDay} from '/room/store.js';
import {defaultProfile} from '/room/common.js';
import {linkGeneratedViews} from '/room/personal/generated-views.js';

const personalPuffer='preview-ripstop';
const knit=['g09','g16','g24','g26'];
const outfits={
 denim:['g06',...knit],puffer:[personalPuffer,...knit],coat:['g01',...knit],'black-puffer':['g02',...knit],
 field:['g04','g11','g16','g24'],cardigan:['g05','g07','g16','g24'],
 'puffer-shirt':[personalPuffer,'g07','g17','g24'],shorts:['g11','g19','g21']
};
const params=new URLSearchParams(location.search),requested=params.get('look');
await load();
outfits['neck-coat']=['g01','g13','g16','g24'];
if(requested==='ripstop-pants'){
 const jacket=state.userItems.find(i=>i.id!==personalPuffer&&i.cat==='아우터'&&/시어.*립스탑.*패딩/.test(i.name));
 let pants=state.userItems.find(i=>i.cat==='하의'&&/파이핑.*트랙|트랙.*스트링/.test(i.name));
 if(!pants){
  const id='preview-charcoal-slacks',src='/room/style-examples/charcoal-slacks.webp';
  pants=state.userItems.find(i=>i.id===id);
  if(!pants){
   pants={id,name:'차콜 슬랙스 (등록 예시)',cat:'하의',gender:'남성',color:'차콜',brand:'피팅 예시',img:src,photos:[{id:'front',role:'정면',src}],coverId:'front',warmth:3,formality:3,style:'미니멀'};
   state.userItems.push(pants);
  }
 }
 outfits[requested]=[jacket?.id||personalPuffer,'g13',pants.id,'g21','g25'];
}
const id='masked-fitting-preview';
let model=state.models.find(m=>m.id===id);
if(!state.userItems.some(i=>i.id===personalPuffer)){
 const src='/room/preview-puffer.webp';
 state.userItems.push({id:personalPuffer,name:'시어 립스탑 후드 패딩',cat:'아우터',kind:'puffer',gender:'남성',color:'그레이',brand:'내 옷',img:src,photos:[{id:'front',role:'정면',src}],coverId:'front',warmth:5,formality:2,style:'꾸안꾸'});
}
if(!model||Object.hasOwn(outfits,requested)){
 if(!model){
  const src='/room/preview-model.png';
  model={id,name:'내 모델 · 165cm',gender:'남성',img:src,views:{front:src},originalSettings:{...defaultProfile}};
  const prepared=await fetch('/room/preview-figure.json').then(r=>r.ok?r.json():null).catch(()=>null);
  if(prepared)model.figures={front:prepared};
  state.models.push(model);
 }
 Object.assign(state.profile,{modelId:id,gender:'남성',height:165,weight:50,build:'슬림'});
 const day=getDay();
 const ids=[...(outfits[requested]||outfits.denim)],shoe=params.get('shoe');
 if(requested==='shorts'&&['g21','g22','g23','g24','mg02'].includes(shoe))ids[2]=shoe;
 Object.assign(day,{ids,locks:[],automatic:false,archiveKey:''});
 persist();
 if(requested&&Object.hasOwn(outfits,requested)){
  const url=new URL(location.href);
  for(const key of ['look','shoe','view'])url.searchParams.delete(key);
  history.replaceState(null,'',url);
 }
}
await linkGeneratedViews(model);
await import('/room/app.js');
const direction=params.get('view');
if(Object.hasOwn(outfits,requested)&&['side','back'].includes(direction)){
 const openDirection=()=>{
  const button=document.querySelector('[data-action="angle"][data-value="'+direction+'"]:not(:disabled)');
  if(!button)return false;
  button.click();return true;
 };
 if(!openDirection()){
  const observer=new MutationObserver(()=>{if(openDirection())observer.disconnect();});
  observer.observe(document.getElementById('main'),{childList:true,subtree:true});
 }
}
