export const minRecommendations=5, maxRecommendations=10;
const detailBase='https://www.musinsa.com/products/';
export function productLink(id){
 const key=String(id);
 return /^[1-9]\d{0,9}$/.test(key)?detailBase+key:'';
}
export function photoProductId(value){
 try{
  const u=new URL(value);
  if(u.origin!=='https://image.msscdn.net'||u.username||u.password||u.hash||u.search)return '';
  const match=/^\/(?:thumbnails\/)?images\/(?:goods_img|prd_img)\/\d{8}\/([1-9]\d{0,9})\/[\w.-]+\.(?:jpe?g|png|webp)$/i.exec(u.pathname);
  return match?.[1]||'';
 }catch{return '';}
}
export function isMusinsaProduct(p){
 const id=photoProductId(p?.photo);
 return !!id&&p.shop===productLink(id)&&typeof p.name==='string'&&!!p.name.trim();
}
export function isPlannerProduct(item){
 const p=item?.plannerProduct;
 return isMusinsaProduct(p)&&item.id==='musinsa-'+photoProductId(p.photo);
}
export function thumbnail(photo){
 return photo.replace('image.msscdn.net/images/','image.msscdn.net/thumbnails/images/')+'?w=320';
}
