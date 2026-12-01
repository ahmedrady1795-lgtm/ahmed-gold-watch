/** Read-only short-horizon display. No entry, fill or broker authorization.
 * Never use receipt time as a market timestamp or invent targets. */
type Side='BUY'|'SELL'|'WAIT';
type Bar={time:number;open:number;high:number;low:number;close:number};
const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
export function liveQuoteStatus(a:{asset:'GOLD'|'BTC';now:number;open:boolean;chartSource:unknown;quote:any}){
 const q=a.quote,source=String(q?.source||''),chart=String(a.chartSource||'');
 const goldFamily=(s:string)=>/^(Biquote · MT5 XAUUSD)( WebSocket| candles)?$/.test(s)?'BIQUOTE':
   s==='Deriv · XAUUSD'?'DERIV':/^Exness\/MT5 · XAUUSD[a-z0-9._-]*$/i.test(s)?s.toLowerCase():
   /^Massive · (C:XAUUSD|XAUUSD institutional FX)$/.test(s)?'MASSIVE':
   /^(Twelve Data · XAU\/USD|Twelve Data)$/.test(s)?'TWELVE':null;
 const btcFamily=(s:string)=>/kraken|xbt\/usd/i.test(s)?'KRAKEN':/coinbase/i.test(s)?'COINBASE':null;
 const family=a.asset==='GOLD'?goldFamily:btcFamily;
 const quoteFamily=a.asset==='GOLD'&&source==='Exness/MT5'&&q?.brokerSymbol?goldFamily(source+' · '+q.brokerSymbol):family(source);
 const matched=quoteFamily!==null&&quoteFamily===family(chart);
 const at=valid(q?.sourceTime)?q.sourceTime:null,age=at===null?null:a.now-at;
 const price=valid(q?.price)?q.price:null;
 const ready=Boolean(a.open&&q?.ok===true&&!q?.degraded&&q?.mode!=='analysis_proxy'&&
   (a.asset==='BTC'?(q?.status==null||q.status==='live'):q?.status==='live')&&matched&&
   age!==null&&age>=0&&age<=10000&&price!==null);
 return {ready,price,source,at,ageMs:age,matched,reason:!a.open?'السوق مغلق':!matched?'مصدر السعر لا يطابق الشموع':!ready?'السعر متأخر أو غير موثق':'سعر حديث من نفس مصدر الشموع'};
}
export type ShortSetup={side:Side;entry:number|null;stop:number|null;targets:readonly number[];horizon:1|5;issuedAt:number|null};
export function shortScalpDisplay(a:{now:number;quote:ReturnType<typeof liveQuoteStatus>;setup:ShortSetup|null;bars:unknown;conflict:boolean;spread?:number|null}){
 const no=(reason:string)=>({ready:false as const,reason});
 const s=a.setup,p=a.quote.price;
 if(!a.quote.ready||p===null)return no(a.quote.reason);
 if(a.conflict)return no('تعارض في الاتجاه أو السيولة');
 if(!s||s.side==='WAIT'||!valid(s.entry)||!valid(s.stop)||!valid(s.issuedAt)||s.issuedAt>a.now||a.now-s.issuedAt>5*60000)return no('لا توجد فرصة قصيرة مكتملة الآن');
 const sign=s.side==='BUY'?1:-1,entry=s.entry,stop=s.stop,risk=sign*(entry-stop),ahead=sign*(entry-p);
 const rows=new Map<number,Bar>(),bad=new Set<number>(),ms=s.horizon*60000;
 for(const b of Array.isArray(a.bars)?a.bars:[]){
   if(!b||!Number.isSafeInteger(b.time)||b.time<=0||b.time%ms||b.time+ms>a.now-3000||bad.has(b.time)||
    ![b.open,b.high,b.low,b.close].every(valid)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close))continue;
   const old=rows.get(b.time);
   if(old&&[old.open,old.high,old.low,old.close].some((v,i)=>v!==[b.open,b.high,b.low,b.close][i])){rows.delete(b.time);bad.add(b.time);continue;}rows.set(b.time,b);
 }
 const tail=[...rows.values()].sort((a,b)=>a.time-b.time).slice(-15);
 if(tail.length<15||tail.some((b,i)=>i>0&&b.time-tail[i-1].time!==ms)||a.now-tail[14].time-ms>ms+15000)return no('شموع السكالب غير مكتملة أو متأخرة');
 const atr=tail.slice(1).reduce((sum,b,i)=>sum+Math.max(b.high-b.low,Math.abs(b.high-tail[i].close),Math.abs(b.low-tail[i].close)),0)/14;
 if(!(atr>0)||risk<=0||ahead<=0||ahead>atr*.65||risk>atr*1.75||sign*(p-stop)<=0)return no('السعر بعيد عن التفعيل أو الوقف غير مناسب للسكالب');
 const spread=valid(a.spread)?a.spread:null;
 if(spread!==null&&(risk<spread*2||ahead<spread*.5))return no('السبريد مرتفع بالنسبة للفرصة');
 // M1/M5 watch cues may carry no usable target. Use only
 // swings confirmed before issuance, never a fabricated ATR target.
 const context=[...rows.values()].sort((a,b)=>a.time-b.time).filter(b=>b.time+ms<=s.issuedAt!).slice(-60);
 const structural=context.slice(2,-2).flatMap((b,i)=>{
   const neighbors=context.slice(i,i+5),level=sign===1?b.high:b.low;
   if(neighbors.length!==5||neighbors.some((v,j)=>j>0&&v.time-neighbors[j-1].time!==ms))return [];
   return neighbors.every((x,j)=>j===2||(sign===1?x.high<level:x.low>level))?[level]:[];
 });
 const targets=[...new Set([...s.targets,...structural].filter(valid))].filter(t=>{
   const reward=sign*(t-entry);return reward>=risk*1.25+(spread??0)*2.25&&reward<=atr*2.5;
 }).sort((x,y)=>sign*(x-y)).slice(0,3);
 if(!targets.length)return no('لا هدف قريب مؤهل؛ لا أهداف مصطنعة');
 return {ready:true as const,side:s.side,horizon:s.horizon,entry,stop,targets,rr:sign*(targets[0]-entry)/risk,spread,reason:'تفعيل مشروط قبل الكسر · رصد فقط',tradeAuthorized:false as const};
}
