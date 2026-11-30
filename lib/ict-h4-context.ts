/** UTC closed H1 -> H4/D1 price structure. No filled-in candles, future OHLC,
 * hidden institutional orders or executable trading permission. */
export type IctBar={time:number;open:number;high:number;low:number;close:number};
type Side='BUY'|'SELL'|'WAIT';
type Frame='H1'|'H4'|'D1';
type Pivot={time:number;at:number;price:number;kind:'HIGH'|'LOW';label:string};
type Event={time:number;at:number;price:number;side:Side;kind:'BOS'|'CHoCH'|'SWEEP';level:number};
type Zone={frame:Frame;kind:'FVG'|'OB';side:'BUY'|'SELL';low:number;high:number;at:number;touched:boolean};
type Level={price:number;label:string};
const H=3600000;
const valid=(b:any):b is IctBar=>b&&Number.isSafeInteger(b.time)&&b.time>0&&b.time%H===0&&
 [b.open,b.high,b.low,b.close].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>0)&&
 b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
export function closedIctHours(raw:unknown,now:number):IctBar[]{
 if(!Array.isArray(raw)||!Number.isFinite(now))return [];
 const map=new Map<number,IctBar>(),bad=new Set<number>();
 for(const b of raw){if(!valid(b)||b.time+H>now||bad.has(b.time))continue;
  const prev=map.get(b.time);
  if(prev&&[prev.open,prev.high,prev.low,prev.close].some((v,i)=>v!==[b.open,b.high,b.low,b.close][i])){
   map.delete(b.time);bad.add(b.time);continue;
  }map.set(b.time,b);
 }return [...map.values()].sort((a,b)=>a.time-b.time);
}
export function aggregateIctHours(hours:readonly IctBar[],size:4|24,now:number):IctBar[]{
 const ms=size*H,map=new Map(hours.map(b=>[b.time,b])),starts=[...new Set(hours.map(b=>Math.floor(b.time/ms)*ms))];
 return starts.flatMap(time=>{
  if(time+ms>now)return [];
  const group=Array.from({length:size},(_,i)=>map.get(time+i*H));
  if(group.some(b=>!b))return [];
  const g=group as IctBar[];
  return [{time,open:g[0].open,close:g[size-1].close,high:Math.max(...g.map(b=>b.high)),low:Math.min(...g.map(b=>b.low))}];
 }).sort((a,b)=>a.time-b.time);
}
function scan(bars:readonly IctBar[],frame:Frame,ms:number){
 const pivots:Pivot[]=[],events:Event[]=[],zones:Zone[]=[];
 let high:Pivot|undefined,low:Pivot|undefined,bias:Side='WAIT',brokenHigh=0,brokenLow=0;
 for(let i=0;i<bars.length;i++){
  const b=bars[i],at=b.time+ms;
  // A swing becomes known only after two later CLOSED bars.
  if(i>=4){
   const w=bars.slice(i-4,i+1),p=w[2];
   if(w.every((x,j)=>!j||x.time-w[j-1].time===ms)){
    if(w.every((x,j)=>j===2||x.high<p.high)){const n:Pivot={time:p.time,at,price:p.high,kind:'HIGH',label:high?(p.high>high.price?'HH':'LH'):'H'};pivots.push(n);high=n;}
    if(w.every((x,j)=>j===2||x.low>p.low)){const n:Pivot={time:p.time,at,price:p.low,kind:'LOW',label:low?(p.low<low.price?'LL':'HL'):'L'};pivots.push(n);low=n;}
   }
  }
  if(i===0||b.time-bars[i-1].time!==ms)continue;
  const past=bars.slice(Math.max(0,i-14),i),ranges=past.map(x=>x.high-x.low).sort((a,b)=>a-b);
  const unit=ranges[Math.floor(ranges.length/2)]||0;if(!(unit>0))continue;
  const up=high&&high.at<at&&high.time!==brokenHigh&&b.close>high.price+unit*.05;
  const down=low&&low.at<at&&low.time!==brokenLow&&b.close<low.price-unit*.05;
  if(up||down){
   const side=up?'BUY':'SELL',p=(up?high:low)!;
   events.push({time:b.time,at,price:b.close,level:p.price,side,kind:bias!=='WAIT'&&bias!==side?'CHoCH':'BOS'});
   bias=side;if(up)brokenHigh=p.time;else brokenLow=p.time;
   if(Math.abs(b.close-b.open)>=unit*.5){
    const candidate=bars.slice(Math.max(0,i-5),i).reverse().find(x=>b.time-x.time<=5*ms&&(up?x.close<x.open:x.close>x.open));
    if(candidate)zones.push({frame,kind:'OB',side,low:candidate.low,high:candidate.high,at,touched:false});
   }
  }else{
   if(high&&high.at<at&&b.high>high.price+unit*.05&&b.close<high.price)events.push({time:b.time,at,price:b.high,level:high.price,side:'SELL',kind:'SWEEP'});
   if(low&&low.at<at&&b.low<low.price-unit*.05&&b.close>low.price)events.push({time:b.time,at,price:b.low,level:low.price,side:'BUY',kind:'SWEEP'});
  }
  if(i>=2&&b.time-bars[i-2].time===2*ms){
   const a=bars[i-2],mid=bars[i-1];
   if(mid.close>mid.open&&b.low>a.high+unit*.05)zones.push({frame,kind:'FVG',side:'BUY',low:a.high,high:b.low,at,touched:false});
   if(mid.close<mid.open&&b.high<a.low-unit*.05)zones.push({frame,kind:'FVG',side:'SELL',low:b.high,high:a.low,at,touched:false});
  }
 }
 const active=zones.flatMap(z=>{
  const after=bars.filter(b=>b.time>=z.at);
  const invalid=after.some(b=>z.kind==='FVG'?(z.side==='BUY'?b.low<=z.low:b.high>=z.high):(z.side==='BUY'?b.close<z.low:b.close>z.high));
  return invalid?[]:[{...z,touched:after.some(b=>b.low<=z.high&&b.high>=z.low)}];
 });
 return {bias,pivots,events,zones:active};
}
export function analyzeIctH4(raw:unknown,now:number){
 const hours=closedIctHours(raw,now),h4=aggregateIctHours(hours,4,now),d1=aggregateIctHours(hours,24,now);
 const last=h4.at(-1),price=last?.close??null;
 const external=scan(h4,'H4',4*H),internal=scan(hours,'H1',H),daily=scan(d1,'D1',24*H);
 const ready=h4.length>=12&&!!last&&now-last.time-4*H<=8*H;
 const pivots=external.pivots,hi=pivots.filter(p=>p.kind==='HIGH'),lo=pivots.filter(p=>p.kind==='LOW');
 const recent=h4.slice(-14),ranges=recent.map(b=>b.high-b.low).sort((a,b)=>a-b),atr=ranges[Math.floor(ranges.length/2)]||0;
 const equal=(ps:Pivot[],label:string):Level[]=>ps.slice(1).flatMap((p,i)=>Math.abs(p.price-ps[i].price)<=atr*.12?[{price:(p.price+ps[i].price)/2,label}]:[]);
 const levels:Level[]=[...hi.map(p=>({price:p.price,label:'BSL'})),...lo.map(p=>({price:p.price,label:'SSL'})),...equal(hi,'EQH / BSL'),...equal(lo,'EQL / SSL')];
 // Previous UTC week extremes require all seven complete UTC days; do not
 // present a partial week as PWH/PWL. Session-aware gold weeks need a separate feed.
 const day=new Date(now).getUTCDay(),week=Math.floor(now/(24*H))*24*H-((day+6)%7)*24*H;
 const priorWeek=d1.filter(b=>b.time>=week-7*24*H&&b.time<week);
 if(priorWeek.length===7){levels.push({price:Math.max(...priorWeek.map(b=>b.high)),label:'PWH / BSL'},{price:Math.min(...priorWeek.map(b=>b.low)),label:'PWL / SSL'});}
 const bias=ready?external.bias:'WAIT',internalBias=ready?internal.bias:'WAIT';
 const lastHigh=hi.at(-1),lastLow=lo.at(-1);
 const structuralExtremes=bias==='SELL'&&lastHigh&&lastLow?[{price:lastHigh.price,label:'Strong H?'},{price:lastLow.price,label:'Weak L?'}]:bias==='BUY'&&lastHigh&&lastLow?[{price:lastLow.price,label:'Strong L?'},{price:lastHigh.price,label:'Weak H?'}]:[];
 // Last confirmed impulse, correctly oriented for retracement of that leg.
 let fib:null|{low:number;high:number;f618:number;f705:number;f786:number}=null;
 const end=bias==='SELL'?lo.at(-1):bias==='BUY'?hi.at(-1):undefined;
 const start=end?(bias==='SELL'?hi:lo).filter(p=>p.time<end.time).at(-1):undefined;
 if(start&&end&&((bias==='SELL'&&start.price>end.price)||(bias==='BUY'&&start.price<end.price))){
  const range=Math.abs(end.price-start.price),f=(r:number)=>bias==='SELL'?end.price+range*r:end.price-range*r;
  fib={low:Math.min(start.price,end.price),high:Math.max(start.price,end.price),f618:f(.618),f705:f(.705),f786:f(.786)};
 }
 const zones=[...external.zones,...daily.zones,...internal.zones].filter(z=>price!==null&&Math.max(z.low-price,price-z.high,0)<=atr*7)
 .sort((a,b)=>Math.max(a.low-price!,price!-a.high,0)-Math.max(b.low-price!,price!-b.high,0)||b.at-a.at);
 const sideZones=(s:'BUY'|'SELL')=>zones.filter(z=>z.side===s&&(s==='BUY'?z.low<price!:z.high>price!)).slice(0,3);
 const demand=sideZones('BUY'),supply=sideZones('SELL');
 const entry=bias==='SELL'?supply.find(z=>z.high>price!&&z.frame!=='H1'):bias==='BUY'?demand.find(z=>z.low<price!&&z.frame!=='H1'):undefined;
 const opposite=bias==='SELL'?hi.at(-1):lo.at(-1);
 const invalidation=entry&&opposite?(bias==='SELL'?Math.max(entry.high,opposite.price):Math.min(entry.low,opposite.price)):null;
 const targets=entry&&price!==null?levels.filter(x=>bias==='SELL'?x.price<Math.min(price,entry.low):x.price>Math.max(price,entry.high))
 .sort((a,b)=>Math.abs(a.price-price)-Math.abs(b.price-price)).filter((x,i,all)=>!i||Math.abs(x.price-all[i-1].price)>atr*.08).slice(0,3):[];
 const scenario=ready&&entry&&invalidation!==null&&targets.length?{entry,invalidation,targets,confluence:fib!==null&&[fib.f618,fib.f705,fib.f786].some(v=>v>=entry.low&&v<=entry.high),conditional:true as const}:null;
 return {ready,reason:!ready?'تاريخ H4 المكتمل غير كافٍ أو قديم':'شموع H4 مكتملة من H1 بتوقيت UTC؛ المناطق استدلال سعري',h4,d1Count:d1.length,price,bias,internalBias,pivots,events:external.events,internalEvents:internal.events.slice(-3),demand,supply,levels,structuralExtremes,fib,scenario,tradeAuthorized:false as const,asOf:last?last.time+4*H:null};
}
