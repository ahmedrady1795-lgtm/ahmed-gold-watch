import type {Event} from './engine';
/** Keep the calendar useful while refusing to assemble a synthetic release
 * number from two differently timed or contradictory provider packets. */
type Value={number:number;percent:boolean};
function numeric(v:string):Value|null{
 const m=String(v??'').trim().replace(/,/g,'').match(/^([+-]?\d+(?:\.\d+)?)\s*([KMB%]?)$/i);
 if(!m)return null;
 const u=m[2].toUpperCase(),number=Number(m[1])*(u==='K'?1e3:u==='M'?1e6:u==='B'?1e9:1);
 return Number.isFinite(number)?{number,percent:u==='%'}:null;
}
function compatible(a:string,b:string){
 if(a.trim()===b.trim())return true;
 const x=numeric(a),y=numeric(b);
 return x!=null&&y!=null&&x.percent===y.percent&&Math.abs(x.number-y.number)<=1e-9*Math.max(1,Math.abs(x.number),Math.abs(y.number));
}
const rank=(x:Event)=>(x.actual?8:0)+(x.forecast?4:0)+(x.previous?2:0)+(x.exactTime===true?1:0);
const official=(e:Event)=>/^https:\/\/(?:www\.)?(?:bls|bea)\.gov(?:\/|$)/i.test(e.source);
function clean(row:Event,now:number):Event{
 const text=(v:unknown)=>typeof v==='string'?v.trim():'';
 const exact=row.exactTime===true,source=text(row.source);
 return {...row,exactTime:exact,source,actual:exact&&row.time<=now&&source?text(row.actual):'',
  forecast:text(row.forecast),previous:text(row.previous)};
}
export function mergeUsCalendarEvents(rows:readonly Event[],now:number):Event[]{
 if(!Number.isFinite(now))return [];
 const groups=new Map<string,Event[]>();
 for(const raw of rows){
  if(!raw||!Number.isFinite(raw.time)||typeof raw.name!=='string'||!raw.name.trim())continue;
  const e=clean(raw,now);
  const groupKey=e.name.toLowerCase().replace(/\s+/g,' ').trim()+'|'+Math.round(e.time/3600000);
  const group=groups.get(groupKey)??[];group.push(e);groups.set(groupKey,group);
 }
 const result:Event[]=[];
 for(const group of groups.values()){
  const exactTimes=[...new Set(group.filter(e=>e.exactTime).map(e=>e.time))];
  // Exact events with distinct times stay distinct. Approximate rows may
  // provide scheduling context but never become a published actual number.
  const buckets=exactTimes.length?exactTimes.map(t=>group.filter(e=>e.time===t&&e.exactTime)):[group];
  for(const bucket of buckets){
   const rich=[...bucket].sort((a,b)=>rank(b)-rank(a)||Number(official(b))-Number(official(a)))[0];
   if(!rich)continue;
   const actualRows=bucket.filter(e=>e.actual);
   const forecastRows=bucket.filter(e=>e.forecast);
   const previousRows=bucket.filter(e=>e.previous);
   const conflict=(field:'actual'|'forecast'|'previous',set:Event[])=>set.length>1&&
    set.some(e=>!compatible(e[field],set[0][field]));
   // If Actual exists, keep its own packet's consensus; do not supply a
   // missing Forecast from a different provider or a different event.
   const actual=conflict('actual',actualRows)?'':rich.actual;
   const forecast=conflict('forecast',forecastRows)?'':actualRows.length?rich.forecast:(rich.forecast||forecastRows[0]?.forecast||'');
   const previous=conflict('previous',previousRows)?'':actualRows.length?rich.previous:(rich.previous||previousRows[0]?.previous||'');
   result.push({...rich,importance:Math.max(...bucket.map(e=>Number(e.importance)||1)),actual,forecast,previous});
  }
 }
 return result.sort((a,b)=>a.time-b.time);
}
