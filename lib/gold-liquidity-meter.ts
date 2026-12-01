import type {PaxgFlow} from './paxg-flow';
import type {FlowWindow} from './gold-flow-history';
export type GoldLiquidityMeter={state:'BUY'|'SELL'|'BALANCED'|'CONFLICT'|'UNAVAILABLE';
 delta:number|null;strength:number|null;label:string;source:string;ageSeconds:number|null;detail:string;dynamic?:string};
const sources=['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual','OKX XAUUSDT perpetual','Binance PAXG/USDT proxy','Kraken PAXG/USD proxy'];
export const GOLD_LIQUIDITY_SOURCE_COUNT=sources.length;
export const GOLD_LIQUIDITY_SOURCES=Object.freeze([...sources]);
export type GoldVenueRatio={source:string;buyPct:number;sellPct:number;fastBuyPct:number;historyBuyPct:number|null;count:number;at:number;historyAt:number|null;weightPct:number};
/** Finite aggressive execution sample, not net capital inflow, resting
 * orders or global XAUUSD liquidity. A missing or old sample is never 0%. */
export function goldLiquidityMeter(perp:PaxgFlow|null|undefined,token:PaxgFlow|null|undefined,now:number,open:boolean):GoldLiquidityMeter{
 const blank=(label:string):GoldLiquidityMeter=>({state:'UNAVAILABLE',delta:null,strength:null,label,source:'—',ageSeconds:null,detail:'لا توجد عينة تنفيذ حديثة؛ لا يتم افتراض التوازن'});
 if(!open||!Number.isFinite(now))return blank('السوق مغلق');
 const valid=(f:PaxgFlow|null|undefined,allowed:string[])=>Boolean(f&&allowed.includes(f.source||'')&&
   f.side!=='UNAVAILABLE'&&Number.isSafeInteger(f.observedAt)&&Number.isSafeInteger(f.tradeAt)&&
   f.tradeAt>0&&f.tradeAt<=f.observedAt&&f.observedAt<=now&&now-f.observedAt<=12000&&
   now-f.tradeAt<=15000&&Number.isSafeInteger(f.count)&&f.count>=3&&
   Number.isFinite(f.tradeDeltaPct)&&Math.abs(f.tradeDeltaPct!)<=100);
 const f=valid(perp,sources.slice(0,3))?perp!:valid(token,sources.slice(3))?token!:null;
 if(!f)return blank('لا بيانات حية');
 const delta=Math.round(f.tradeDeltaPct!);
 const source=f.source!.startsWith('Bybit')?'Bybit XAU':f.source!.startsWith('OKX')?'OKX XAU':f.source!.startsWith('Kraken')?'Kraken PAXG':
   f.source!.includes('XAUUSDT')?'Binance XAU':'Binance PAXG';
 const conflict=f===perp&&f.crossFlow?.consensus==='CONFLICT'&&
   f.crossFlow.actionable===false&&f.crossFlow.venues.length>=2&&
   new Set(f.crossFlow.venues.map(v=>v.source)).size===f.crossFlow.venues.length&&
   f.crossFlow.venues.every(v=>sources.slice(0,3).includes(v.source)&&Number.isFinite(v.asOf)&&v.asOf<=now&&now-v.asOf<=8000);
 const state=conflict?'CONFLICT':delta>=10?'BUY':delta<=-10?'SELL':'BALANCED';
 const freshDynamics=!conflict&&now-f.tradeAt<=8000&&f.count>=12;
 const absorption=freshDynamics&&Number.isFinite(f.priceChangeBps)?
   f.absorptionWatch==='BUY'&&f.tradeDeltaPct!<=-45&&f.priceChangeBps!>=1?'امتصاص بيع محتمل ↑':
   f.absorptionWatch==='SELL'&&f.tradeDeltaPct!>=45&&f.priceChangeBps!<=-1?'امتصاص شراء محتمل ↓':undefined:undefined;
 const accelerating=freshDynamics&&Number.isFinite(f.shortDeltaPct)&&Number.isFinite(f.priorDeltaPct)&&
   Math.abs(f.shortDeltaPct!)<=100&&Math.abs(f.priorDeltaPct!)<=100?
   f.accelerationSide==='BUY'&&f.shortDeltaPct!>=45&&f.shortDeltaPct!-f.priorDeltaPct!>=25?'تسارع شراء ↑':
   f.accelerationSide==='SELL'&&f.shortDeltaPct!<=-45&&f.priorDeltaPct!-f.shortDeltaPct!>=25?'تسارع بيع ↓':undefined:undefined;
 return {state,delta,strength:Math.abs(delta),
   label:conflict?'تعارض المصادر':state==='BUY'?'ضخ شراء ↑':state==='SELL'?'ضغط بيع ↓':'متوازن',
   source,ageSeconds:Math.floor((now-f.tradeAt)/1000),dynamic:absorption??accelerating,
   detail:'صافي حجم التنفيذ الهجومي ÷ إجمالي الحجم × 100، عينة '+f.count+' تنفيذ حتى 30ث · '+f.source+
     ' · ليس صافي إيداعات أو سحب رؤوس أموال ولا دفتر XAUUSD المباشر'+(conflict?' · النسبة تخص المصدر المعروض فقط':'')};
}

