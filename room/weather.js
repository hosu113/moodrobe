import {accountKey} from './account.js';
import {dateAt,dayKey} from './common.js';

export const regions={'배방읍':[36.774,127.055],'아산':[36.79,127.00],'천안':[36.82,127.11],'서울':[37.57,126.98],'인천':[37.46,126.71],'수원':[37.26,127.03],'대전':[36.35,127.38],'대구':[35.87,128.60],'광주':[35.16,126.85],'부산':[35.18,129.08],'제주':[33.50,126.53]};
export const weather={days:{},source:'예시 날씨',place:'배방읍',live:false,loading:true};
const codes=n=>n===0?['맑음','sun']:n<=2?['구름 조금','partly']:n===3||n===45||n===48?['흐림','cloud']:[71,73,75,77,85,86].includes(n)?['눈','snow']:['비','rain'];
const sample=[[14,5,8,0,85,0,5],[16,6,11,2,65,0,3],[8,3,6,61,81,70,4],[7,1,4,2,72,10,3],[16,4,9,2,73,5,3],[13,4,8,0,68,0,4],[12,3,7,3,83,20,2]];
export function startWeather(today){for(let i=0;i<16;i++){const [high,low,feel,code,humidity,rain,wind]=sample[i%7];weather.days[dayKey(dateAt(today,i))]={high,low,feel,code,humidity,rain,wind,label:codes(code)[0],icon:codes(code)[1],example:true};}}
export function briefWeather(reading,{loading=false,forecast=false,source=''}={}){
 if(loading)return '날씨 확인 중…';
 if(!reading||reading.example)return '날씨 정보를 확인할 수 없어요';
 const parts=[reading.label];
 if(Number.isFinite(reading.feel))parts.push((forecast?'낮 체감 ':'체감 ')+Math.round(reading.feel)+'°C');
 if(Number.isFinite(reading.low)&&Number.isFinite(reading.high))parts.push(Math.round(reading.low)+'° / '+Math.round(reading.high)+'°');
 const summary=parts.filter(Boolean).join(' · ');
 return summary?(source?source+' · ':'')+summary:'날씨 정보를 확인할 수 없어요';
}
export function season(day){let m=Number(day.slice(5,7));return m===11?'늦가을':m===12||m<3?'겨울':m<6?'봄':m<9?'여름':'가을';}
let ticket=0;
const num=n=>typeof n==='number'&&Number.isFinite(n)?Math.round(n):null;
export async function refreshWeather(place,auto,change){
 const rev=++ticket;weather.loading=true;
 let coords=regions[place]||regions['배방읍'];let name=place;
 if(auto && navigator.geolocation){try{const p=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:4500,maximumAge:300000,enableHighAccuracy:false}));coords=[p.coords.latitude,p.coords.longitude].map(v=>Math.round(v*100)/100);name=Object.entries(regions).find(([,v])=>Math.hypot(v[0]-coords[0],v[1]-coords[1])<.055)?.[0]||'현재 위치';}catch{}}
 if(ticket!==rev)return;
 const cacheKey=accountKey('moodrobe.forecast.v5.')+coords.join(',');let cached;try{cached=JSON.parse(localStorage.getItem(cacheKey)||'null')}catch{}
 const apply=(data,source)=>{
  if(rev!==ticket)return;
  const daily=data.daily, hourly=data.hourly, current=data.current;let fresh={};
  for(const [i,day] of daily.time.entries()){
   const j=hourly.time.indexOf(day+'T12:00'),now=day===current.time.slice(0,10);
   const code=now?current.weather_code:daily.weather_code[i];
   const first=hourly.time.indexOf(day+'T00:00');
   const hourlyFeels=first<0?[]:hourly.apparent_temperature.slice(first,first+24).map(num);
   fresh[day]={hourlyFeels,code,label:Number.isFinite(code)?codes(code)[0]:'',icon:codes(code)[1],high:num(daily.temperature_2m_max?.[i]),low:num(daily.temperature_2m_min?.[i]),feel:num(now?current.apparent_temperature:hourly.apparent_temperature[j]),humidity:num(now?current.relative_humidity_2m:hourly.relative_humidity_2m[j]),rain:num(daily.precipitation_probability_max?.[i]),wind:num(now?current.wind_speed_10m:hourly.wind_speed_10m[j]),example:false};
  }
  weather.days=fresh;weather.loading=false;weather.place=name;weather.source=source;weather.live=true;change();
 };
 if(cached&&Date.now()-cached.at<900000){try{apply(cached.data,'저장한 예보');return;}catch{}}
 const params=new URLSearchParams({latitude:coords[0],longitude:coords[1],timezone:'auto',forecast_days:16,wind_speed_unit:'ms',daily:'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max',hourly:'apparent_temperature,relative_humidity_2m,wind_speed_10m',current:'apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m'});
 try{const res=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:AbortSignal.timeout(8500)});if(!res.ok)throw Error();const data=await res.json();if(rev!==ticket)return;apply(data,'실시간 예보');try{localStorage.setItem(cacheKey,JSON.stringify({at:Date.now(),data}));}catch{}}
 catch{if(rev!==ticket)return;if(cached&&Date.now()-cached.at<21600000){try{apply(cached.data,'저장한 예보');return}catch{}}weather.loading=false;weather.place=name;weather.live=false;weather.source='예시 날씨';startWeather(dayKey(new Date()));change();}
}
