import {photoCategories,colorSwatches} from './garment-palette.js';
import {localStudio,hostedStudio,requestAnalysis} from './generation.js';
// Pick the garment family first, then adjust for the actual fabric and construction.
// Ordering matters for names like "니트 가디건" and "데님 셔츠".
const families = [
  ['아우터', /패딩|다운|푸퍼|파카|puffer|parka|down jacket/i, '꾸안꾸',5,2],
  ['아우터', /코트|트렌치|coat/i, '클래식',4,4],
  ['아우터', /블레이저|정장|테일러드|수트|blazer|suit/i, '클래식',3,5],
  ['아우터', /바람막이|윈드|쉘|아노락|필드|마운틴|shell|anorak/i, '고프코어',2,1],
  ['아우터', /트랙|바시티|항공|봄버|track|bomber/i, '스트릿',2,2],
  ['아우터', /가디건|카디건|cardigan/i, '꾸안꾸',3,3],
  ['아우터', /데님|트러커|워크|사파리|denim|trucker/i, '시티보이',3,2],
  ['상의', /탱크|민소매|나시|캐미|슬리브리스|반팔|티셔츠|t-shirt|tank|tee/i, '꾸안꾸',1,1],
  ['상의', /후드|hood/i, '스트릿',3,1],
  ['상의', /맨투맨|스웨트|sweat/i, '꾸안꾸',3,2],
  ['상의', /니트|스웨터|터틀넥|폴라|캐시미어|메리노|knit|sweater/i, '미니멀',3,3],
  ['상의', /옥스퍼드|블라우스|드레스\s*셔츠|oxford|blouse/i, '클래식',2,4],
  ['상의', /폴로|카라|피케|polo/i, '클래식',2,3],
  ['상의', /셔츠|남방|shirt/i, '시티보이',2,3],
  ['하의', /쇼츠|반바지|버뮤다|shorts/i, '꾸안꾸',1,1],
  ['하의', /슬랙스|테일러드|플리츠|suit|slacks/i, '미니멀',3,4],
  ['하의', /스커트|치마|skirt/i, '클래식',2,3],
  ['하의', /카고|테크|cargo/i, '고프코어',3,1],
  ['하의', /데님|청바지|denim|jeans/i, '시티보이',3,2],
  ['하의', /치노|chino/i, '클래식',2,3],
  ['하의', /조거|트랙|스웨트|jogger/i, '스트릿',2,1],
  ['신발', /샌들|슬라이드|슬리퍼|쪼리|sandal/i, '꾸안꾸',1,1],
  ['신발', /로퍼|더비|옥스퍼드|펌프스|구두|loafer|derby|oxford/i, '클래식',2,5],
  ['신발', /부츠|워커|boots?/i, '시티보이',4,3],
  ['신발', /플랫|메리제인|flat/i, '클래식',2,4],
  ['모자', /비니|beanie/i, '스트릿',4,1],
  ['가방', /브리프|서류|레더|가죽/i, '클래식',1,4]
];
// Legacy fitting photos may carry only the list of garment names.
export function archivedSlot(name){
 if(/스니커|운동화|러닝화|러너|구두|슈즈|하이힐|단화|스니커즈|로퍼|더비|부츠|워커|샌들|플랫|메리제인/i.test(name))return '신발';
 if(/팬츠|데님$|청바지|치노|쇼츠|스커트|슬랙스|조거|바지|치마|레깅스/i.test(name))return '하의';
 if(/볼캡|모자|비니|버킷햇/i.test(name))return '모자';
 if(/에코백|가방|토트백|숄더백|백팩/i.test(name))return '가방';
 if(/셔츠|니트|후디|맨투맨|티셔츠|카라 티|반팔|후드티/i.test(name)&&!/패딩|재킷|자켓|가디건|카디건|코트/i.test(name))return '상의';
 return suggestedSlot(name)||families.find(([,pattern])=>pattern.test(name))?.[0]||'기타';
}
export function suggestedSlot(name,{legacy=false}={}){
 if(/(?:팬츠|슬랙스|트라우저|반바지|청바지|트레이닝바지|쇼츠|스커트|치마|pants|trousers|shorts|skirt)(?:\s|$|[([])/i.test(name)&&!/재킷|자켓|세트|셋업|set\b/i.test(name))return '하의';
 const outer=/패딩|다운\s*(?:재킷|자켓|점퍼|베스트)|푸퍼|블레이저|코트|트러커\s*(?:재킷|자켓)|puffer|down jacket/i.test(name)||!legacy&&/재킷|자켓|파카|점퍼|바람막이|윈드브레이커|아노락|jacket|parka|windbreaker|anorak|raincoat/i.test(name);
 if(outer&&!/바지|팬츠|부츠|슈즈|슬리퍼|백팩|가방|스커트|모자(?!\s*(?:가\s*)?달린)|머플러/i.test(name))return '아우터';
 return '';
}
// Unknown is intentional. The fitting request can still use the product views.
export function hoodState(item){
 if(!item||!['상의','아우터'].includes(item.cat))return;
 if(typeof item.hooded==='boolean')return item.hooded;
 const title=[item.name,item.kind].filter(Boolean).join(' ');
 if(/(?:노|무)\s*후드|후드\s*(?:가\s*)?(?:리스|없|미포함|제거|미부착|없는)|\b(?:hoodless|non[ -]?hooded|(?:no|without(?: a)?)\s+hood)\b/i.test(title))return false;
 if(/후드|후디|모자\s*(?:가\s*)?달린|\b(?:hood|hooded|hoodie|hoody)\b/i.test(title))return true;
}
export const garmentStyles=['미니멀','클래식','시티보이','스트릿','고프코어','꾸안꾸'];
const defaults={'아우터':['미니멀',3,3],'상의':['꾸안꾸',2,2],'하의':['미니멀',2,3],'신발':['꾸안꾸',2,2],'모자':['꾸안꾸',1,1],'가방':['미니멀',1,2]};
const limit=v=>Math.min(5,Math.max(1,v));
export function classifyGarment({cat,name}){
  const match=families.find(([slot,pattern])=>slot===cat&&pattern.test(name));
  let [style,warmth,formality]=match?match.slice(2):defaults[cat]||defaults['상의'];
  if(/기모|누빔|플리스|양털|두꺼운|헤비|보아|fleece/i.test(name))warmth=limit(warmth+1);
  if(/린넨|리넨|시어서커|시폰|얇은|여름|경량|linen|sheer/i.test(name))warmth=limit(warmth-1);
  if(/그래픽|디스트로이드|찢청|낙서|graphic/i.test(name)){style='스트릿';formality=limit(formality-1);}
  return {style,warmth,formality};
}
export function validTraits(value){
  return garmentStyles.includes(value?.style)&&['warmth','formality'].every(k=>Number.isInteger(value[k])&&value[k]>=1&&value[k]<=5);
}

export async function classifyPhoto(item,{detectPhoto=false}={}){
  if(localStudio)return classifyGarment(item);
  const photo=await new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>{
      try{
        const ratio=Math.min(1,480/Math.max(img.width,img.height));
        const c=document.createElement('canvas');
        c.width=Math.max(1,Math.round(img.width*ratio));c.height=Math.max(1,Math.round(img.height*ratio));
        const ctx=c.getContext('2d');ctx.fillStyle='#f4f3f0';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
        resolve(c.toDataURL('image/jpeg',.78));
      }catch(e){reject(e);}
    };
    img.onerror=reject;img.src=item.img;
  });
  const res=await requestAnalysis('/api/garment',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(hostedStudio?2*60*60*1000:12000),body:JSON.stringify({photo,name:item.name||'',cat:item.cat,color:item.color,detectPhoto})});
  if(!res.ok)throw Error('classification');
  const value=await res.json();
  if(!validTraits(value))throw Error('classification');
  if(detectPhoto&&(!photoCategories.includes(value.cat)||!Object.hasOwn(colorSwatches,value.color)))throw Error('사진 분류를 확인해 주세요.');
  return {style:value.style,warmth:value.warmth,formality:value.formality,...(detectPhoto?{cat:value.cat,color:value.color}:{})};
}