// Equal-normalized venue ratios (not raw contract quantities). Perpetual
// samples receive weight 2, token spot 1. A 60-second deduplicated perpetual
// history can stabilize its own 30-second sample; never smooth across sources.
// Spot markets use the same deduplicated 60-second history when available.
export type GoldPressureWindow={seconds:5|15|30|60;buyPct:number;sellPct:number;count:number;sources:string[];asOf:number};
export type GoldCombinedLiquidity={buyPct:number|null;sellPct:number|null;delta:number|null;
 sources:string[];asOf:number|null;state:'BUY'|'SELL'|'BALANCED'|'CONFLICT'|'UNAVAILABLE';
 strongSide:'BUY'|'SELL'|'WAIT';ageSeconds:number|null;detail:string;actionable:false;
 fastBuyPct?:number;persistentBuyPct?:number;persistentSources?:number;persistentSourceIds?:string[];coverage?:'PARTIAL'|'MULTI';stableSources?:number;sampleCount?:number;historyReady?:boolean;venueRatios?:GoldVenueRatio[];pressureWindows?:GoldPressureWindow[]};
export function combineGoldLiquidity(perp:PaxgFlow|null|undefined,token:PaxgFlow|null|undefined,now:number,open:boolean):GoldCombinedLiquidity{
 const blank:GoldCombinedLiquidity={buyPct:null,sellPct:null,delta:null,sources:[],asOf:null,
   state:'UNAVAILABLE',strongSide:'WAIT',ageSeconds:null,detail:'لا توجد عينات تنفيذ حديثة',actionable:false};
 if(!open||!Number.isFinite(now))return blank;
 const eligible=(f:PaxgFlow,allowed:string[])=>allowed.includes(f.source||'')&&f.side!=='UNAVAILABLE'&&
   Number.isSafeInteger(f.observedAt)&&Number.isSafeInteger(f.tradeAt)&&f.tradeAt>0&&
   f.tradeAt<=f.observedAt&&f.observedAt<=now&&now-f.observedAt<=12000&&now-f.tradeAt<=10000&&
   Number.isInteger(f.count)&&f.count>=3&&Number.isFinite(f.tradeDeltaPct)&&Math.abs(f.tradeDeltaPct!)<=100;
 const rows=new Map<string,{source:string;delta:number;raw:number;weight:number;at:number;count:number;stable:boolean;historyDelta:number|null;historyAt:number|null;windows:FlowWindow[]}>();
 for(const [packet,allowed,weight] of [[perp,sources.slice(0,3),2],[token,sources.slice(3),1]] as const){
   if(!packet)continue;
   for(const f of [...(packet.venueSamples??[]),packet]){
     if(!eligible(f,allowed))continue;
     const source=f.source!,old=rows.get(source);if(old&&old.at>f.tradeAt)continue;
     let d=f.tradeDeltaPct!,stabilized=false,historyDelta:number|null=null;
     const history=[f.executionHistory,packet.crossFlow?.venues.find(v=>v.source===source)]
       .filter(h=>h&&h.source===source&&Number.isFinite(h.asOf)&&h.asOf<=now&&now-h.asOf<=10000&&Math.abs(h.asOf-f.tradeAt)<=5000&&h.count>=20&&h.spanSeconds>=30&&[h.buy60s,h.sell60s].every(v=>Number.isFinite(v)&&v>=0)&&h.buy60s+h.sell60s>0)
       .sort((a,b)=>b!.asOf-a!.asOf)[0];
     if(history&&history.source===source&&Number.isFinite(history.asOf)&&history.asOf<=now&&now-history.asOf<=10000&&
       Math.abs(history.asOf-f.tradeAt)<=5000&&history.count>=20&&history.spanSeconds>=30&&
       [history.buy60s,history.sell60s].every(v=>Number.isFinite(v)&&v>=0)&&history.buy60s+history.sell60s>0){
       const stable=100*(history.buy60s-history.sell60s)/(history.buy60s+history.sell60s);
       d=.20*d+.80*stable;stabilized=true;historyDelta=stable;
     }
     if(old&&old.at===f.tradeAt&&(old.count>f.count||old.stable&&!stabilized||old.stable===stabilized&&old.count>=f.count))continue;
     const windows=[f.executionHistory,packet.crossFlow?.venues.find(v=>v.source===source)].filter(h=>h&&h.source===source&&Array.isArray(h.windows)&&h.asOf<=now&&now-h.asOf<=10000&&Math.abs(h.asOf-f.tradeAt)<=5000).flatMap(h=>h!.windows??[]);
     rows.set(source,{source,delta:d,raw:f.tradeDeltaPct!,weight,at:f.tradeAt,count:f.count,stable:stabilized,historyDelta,historyAt:stabilized?history!.asOf:null,windows});
   }
 }
 const v=[...rows.values()];if(!v.length)return blank;
 // A thin sample of three executions must not swing the meter as much as
 // a populated tape. Cap reliability so one busy exchange cannot dominate.
 const weightOf=(r:typeof v[number])=>r.weight*Math.min(1,r.count/20);
 const total=v.reduce((s,r)=>s+weightOf(r),0);
 const d=v.reduce((s,r)=>s+r.delta*weightOf(r),0)/total;
 const buy=Math.round((100+d)/2),sell=100-buy;
 const rawDelta=v.reduce((s,r)=>s+r.raw*weightOf(r),0)/total;
 const long=v.filter(r=>r.historyDelta!==null);
 const stableSources=long.length;
 const longWeight=long.reduce((s,r)=>s+weightOf(r),0);
 const persistentBuyPct=long.length>=2&&long.some(r=>r.weight===2)&&longWeight>0?Math.round((100+long.reduce((s,r)=>s+r.historyDelta!*weightOf(r),0)/longWeight)/2):undefined;
 const conflict=v.some(r=>r.count>=8&&r.raw>=35)&&v.some(r=>r.count>=8&&r.raw<=-35);
 const recent=v.filter(r=>now-r.at<=8000&&r.count>=8);
 const buyAgree=recent.filter(r=>r.raw>=25),sellAgree=recent.filter(r=>r.raw<=-25);
 // At least two recent independent markets, including a gold perpetual,
 // support a strong direction; a single source is still displayed honestly.
 const strongSide=conflict?'WAIT':d>=35&&rawDelta>=25&&buyAgree.length>=2&&buyAgree.some(r=>r.weight===2)?'BUY':
   d<=-35&&rawDelta<=-25&&sellAgree.length>=2&&sellAgree.some(r=>r.weight===2)?'SELL':'WAIT';
 const asOf=Math.min(...v.map(r=>Math.min(r.at,r.historyAt??r.at)));
 const pressureWindows:GoldPressureWindow[]=([5,15,30,60] as const).flatMap(seconds=>{
   const samples=v.flatMap(r=>{const w=r.windows.filter(w=>w.seconds===seconds&&Number.isSafeInteger(w.sampledAt)&&w.sampledAt<=now&&now-w.sampledAt<=Math.min(8000,seconds*1000)&&Number.isSafeInteger(w.asOf)&&w.asOf>0&&w.asOf<=w.sampledAt&&w.sampledAt-w.asOf<=seconds*1000&&now-w.asOf<=Math.min(10000,seconds*1000)&&Number.isInteger(w.count)&&w.count>=(seconds===5?3:seconds===15?5:8)&&[w.buy,w.sell].every(n=>Number.isFinite(n)&&n>=0)&&Number.isFinite(w.buy+w.sell)&&w.buy+w.sell>0).sort((a,b)=>b.sampledAt-a.sampledAt||b.asOf-a.asOf)[0];return w?[{source:r.source,weight:r.weight*Math.min(1,w.count/20),w}]:[];});
   if(!samples.length)return [];
   const total=samples.reduce((n,r)=>n+r.weight,0),buyPct=Math.round(100*samples.reduce((n,r)=>n+r.weight*r.w.buy/(r.w.buy+r.w.sell),0)/total);
   return [{seconds,buyPct,sellPct:100-buyPct,count:samples.reduce((n,r)=>n+r.w.count,0),sources:samples.map(r=>r.source),asOf:Math.min(...samples.map(r=>r.w.asOf))}];
 });
 const venueRatios:GoldVenueRatio[]=v.map(r=>{const buyPct=Math.round((100+r.delta)/2);return {source:r.source,buyPct,sellPct:100-buyPct,fastBuyPct:Math.round((100+r.raw)/2),historyBuyPct:r.historyDelta===null?null:Math.round((100+r.historyDelta)/2),count:r.count,at:r.at,historyAt:r.historyAt,weightPct:100*weightOf(r)/total};});
 return {buyPct:buy,sellPct:sell,delta:Math.round(d),sources:v.map(r=>r.source),asOf,
   state:conflict?'CONFLICT':d>=10?'BUY':d<=-10?'SELL':'BALANCED',strongSide,
   ageSeconds:Math.floor((now-asOf)/1000),actionable:false,
   fastBuyPct:Math.round((100+rawDelta)/2),persistentBuyPct,persistentSources:long.length,persistentSourceIds:long.map(r=>r.source),coverage:v.length>=2?'MULTI':'PARTIAL',stableSources,
   sampleCount:v.reduce((sum,r)=>sum+r.count,0),historyReady:stableSources===v.length,venueRatios,pressureWindows,
   detail:v.map(r=>r.source+' Δ '+r.raw.toFixed(1)+'%').join(' | ')+
     ' · متوسط نسب التنفيذ (وزن العقود 2 وPAXG 1، مخفّض للعينة الأقل من 20 تنفيذًا؛ 80% سجل 60ث و20% العينة القصيرة عند اكتمال عينة مرصودة كافية) · ليس سيولة XAUUSD العالمية أو تدفق رؤوس الأموال'};
}


/** Evaluate an accepted packet at no earlier than its browser receipt.
 * The React page clock can be one tick behind a just-arrived packet.
 * Never advance the decision clock using an exchange-supplied timestamp. */
export function goldFlowDisplayClock(now:number,...packets:(PaxgFlow|null|undefined)[]){
 return packets.reduce((at,p)=>typeof p?.clientReceivedAt==='number'&&Number.isFinite(p.clientReceivedAt)&&p.clientReceivedAt>=now&&p.clientReceivedAt-now<=2000?Math.max(at,p.clientReceivedAt):at,now);
}
// Display continuity is separate from live trading evidence.
export type GoldLiquidityDisplay=GoldCombinedLiquidity&{displayStatus:'LIVE'|'PARTIAL'|'LAST'|'UNAVAILABLE';liveSources:number};
export function goldLiquidityDisplay(live:GoldCombinedLiquidity,last:GoldCombinedLiquidity|null,now:number,open:boolean):GoldLiquidityDisplay{
 const liveSources=live.sources.length;
 if(open&&liveSources>=2)return {...live,displayStatus:'LIVE',liveSources};
 if(open&&liveSources===1)return {...live,displayStatus:'PARTIAL',liveSources};
 if(last?.asOf!=null&&last.asOf<=now&&last.buyPct!=null)
   return {...last,state:'UNAVAILABLE',strongSide:'WAIT',actionable:false,fastBuyPct:undefined,persistentBuyPct:undefined,persistentSources:0,persistentSourceIds:[],venueRatios:[],pressureWindows:[],
     ageSeconds:Math.floor((now-last.asOf)/1000),displayStatus:'LAST',liveSources:0,
     detail:'آخر عينة محفوظة، ليست بيانات حية ولا تستخدم في القنص · '+last.detail};
 return {...live,buyPct:null,sellPct:null,delta:null,sources:[],asOf:null,state:'UNAVAILABLE',strongSide:'WAIT',ageSeconds:null,fastBuyPct:undefined,persistentBuyPct:undefined,persistentSources:0,persistentSourceIds:[],venueRatios:[],pressureWindows:[],displayStatus:'UNAVAILABLE',liveSources:0};
}
/** Display-only archive: never restore execution evidence or source readiness. */
export function restoreGoldLiquidityDisplay(raw:unknown,now:number):GoldCombinedLiquidity|null{
 if(!raw||typeof raw!=='object')return null;
 const r=raw as Record<string,unknown>,at=r.asOf,buy=r.buyPct;
 if(typeof at!=='number'||!Number.isSafeInteger(at)||at<=0||at>now||
    typeof buy!=='number'||!Number.isFinite(buy)||buy<0||buy>100||r.sellPct!==100-buy)return null;
 return {buyPct:buy,sellPct:100-buy,delta:2*buy-100,sources:[],asOf:at,state:'UNAVAILABLE',
  strongSide:'WAIT',ageSeconds:Math.floor((now-at)/1000),actionable:false,detail:'آخر نسبة محفوظة للعرض فقط'};
}
// Retain independently recent samples across failed polls, with original timestamps.
export function retainGoldVenueSamples(next:PaxgFlow|null,previous:PaxgFlow|null,now:number):PaxgFlow|null{
 const map=new Map<string,PaxgFlow>();
 for(const packet of [previous,next]){
   if(!packet)continue;
   for(const sample of [packet,...(packet.venueSamples??[])]){
     if(!sources.includes(sample.source||'')||sample.side==='UNAVAILABLE'||
       !Number.isInteger(sample.count)||sample.count<3||!Number.isFinite(sample.tradeDeltaPct)||Math.abs(sample.tradeDeltaPct!)>100||
       !Number.isSafeInteger(sample.tradeAt)||sample.tradeAt<=0||sample.tradeAt>now||
       !Number.isSafeInteger(sample.observedAt)||sample.observedAt>now||sample.tradeAt>sample.observedAt||
       now-sample.tradeAt>10000||now-sample.observedAt>12000)continue;
     const key=sample.source!,old=map.get(key);
     if(!old||sample.tradeAt>old.tradeAt||(sample.tradeAt===old.tradeAt&&sample.count>=old.count&&sample.observedAt>=old.observedAt)){
       const histories=[packet.crossFlow?.venues.find(v=>v.source===key),sample.executionHistory,old?.executionHistory];
       const executionHistory=histories.filter(h=>h&&h.source===key&&h.asOf<=now&&now-h.asOf<=10000)
         .sort((a,b)=>b!.asOf-a!.asOf)[0];
       map.set(key,{...sample,executionHistory,venueSamples:undefined,crossFlow:undefined});
     }
   }
 }
 const primary=next?.side!=='UNAVAILABLE'&&next?.source&&map.has(next.source)?map.get(next.source):[...map.values()][0];
 if(!primary)return next??null;
 return {...primary,venueSamples:[...map.values()],crossFlow:next?.crossFlow};
}


export function goldSignalConflict(side:'BUY'|'SELL'|'WAIT',flow:GoldCombinedLiquidity,otherSides:readonly unknown[]){
 if(side==='WAIT')return false;
 const opposite=side==='BUY'?'SELL':'BUY';
 return flow.state==='CONFLICT'||flow.strongSide===opposite||otherSides.includes(opposite);
}
