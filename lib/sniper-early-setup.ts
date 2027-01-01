import type {PaxgFlow} from './paxg-flow';
import type {GoldCombinedLiquidity} from './gold-liquidity-meter';
import type {LocalCandleMl} from './local-candle-ml';
import type {BtcCrossFlow} from './btc-orderflow';
import type {SniperMarketContext} from './sniper-market-context';
import type {LiveOpportunity} from './sniper-live-opportunity';
import type {M5CandleLean} from './sniper-m5-candle-lean';
import type {FlowProfileDecision} from './flow-profile-decision';
import type {LiquidityMagnetView} from './sniper-liquidity-magnets';
import type {LiquidityZone} from './sniper-m15-liquidity';
import type {WatchPriceMap} from './sniper-m15-watch-prices';
type Bar={time:number;open:number;high:number;low:number;close:number};
export type EarlySetup={
 scope:string;side:'BUY'|'SELL';phase:'OBSERVING'|'ARMED'|'TRIGGERED'|'CANCELLED'|'EXPIRED';
 sourceAt:number;armedAt:number;expiresAt:number;trigger:number;invalidation:number;
 crossedAt?:number|null;crossedQuoteAt?:number|null;crossedPrice?:number|null;
 atr:number;priceAt:number;lastPrice:number;lastAt:number;triggeredAt:number|null;
 targets:number[];reason:string;score?:number;setupKind?:'PRESSURE'|'SWEEP'|'COMPRESSION'|'RECLAIM'|'MICRO'|'COIL'|'ZONE'|'PULLBACK'|'PROFILE'|'STRUCTURE';retestAt?:number|null;
 trendSide?:'BUY'|'SELL'|'WAIT';flowAligned?:boolean;localStructureAligned?:boolean;contextNote?:string;
 selectionMargin?:number|null;selectionAgreement?:boolean;selectionConflict?:boolean;
 scout?:boolean; approach?:boolean;
 liveReversalAt?:number;liveReversalSource?:string;
};
/** A confirmed impulse is a description of CLOSED M1 momentum, not a
 * predictive SELL/BUY signal. We use it only to veto stale countertrend
 * preparation, never to fabricate a new trade. */
export function closedM1Impulse(raw:unknown,now:number):'BUY'|'SELL'|'WAIT'{
 if(!Array.isArray(raw))return 'WAIT';
 const candles=raw.filter((b:Bar)=>b&&
   [b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&
   b.time>0&&b.time%60000===0&&b.time+60000<=now&&b.low>0&&
   b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close))
   .sort((a:Bar,b:Bar)=>a.time-b.time).slice(-15) as Bar[];
 if(candles.length<15||candles.some((b,i)=>i>0&&b.time-candles[i-1].time!==60000))
   return 'WAIT';
 if(now-(candles.at(-1)!.time+60000)>90000)return 'WAIT';
 const ranges=candles.slice(1).map((b,i)=>Math.max(
   b.high-b.low,Math.abs(b.high-candles[i].close),Math.abs(b.low-candles[i].close)));
 const atr=ranges.reduce((a,b)=>a+b,0)/ranges.length;
 if(!(atr>0))return 'WAIT';
 const last=candles.at(-1)!,old=candles.at(-4)!;
 const tail=candles.slice(-3);
 const downBodies=tail.filter(b=>b.close<b.open-atr*.12).length;
 const upBodies=tail.filter(b=>b.close>b.open+atr*.12).length;
 const priorFloor=Math.min(...candles.slice(-11,-3).map(b=>b.low));
 const priorCeiling=Math.max(...candles.slice(-11,-3).map(b=>b.high));
 const down=old.close-last.close>=atr*1.25&&downBodies>=2&&
   last.close<priorFloor-atr*.05;
 const up=last.close-old.close>=atr*1.25&&upBodies>=2&&
   last.close>priorCeiling+atr*.05;
 return down&&!up?'SELL':up&&!down?'BUY':'WAIT';
}
// On the first M1 close back inside an established range, arm the rejection
// candle's edge while the live quote is still near the reclaimed boundary.
function firstReclaim(bars:Bar[],price:number,atr:number){
 const last=bars[bars.length-1];
 const prior=bars.slice(-13,-1);
 const floor=Math.min(...prior.map(b=>b.low));
 const ceiling=Math.max(...prior.map(b=>b.high));
 const buy=last.low<floor-atr*.05&&last.close>floor&&last.close>last.open;
 const sell=last.high>ceiling+atr*.05&&last.close<ceiling&&last.close<last.open;
 if(buy===sell||last.high>ceiling&&last.low<floor)return null;
 const sign=buy?1:-1;
 const edge=buy?floor:ceiling;
 const progress=sign*(price-edge);
 if(progress<0||progress>atr*.25||sign*(last.close-edge)>atr*.25)return null;
 return {side:buy?'BUY' as const:'SELL' as const,
   trigger:buy?last.high+atr*.04:last.low-atr*.04,
   invalidation:buy?last.low-atr*.08:last.high+atr*.08};
}
/** Same-venue tape reversal is a hypothesis; only chart-feed quotes define
 * XAU price levels. Never copy perpetual prices into broker coordinates. */
export function liveGoldReversal(input:{now:number;price:number;quoteAt?:number|null;
 previousQuote?:{at:number;price:number}|null;bars:unknown;perp?:PaxgFlow|null}){
 const {now,price,quoteAt,previousQuote:prev,perp}=input;
 if(!Number.isFinite(now)||!Number.isFinite(price)||price<=0||!prev||
   !Number.isFinite(prev.at)||!Number.isFinite(prev.price)||prev.price<=0||
   quoteAt==null||!Number.isSafeInteger(quoteAt)||quoteAt>now||now-quoteAt>6000||
   prev.at>=quoteAt||quoteAt-prev.at>10000||!perp||perp.crossFlow?.consensus==='CONFLICT')return null;
 const valid=(b:Bar)=>b&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&
   b.time>0&&b.time%60000===0&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
 const raw=(Array.isArray(input.bars)?input.bars:[]).filter(valid) as Bar[];
 const bars=raw.filter(b=>b.time+60000<=now).sort((a,b)=>a.time-b.time).slice(-18);
 if(bars.length!==18||bars.some((b,i)=>i>0&&b.time-bars[i-1].time!==60000))return null;
 const sourceAt=bars.at(-1)!.time+60000;
 if(now-sourceAt>=60000||prev.at<sourceAt)return null;
 const tr=bars.slice(1).map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-bars[i].close),Math.abs(b.low-bars[i].close)));
 const atr=tr.slice(-14).reduce((a,b)=>a+b,0)/14;
 if(!(atr>0)||atr>price*.04)return null;
 const names=['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual'];
 const samples=new Map<string,PaxgFlow>();
 for(const f of [perp,...(perp.venueSamples??[])]){
   if(!names.includes(f.source||'')||f.side==='UNAVAILABLE'||!Number.isSafeInteger(f.tradeAt)||
     !Number.isSafeInteger(f.observedAt)||f.tradeAt<=0||f.tradeAt>f.observedAt||f.observedAt>now||
     now-f.tradeAt>8000||now-f.observedAt>10000||!Number.isInteger(f.count)||f.count<12||
     !Number.isFinite(f.tradeDeltaPct)||Math.abs(f.tradeDeltaPct!)>100)continue;
   const old=samples.get(f.source!);
   if(!old||f.tradeAt>old.tradeAt)samples.set(f.source!,f);
 }
 const evidence:{side:'BUY'|'SELL';source:string;at:number;kind:string}[]=[];
 for(const f of samples.values()){
   const short=f.shortDeltaPct,prior=f.priorDeltaPct,change=f.priceChangeBps;
   const flip=Number.isFinite(short)&&Number.isFinite(prior)&&Math.abs(short!)<=100&&Math.abs(prior!)<=100?
     short!>=35&&prior!<=-20&&short!-prior!>=65?'BUY':
     short!<=-35&&prior!>=20&&prior!-short!>=65?'SELL':null:null;
   const absorb=Number.isFinite(change)?
     f.absorptionWatch==='BUY'&&f.tradeDeltaPct!<=-45&&change!>=1?'BUY':
     f.absorptionWatch==='SELL'&&f.tradeDeltaPct!>=45&&change!<=-1?'SELL':null:null;
   const depth=perp.crossFlow?.preparation?.find(v=>v.source===f.source&&v.actionable===false&&
     Number.isSafeInteger(v.asOf)&&v.asOf<=now&&now-v.asOf<=5000&&Math.abs(v.asOf-f.tradeAt)<=8000&&
     v.samples>=3&&v.spanMs>=6000&&v.spanMs<=18000&&Number.isFinite(v.deltaPct)&&Math.abs(v.deltaPct)<=100&&
     Number.isFinite(v.priceChangeBps)&&Math.abs(v.priceChangeBps)<=3&&
     (v.side==='BUY'?v.deltaPct<=-40&&v.priceChangeBps>=-.6:v.side==='SELL'&&v.deltaPct>=40&&v.priceChangeBps<=.6));
   const side=absorb??flip??depth?.side;
   if(!side||[absorb,flip,depth?.side].some(v=>v&&v!==side))continue;
   evidence.push({side,source:f.source!,at:f.tradeAt,kind:absorb?'امتصاص':flip?'انعكاس دلتا التنفيذ':'تجدد عمق'});
 }
 if(!evidence.length||evidence.some(e=>e.side!==evidence[0].side))return null;
 const e=evidence[0],buy=e.side==='BUY',sign=buy?1:-1;
 // A second venue with clearly opposing fresh short tape invalidates the hypothesis.
 if([...samples.values()].some(f=>!evidence.some(x=>x.source===f.source)&&
   Number.isFinite(f.shortDeltaPct)&&sign*f.shortDeltaPct!<=-45))return null;
 const tail=bars.slice(-4),edge=buy?Math.min(...tail.map(b=>b.low)):Math.max(...tail.map(b=>b.high));
 const approach=sign*(tail.at(-1)!.close-tail[0].open);
 const advance=sign*(price-prev.price);
 // Opposing move into a local extreme, followed by a real price response.
 if(approach> -atr*.18||sign*(prev.price-edge)<-atr*.35||sign*(prev.price-edge)>atr*.30||
    sign*(price-edge)<atr*.035||sign*(price-edge)>atr*.55||advance<atr*.035||advance>atr*.30)return null;
 const active=raw.filter(b=>b.time===sourceAt);
 const trigger=buy?Math.max(price,prev.price,...active.map(b=>b.high))+atr*.06:
   Math.min(price,prev.price,...active.map(b=>b.low))-atr*.06;
 const invalidation=buy?Math.min(edge,prev.price,...active.map(b=>b.low))-atr*.08:
   Math.max(edge,prev.price,...active.map(b=>b.high))+atr*.08;
 const room=sign*(trigger-price),risk=sign*(price-invalidation);
 if(room<=0||room>atr*.4||risk<=0||risk>atr*1.1)return null;
 return {side:e.side,trigger,invalidation,atr,sourceAt,evidenceAt:Math.max(...evidence.map(v=>v.at)),
   source:evidence.map(v=>v.source).join(' / '),kind:e.kind};
}

// Only sampled prices from this feed and minute. Never treat these as a closed bar.
export type ScoutRange={firstAt:number;count:number;time:number;low:number;high:number;at:number;price:number};
export function scoutRange(prev:ScoutRange|null,at:number,price:number,now:number):ScoutRange|null{
 if(![at,price,now].every(Number.isFinite)||price<=0||at<=0||at>now||now-at>10000)return null;
 const time=Math.floor(at/60000)*60000;
 if(time!==Math.floor(now/60000)*60000)return null;
 if(!prev||prev.time!==time)return {firstAt:at,count:1,time,low:price,high:price,at,price};
 if(prev.at>at||prev.at===at&&prev.price!==price)return null;
 if(prev.at===at)return prev;
 return {firstAt:prev.firstAt,count:prev.count+1,time,low:Math.min(prev.low,price),high:Math.max(prev.high,price),at,price};
}

/** Session-only arming: reloading cannot invent an earlier observation. */
export function advanceEarlySetup(input:{prior:EarlySetup|null;scope:string;now:number;
 proxy?:PaxgFlow|null;goldPerp?:PaxgFlow|null;localMl?:LocalCandleMl|null;btcCross?:BtcCrossFlow|null;goldCombined?:GoldCombinedLiquidity|null;previousQuote?:{at:number;price:number}|null;
 scout?:{range:ScoutRange|null;spread:number|null};
 price:number|null;quoteAt?:number|null;ready:boolean;bars:unknown;opportunity:LiveOpportunity;lean:M5CandleLean;
 flow?:FlowProfileDecision|null;
 shortTape?:{side:'BUY'|'SELL';trigger:number;invalidation:number;asOf:number;source:string;deltaPct:number}|null;
 liquidity?:LiquidityMagnetView|null;
 zones?:readonly LiquidityZone[];watch?:WatchPriceMap|null;marketContext?:SniperMarketContext|null;
 m1Side?:'BUY'|'SELL'|'WAIT';m15Side?:'BUY'|'SELL'|'WAIT'}):EarlySetup|null{
 const {now,price}=input;
 let prior=input.prior?.scope===input.scope?input.prior:null;
 if(!Number.isFinite(now)||price==null||!Number.isFinite(price)||price<=0)return null;
 if(prior&&now<prior.lastAt)return null;
 const scout=input.scout,range=scout?.range,spread=scout?.spread??0;
 const usable=!scout||Boolean(range&&range.price===price&&range.at===input.quoteAt&&
   range.at<=now&&now-range.at<=10000&&range.time===Math.floor(now/60000)*60000&&
   range.high>=price&&range.low<=price&&range.low>0&&Number.isFinite(spread)&&spread>=0);
 // The first screen refresh after a minute boundary can still carry the
 // previous quote. Don't cancel a valid arm or count that quote as a test.
 if(input.ready&&scout&&!range&&prior&&input.quoteAt!=null&&input.quoteAt<=now&&
    now-input.quoteAt<=10000&&Math.floor(input.quoteAt/60000)<Math.floor(now/60000)&&
    now<prior.expiresAt)return prior;
 if(!input.ready||!usable)return prior?(prior.phase==='CANCELLED'?prior:{...prior,phase:'CANCELLED',lastAt:now,reason:'البيانات غير حديثة؛ الإعداد ملغي'}):null;
 // Count flow/profile ONLY if it was observed on the matching venue before this
 // decision, with a fresh real timestamp. Unavailable DOM is never agreement.
 const knownZones=(input.zones??[]).filter(z=>z.confirmedAt!=null&&z.confirmedAt<=now&&
   z.low>0&&z.high>=z.low&&!z.source.includes('فجوة')&&
   ['SUPPLY','DEMAND','REBOUND_UP','REBOUND_DOWN'].includes(z.kind));
 const demand=(z:LiquidityZone)=>z.kind==='DEMAND'||z.kind==='REBOUND_UP';
 const insideOpposition=(z:LiquidityZone,buy:boolean,level:number)=>
   demand(z)!==buy&&level>=z.low&&level<=z.high;
 const flow=input.flow;
 const hasFlow=Boolean(flow?.ready&&flow.side!=='WAIT'&&
   Number.isFinite(flow.asOf)&&Number.isFinite(flow.observedAt)&&
   flow.asOf!<=now&&flow.observedAt!<=now&&
   now-flow.asOf!<=15000&&now-flow.observedAt!<=15000);
 const flowSide=hasFlow?flow!.side:'WAIT';
 // M15 liquidity is a CLOSED-CANDLE swing/sweep proxy, not actual resting orders.
 const liq=input.liquidity;
 const liveSweep=Boolean(liq?.ready&&liq.sourceAt!=null&&
   liq.sourceAt<=now&&now-liq.sourceAt<=600000);
 const sweptSide=liveSweep&&liq?.sweep==='HIGH_RECLAIMED_DOWN'?'SELL':
   liveSweep&&liq?.sweep==='LOW_RECLAIMED_UP'?'BUY':'WAIT';
 // An independent, recent M1 closed-candle displacement invalidates
 // a counter-direction WATCH immediately. This avoids stale BUY banners through
 // a fast support breakdown while retaining continuous M5 direction monitoring.
 const closedImpulse=closedM1Impulse(input.bars,now);
 // A live, independently timestamped reversal can supersede a stale opposing
 // untriggered preparation during the SAME minute. Keep confirmed trades and
 // prior historical markers untouched. No single proxy earns broker-flow credit.
 const reversal=input.scope.startsWith('GOLD:')?liveGoldReversal({now,price,quoteAt:input.quoteAt,
   previousQuote:input.previousQuote,bars:input.bars,perp:input.goldPerp??input.proxy}):null;
 if(reversal&&(!scout||range&&spread<=reversal.atr*.25&&
    (reversal.side==='BUY'?range.high<reversal.trigger&&range.low>reversal.invalidation:
      range.low>reversal.trigger&&range.high<reversal.invalidation))&&prior?.phase!=='TRIGGERED'&&
   !(prior?.phase==='ARMED'&&prior.side===reversal.side)&&
   !(prior?.liveReversalAt!=null&&prior.sourceAt>=reversal.sourceAt)&&
   (flowSide==='WAIT'||flowSide===reversal.side)&&
   (sweptSide==='WAIT'||sweptSide===reversal.side)&&
   !knownZones.some(z=>insideOpposition(z,reversal.side==='BUY',reversal.trigger))){
   const buy=reversal.side==='BUY',sign=buy?1:-1;
   const levels=(Array.isArray(input.bars)?input.bars:[]).filter((b:Bar)=>b&&
     Number.isFinite(b.time)&&b.time+60000<=now&&Number.isFinite(b.high)&&Number.isFinite(b.low))
     .slice(-18).map((b:Bar)=>buy?b.high:b.low);
   const watch=input.watch;
   if(watch?.ready&&watch.asOf!=null&&watch.asOf<=now&&now-watch.asOf<=3600000)
     levels.push(...(buy?watch.upper:watch.lower).map(l=>l.price));
   levels.push(...knownZones.filter(z=>demand(z)!==buy).map(z=>buy?z.low:z.high));
   const targets=levels.filter(t=>Number.isFinite(t)&&sign*(t-reversal.trigger)>0)
     .sort((a,b)=>sign*(a-b)).filter((v,i,a)=>i===0||Math.abs(v-a[i-1])>=reversal.atr*.1).slice(0,3);
   return {scope:input.scope,side:reversal.side,phase:'ARMED',sourceAt:reversal.sourceAt,
     armedAt:now,expiresAt:now+45000,trigger:reversal.trigger,invalidation:reversal.invalidation,
     atr:reversal.atr,priceAt:price,lastPrice:price,lastAt:now,triggeredAt:null,targets,
     score:4,setupKind:'RECLAIM',trendSide:input.m15Side??'WAIT',flowAligned:flowSide===reversal.side,
     localStructureAligned:false,liveReversalAt:reversal.evidenceAt,liveReversalSource:reversal.source,
     reason:'ترقب انعكاس حي: '+reversal.kind+' في '+reversal.source+
       ' + استجابة سعر الذهب قرب طرف M1؛ عينة عقود بديلة، ليست تدفق وسيط أو إشارة مؤكدة'};
 }
 if(prior&&(prior.phase==='ARMED'||prior.phase==='OBSERVING')&&
   closedImpulse!=='WAIT'&&closedImpulse!==prior.side&&
   (prior.liveReversalAt==null||now>=prior.sourceAt+60000))
   return {...prior,phase:'CANCELLED',lastAt:now,lastPrice:price,
     reason:'إلغاء الترصد: موجة '+(closedImpulse==='SELL'?'هبوط':'صعود')+
       ' مؤكدة من M1 المغلق ضد الإعداد؛ ليس تنبؤ دخول'};
 // Two NEW completed M1 candles against an untriggered setup invalidate
 // its original pre-break thesis. This is local, causal cancellation, not a
 // stricter general filter: subsequent fresh setup candidates still get scored.
 // A countertrend bounce is NOT converted into an opposing trade signal.
 if(prior?.phase==='ARMED'&&prior.crossedAt==null){
   const recent=(Array.isArray(input.bars)?input.bars:[]).filter((b:Bar)=>
     b&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&
     b.time%60000===0&&b.time>=prior!.sourceAt&&
     b.time+60000<=now&&b.low>0&&
     b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close))
     .sort((a:Bar,b:Bar)=>a.time-b.time).slice(-2) as Bar[];
   if(recent.length===2&&recent[1].time-recent[0].time===60000&&
      now-(recent[1].time+60000)<=90000){
     const against=prior.side==='SELL'?
       recent.every(b=>b.close-b.open>=prior!.atr*.16)&&
         recent[1].close>=recent[0].high-prior.atr*.04&&
         recent[1].close-prior.priceAt>=prior.atr*.38:
       recent.every(b=>b.open-b.close>=prior!.atr*.16)&&
         recent[1].close<=recent[0].low+prior.atr*.04&&
         prior.priceAt-recent[1].close>=prior.atr*.38;
     if(against)return {...prior,phase:'CANCELLED',lastAt:now,
       lastPrice:price,reason:'إلغاء الترصد: إغلاقا M1 ضد مستوى الإعداد قبل التفعيل'};
   }
 }
 // A historical support/resistance approach is a ZONE OBSERVATION,
 // not a BUY/SELL setup. It cannot be triggered by a quote crossing its
 // exploratory line. Later, separate closed-M1 reclaim/pressure evidence can
 // arm a new setup; never retrospectively promote the old observation.
 if(prior?.phase==='OBSERVING'){
   const breached=prior.side==='BUY'?price<=prior.invalidation:
     price>=prior.invalidation;
   const departed=prior.side==='BUY'?price>=prior.trigger:
     price<=prior.trigger;
   const expired=now>=prior.expiresAt;
   const gap=now-prior.lastAt>15000;
   if(breached||departed||expired||gap)return {...prior,
     phase:breached||gap?'CANCELLED':'EXPIRED',lastAt:now,lastPrice:price,
     reason:breached?'السعر اخترق منطقة المراقبة ضد الانعكاس':
       departed?'غادر السعر نطاق المراقبة؛ لم تُرصد تهيئة انعكاس مؤهلة':
       expired?'انتهت مراقبة المنطقة دون تهيئة مؤهلة':
       'انقطعت متابعة السعر؛ انتهت مراقبة المنطقة'};
 }
 if((prior?.phase==='ARMED'||prior?.phase==='TRIGGERED')&&
   ((flowSide!=='WAIT'&&flowSide!==prior.side)||
    (sweptSide!=='WAIT'&&sweptSide!==prior.side)))
   return {...prior,phase:'CANCELLED',lastAt:now,
     reason:flowSide!=='WAIT'&&flowSide!==prior.side?
       'تدفق المصدر والبروفايل يعارضان الإعداد المبكر':
       'سحب سيولة M15 مغلق يعارض الإعداد المبكر'};
 if(prior?.phase==='ARMED'&&input.m1Side&&input.m1Side!=='WAIT'&&
   input.m15Side===input.m1Side&&input.m1Side!==prior.side&&
   flowSide!==prior.side&&sweptSide!==prior.side){
   const newer=(Array.isArray(input.bars)?input.bars:[]).some((b:Bar)=>
     b&&Number.isFinite(b.time)&&b.time%60000===0&&
     b.time+60000>prior!.sourceAt&&b.time+60000<=now);
   if(newer)return {...prior,phase:'CANCELLED',lastAt:now,lastPrice:price,
     reason:'تغير اتجاه M1 وM15 بعد الإعداد؛ إلغاء الترصد المعاكس وإعادة التقييم'};
 }
 if(prior&&(prior.phase==='ARMED'||prior.phase==='TRIGGERED')){
   const invalid=prior.side==='BUY'?price<=prior.invalidation:price>=prior.invalidation;
   // A recent activated breakout returning through its frozen level is a
   // FAILED BREAK, even if the much farther structural stop remains untouched.
   // Keep the historical BREAK marker for forward audit, never erase it.
   const rejected=prior.phase==='TRIGGERED'&&prior.triggeredAt!=null&&
     (prior.side==='BUY'?price<prior.trigger-prior.atr*.12:
       price>prior.trigger+prior.atr*.12);
   if(rejected)return {...prior,phase:'CANCELLED',lastAt:now,lastPrice:price,
     reason:'فشل اختراق '+(prior.side==='BUY'?'شراء':'بيع')+
       '؛ السعر عاد عبر مستوى التفعيل بعد الإشارة'};
   const objectiveReached=prior.phase==='TRIGGERED'&&prior.targets.length>0&&
     (prior.side==='BUY'?price>=prior.targets[0]:price<=prior.targets[0]);
   if(objectiveReached)return {...prior,phase:'EXPIRED',lastAt:now,lastPrice:price,
     reason:'السعر وصل أول مستوى مرصود؛ الإشارة السابقة انتهت وسجلها محفوظ'};
   const expired=now>=prior.expiresAt;
   const gap=now-prior.lastAt>15000;
   if(invalid||expired||gap)return {...prior,phase:expired?'EXPIRED':'CANCELLED',lastAt:now,
     reason:invalid?'كسر مستوى الإبطال':expired?'انتهت صلاحية الإعداد':'انقطعت متابعة السعر؛ لا تفعيل بأثر رجعي'};
   if(prior.phase==='TRIGGERED')return prior.lastPrice===price&&prior.lastAt===now?prior:
     {...prior,lastPrice:price,lastAt:now};
   const crossed=prior.side==='BUY'?price>=prior.trigger:price<=prior.trigger;
   if(crossed){
     if(knownZones.some(z=>insideOpposition(z,prior!.side==='BUY',prior!.trigger)||
       insideOpposition(z,prior!.side==='BUY',price)))return {...prior,phase:'CANCELLED',
       lastPrice:price,lastAt:now,reason:'سعر التفعيل داخل منطقة عرض أو طلب معاكسة مؤكدة'};
     if(scout&&(spread>prior.atr*.25||prior.targets.length>0&&
       Math.abs(prior.targets[0]-prior.trigger)<spread))return {...prior,phase:'CANCELLED',lastAt:now,
       lastPrice:price,reason:'اتسع السبريد وقت الكسر؛ التفعيل ملغي'};
     const extension=Math.abs(price-prior.trigger);
     if(extension>prior.atr*.35)return {...prior,phase:'CANCELLED',lastAt:now,
       lastPrice:price,reason:'السعر تجاوز منطقة التفعيل؛ لا نطارد الموجة'};
     const quoteAt=input.quoteAt;
     if(quoteAt==null||!Number.isFinite(quoteAt)||quoteAt>now||quoteAt<prior.armedAt||now-quoteAt>15000)
       return {...prior,lastPrice:price,lastAt:now,
         reason:'عبور سعري دون توقيت عرض حديث؛ لا تأكيد من ساعة الشاشة'};
     if(prior.crossedAt==null)return {...prior,crossedAt:now,
       crossedQuoteAt:quoteAt,crossedPrice:price,lastPrice:price,lastAt:now,
       reason:'اختبار عبور مستوى '+(prior.side==='BUY'?'الشراء':'البيع')+
         '؛ لم تثبت متابعة السعر بعد'};
     // Two distinct fresh observations separated by >= 2.5s, not a one-tick wick.
     // Confirmation records the LATER observed price/time, never backdates it.
     const firstQuoteAt=prior.crossedQuoteAt??prior.crossedAt;
     if(scout&&(quoteAt-firstQuoteAt>15000||now-prior.crossedAt>15000))return {...prior,phase:'CANCELLED',lastAt:now,
       lastPrice:price,reason:'انتهت مهلة ثبات الكسر على تحديثين حديثين'};
     const laterQuote=quoteAt-firstQuoteAt>=2500;
     const heldFirstPrice=prior.crossedPrice!=null&&
       (prior.side==='BUY'?price>=prior.crossedPrice:price<=prior.crossedPrice);
     if(now-prior.crossedAt<2500||!laterQuote||!heldFirstPrice||
       extension<prior.atr*.04)return {...prior,lastPrice:price,lastAt:now};
     return {...prior,phase:'TRIGGERED',triggeredAt:now,priceAt:price,lastPrice:price,lastAt:now,
       trendSide:input.m15Side??'WAIT',flowAligned:flowSide===prior.side,
       reason:prior.retestAt!=null?
         'تفعيل بعد إعادة اختبار وعبور جديد على عرضين حديثين':
         'تفعيل بعد عبور حي مستمر ومراقب لمستوى إعداد سابق'};
   }
   if(prior.crossedAt!=null){
     const reversal=prior.side==='BUY'?price<prior.trigger-prior.atr*.08:
       price>prior.trigger+prior.atr*.08;
     if(reversal)return {...prior,phase:'CANCELLED',lastAt:now,lastPrice:price,
       reason:'فشل اختبار الاختراق؛ عودة السعر تحت/فوق مستوى التفعيل قبل التأكيد'};
     // A near-level pullback is only a RETEST OBSERVATION: it must cross again
     // on two fresh quotes to become an actual confirmed signal.
     return {...prior,crossedAt:null,crossedQuoteAt:null,crossedPrice:null,
       retestAt:now,lastPrice:price,lastAt:now,
       reason:'إعادة اختبار قريبة من مستوى الكسر؛ انتظار عبور جديد'};
   }
   return prior.lastPrice===price&&prior.lastAt===now?prior:{...prior,lastPrice:price,lastAt:now};
 }
 // New closed evidence may arm a new setup immediately. The same source
 // candle cannot repeatedly re-arm a failed setup on every quote.
 const rows=(Array.isArray(input.bars)?input.bars:[]).filter((b:Bar)=>b&&
   [b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.time>0&&
   b.time%60000===0&&b.time+60000<=now&&b.low>0&&
   b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close));
 const bars=[...new Map<number,Bar>(rows.map((b:Bar)=>[b.time,b])).values()]
   .sort((a,b)=>a.time-b.time).slice(-18);
 if(bars.length<18||bars.some((b,i)=>i>0&&b.time-bars[i-1].time!==60000))return prior;
 const last=bars.at(-1)!,sourceAt=last.time+60000;
 const observingSameBar=prior?.phase==='OBSERVING'&&sourceAt===prior.sourceAt;
 if(now-sourceAt>90000||prior&&sourceAt<=prior.sourceAt&&!observingSameBar)return prior;
 const ranges=bars.slice(1).map((b,i)=>Math.max(b.high-b.low,
   Math.abs(b.high-bars[i].close),Math.abs(b.low-bars[i].close)));
 const atr=ranges.slice(-14).reduce((a,b)=>a+b,0)/14;
 if(!(atr>0)||atr>price*.04)return prior;
 const ctx=input.marketContext;
 const contextFresh=Boolean(ctx&&Number.isFinite(ctx.asOf)&&ctx.asOf<=now&&now-ctx.asOf<=180000);
 if(scout&&(range?.time!==sourceAt||spread>atr*.25))return prior;
 const op=input.opportunity;
 let side:'BUY'|'SELL'|null=null,trigger=0,invalidation=0;
 let setupKind:EarlySetup['setupKind']='PRESSURE';
 let reason='';
 // Collect alternative, independently observable preparations from the SAME
 // closed-M1 snapshot. The first matching detector is no longer the winner.
 // No price beyond now, hindsight outcomes, or synthetic Order Flow is used.
 type Candidate={side:'BUY'|'SELL';setupKind:NonNullable<EarlySetup['setupKind']>;
   trigger:number;invalidation:number;reason:string};
 const candidates:Candidate[]=[];
 // A separate, already-validated short trade tape (same market as the chart)
 // can compete alongside closed-M1 structures. Require its original exchange
 // timestamp, true venue identity, and frozen, still-unbroken levels.
 const tape=input.shortTape;
 const scopeVenue=/kraken/i.test(input.scope)?'KRAKEN':
   /coinbase/i.test(input.scope)?'COINBASE':null;
 const tapeVenue=/kraken/i.test(String(tape?.source||''))?'KRAKEN':
   /coinbase/i.test(String(tape?.source||''))?'COINBASE':null;
 const freshTape=Boolean(input.scope.startsWith('BTC:')&&scopeVenue!=null&&
   scopeVenue===tapeVenue&&tape&&Number.isSafeInteger(tape.asOf)&&
   tape.asOf>0&&tape.asOf<=now&&now-tape.asOf<=10000&&
   Number.isFinite(tape.deltaPct)&&Math.abs(tape.deltaPct)>=28&&
   (tape.side==='BUY'?tape.deltaPct>0:tape.side==='SELL'?tape.deltaPct<0:false)&&
   Number.isFinite(tape.trigger)&&Number.isFinite(tape.invalidation)&&
   (tape.side==='BUY'?tape.trigger>price&&tape.invalidation<price:
     tape!.side==='SELL'&&tape.trigger<price&&tape.invalidation>price));
 if(freshTape&&tape){
   candidates.push({side:tape.side,setupKind:'PRESSURE',
     trigger:tape.trigger,invalidation:tape.invalidation,
     reason:'ضغط تنفيذ منفذ من '+tape.source+
       ' خلال 10 ثوانٍ قبل المستوى التالي · بيانات جزئية وليست ضمانًا'});
 }
 const collect=()=>{
   if(side&&Number.isFinite(trigger)&&Number.isFinite(invalidation))
     candidates.push({side,trigger,invalidation,setupKind:setupKind!,reason});
   side=null;trigger=0;invalidation=0;reason='';setupKind='PRESSURE';
 };
 // Trend pullback: a completed impulse, followed by two contracting candles
 // against it, holding the impulse origin. Arm the LOCAL resumption edge,
 // before it breaks, rather than waiting for the entire old swing to break.
 // A neutral M15 or temporarily absent executed tape does not veto a
 // causal, CLOSED-M1 trend. A separate two-bar counter-move, unbroken nearby
 // trigger and the existing risk/target gates still have to qualify.
 // An actually opposing M15 or same-venue flow always takes precedence.
 const lead=bars.slice(-10,-2);
 const leadNet=lead.at(-1)!.close-lead[0].open;
 const leadUp=lead.filter(b=>b.close>b.open+atr*.10).length;
 const leadDown=lead.filter(b=>b.open>b.close+atr*.10).length;
 const localTrend:'BUY'|'SELL'|'WAIT'=leadNet>=atr*1.05&&leadUp>=4&&leadDown<=2?'BUY':
   leadNet<=-atr*1.05&&leadDown>=4&&leadUp<=2?'SELL':'WAIT';
 const m15Direction=input.m15Side??'WAIT';
 const localAvailable=flowSide==='WAIT'&&m15Direction==='WAIT'&&
   (input.m1Side==='WAIT'||input.m1Side==null||input.m1Side===localTrend);
 const context=flowSide!=='WAIT'?flowSide:
   m15Direction!=='WAIT'?m15Direction:
   localAvailable?localTrend:'WAIT';
 if(!side&&context!=='WAIT'){
   const impulse=bars.slice(-6,-2),pause=bars.slice(-2);
   const sign=context==='BUY'?1:-1;
   const drive=sign*(impulse.at(-1)!.close-impulse[0].open);
   const high=Math.max(...impulse.map(b=>b.high));
   const low=Math.min(...impulse.map(b=>b.low));
   const top=Math.max(...pause.map(b=>b.high));
   const bottom=Math.min(...pause.map(b=>b.low));
   const retrace=sign*(impulse.at(-1)!.close-last.close);
   const held=context==='BUY'?bottom>low+atr*.1:top<high-atr*.1;
   const contracting=top-bottom<=atr*1.4&&top-bottom<high-low;
   const opposing= pause.some(b=>sign*(b.close-b.open)<-atr*.05);
   if(drive>=atr*.8&&retrace>=atr*.08&&retrace<=drive*.65&&
     held&&contracting&&opposing){
     side=context;setupKind='PULLBACK';
     trigger=context==='BUY'?top+atr*.035:bottom-atr*.035;
     invalidation=context==='BUY'?bottom-atr*.12:top+atr*.12;
     reason='تصحيح قصير حافظ على أصل الموجة؛ رصد استئناف الاتجاه قبل كسر النطاق المحلي';
   }
 }
 collect();
 if(!side&&op.phase==='PREPARE'&&(op.side==='BUY'||op.side==='SELL')&&
   op.trigger!=null&&op.invalidation!=null&&op.sourceAt!=null&&
   op.sourceAt<=now&&now-op.sourceAt<=90000){
   side=op.side;trigger=op.trigger;invalidation=op.invalidation;
   reason='ضغط سعري قبل الكسر';
 }else if(!side&&input.lean.side!=='WAIT'&&input.lean.reason.includes('انعكاس محتمل')){
   // Sweep rejection supplies a level to watch, not an immediate BUY/SELL.
   side=input.lean.side;setupKind='SWEEP';
   trigger=side==='BUY'?last.high+atr*.05:last.low-atr*.05;
   invalidation=side==='BUY'?last.low-atr*.05:last.high+atr*.05;
   reason='استرداد مستوى بعد سحب قمة أو قاع';
 }
 collect();
 // Third independent PRE-MOVE setup: closed M1 compression beside a previously
 // observed swing. This is a price/liquidity proxy, NOT live resting orders.
 // It arms a level ahead of the quote; it never backfills a crossed level.
 if(!side&&bars.length>=18){
   const priorRange=bars.slice(-18,-4);
   const recent=bars.slice(-4);
   const high=Math.max(...priorRange.map(b=>b.high));
   const low=Math.min(...priorRange.map(b=>b.low));
   const width=Math.max(...recent.map(b=>b.high))-
     Math.min(...recent.map(b=>b.low));
   const tight=width>0&&width<=atr*1.65;
   const last4=recent.map(b=>b.close);
   const slope=last4.at(-1)!-last4[0];
   const upperReject=recent.some(b=>b.high>=high-atr*.18&&
     b.close<b.high-atr*.18);
   const lowerReject=recent.some(b=>b.low<=low+atr*.18&&
     b.close>b.low+atr*.18);
   const swingSell=tight&&upperReject&&!lowerReject&&
     last.close<high&&slope<0&&price<high&&
     price>low&&price-last.low<=atr*.65;
   const swingBuy=tight&&lowerReject&&!upperReject&&
     last.close>low&&slope>0&&price>low&&
     price<high&&last.high-price<=atr*.65;
   if(swingSell!==swingBuy){
     side=swingSell?'SELL':'BUY';setupKind='COMPRESSION';
     trigger=side==='SELL'?Math.min(...recent.map(b=>b.low))-atr*.04:
       Math.max(...recent.map(b=>b.high))+atr*.04;
     invalidation=side==='SELL'?Math.max(...recent.map(b=>b.high))+atr*.1:
       Math.min(...recent.map(b=>b.low))-atr*.1;
     reason='انضغاط M1 قرب مستوى سيولة سعري سابق؛ مراقبة كسر مبكر';
   }
 }
 collect();
 // Only consecutive live quotes from the chart feed can establish the order
 // of a sweep and recovery inside the still-open minute.
 let liveReclaim:Candidate|undefined;
 const previous=input.previousQuote, at=input.quoteAt;
 if(previous&&at!=null&&sourceAt<=previous.at&&previous.at<at&&at<=now&&
    at-previous.at<=10000&&now-at<=10000&&now<sourceAt+60000&&
    Number.isFinite(previous.price)&&previous.price>0){
   const range=bars.slice(-12);
   const floor=Math.min(...range.map(b=>b.low));
   const ceiling=Math.max(...range.map(b=>b.high));
   const up=previous.price<floor-atr*.05&&price>=floor+atr*.02&&price<=floor+atr*.25;
   const down=previous.price>ceiling+atr*.05&&price<=ceiling-atr*.02&&price>=ceiling-atr*.25;
   if(up||down){
     liveReclaim={side:up?'BUY':'SELL',setupKind:'RECLAIM',
       trigger:price+(up?1:-1)*atr*.08,
       invalidation:previous.price+(up?-1:1)*atr*.08,
       reason:'استرداد حي داخل الدقيقة بعد عبور مستوى سابق على تحديثين سعريين'};
     candidates.push(liveReclaim);
   }
 }
 // A proxy can warn ahead of a local range break. Both observed quotes must
 // remain inside the same compact gold range and move towards its near edge.
 let proxyPressure:Candidate|undefined;
 const proxy=input.proxy;
 // Both separately observed perpetual tapes may form a prospective XAU
 // watch, never a verified broker flow vote. Conflicting venues do not vote.
 const cross=proxy?.crossFlow;
 const crossSide=(cross?.consensus==='BUY'||cross?.consensus==='SELL')&&
   cross.actionable===false&&proxy&&['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual'].includes(proxy.source||'')&&
   cross.venues.length===2&&new Set(cross.venues.map(v=>v.source)).size===2&&
   cross.venues.every(v=>['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual'].includes(v.source)&&
     Number.isSafeInteger(v.asOf)&&v.asOf<=now&&now-v.asOf<=8000&&v.count>=8)?
   cross.consensus:'WAIT';
 // A split PAXG book/tape is not necessarily balanced executed pressure.
 // Admit only a strongly directional, sufficiently sampled, recent tape
 // as a secondary XAU price-watch hypothesis. Never upgrade it to XAU DOM.
 const proxyTapeOnly=Boolean(proxy?.side==='NEUTRAL'&&
   ['Binance PAXG/USDT proxy','Kraken PAXG/USD proxy'].includes(proxy.source||'')&&
   Number.isFinite(proxy.tradeDeltaPct)&&Math.abs(proxy.tradeDeltaPct!)>=65&&
   Math.abs(proxy.tradeDeltaPct!)<=100&&
   (proxy.depthAvailable===false||(Number.isFinite(proxy.depthImbalancePct)&&
    Math.abs(proxy.depthImbalancePct!)<=100))&&proxy.count>=8&&
   proxy.tradeAt<=proxy.observedAt&&now-proxy.tradeAt<=8000);
 const isPerp=Boolean(proxy?.source?.includes('XAUUSDT perpetual'));
 // One fresh perpetual tape is supporting evidence, not broker flow.
 // Require an approved symbol, sufficiently sampled strong signed delta,
 // and no current two-venue conflict. Neutral/missing tape is no vote.
 const goldSingleTape=Boolean(input.scope.startsWith('GOLD:')&&proxy&&
   ['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual'].includes(proxy.source||'')&&
   proxy.side!=='UNAVAILABLE'&&cross?.consensus!=='CONFLICT'&&
   Number.isSafeInteger(proxy.observedAt)&&Number.isSafeInteger(proxy.tradeAt)&&
   proxy.tradeAt>0&&proxy.tradeAt<=proxy.observedAt&&proxy.observedAt<=now&&
   now-proxy.observedAt<=10000&&now-proxy.tradeAt<=8000&&
   Number.isInteger(proxy.count)&&proxy.count>=12&&Number.isFinite(proxy.tradeDeltaPct)&&
   Math.abs(proxy.tradeDeltaPct!)>=55&&Math.abs(proxy.tradeDeltaPct!)<=100);
 const goldTapeSide=crossSide!=='WAIT'?crossSide:goldSingleTape?
   (proxy!.tradeDeltaPct!>0?'BUY':'SELL'):'WAIT';
 // Distinguish accelerating aggressive volume from a tape whose price
 // response contradicts that volume. Neither is broker XAU execution.
 const dynamicFresh=Boolean(input.scope.startsWith('GOLD:')&&proxy&&
   ['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual'].includes(proxy.source||'')&&
   proxy.side!=='UNAVAILABLE'&&cross?.consensus!=='CONFLICT'&&
   Number.isSafeInteger(proxy.tradeAt)&&Number.isSafeInteger(proxy.observedAt)&&
   proxy.tradeAt>0&&proxy.tradeAt<=proxy.observedAt&&proxy.observedAt<=now&&
   now-proxy.tradeAt<=8000&&now-proxy.observedAt<=10000&&proxy.count>=12&&
   Number.isFinite(proxy.tradeDeltaPct)&&Math.abs(proxy.tradeDeltaPct!)<=100);
 const acceleration=dynamicFresh&&Number.isFinite(proxy?.shortDeltaPct)&&Number.isFinite(proxy?.priorDeltaPct)&&
   Math.abs(proxy!.shortDeltaPct!)<=100&&Math.abs(proxy!.priorDeltaPct!)<=100?
   proxy!.accelerationSide==='BUY'&&proxy!.shortDeltaPct!>=45&&proxy!.shortDeltaPct!-proxy!.priorDeltaPct!>=25?'BUY':
   proxy!.accelerationSide==='SELL'&&proxy!.shortDeltaPct!<=-45&&proxy!.priorDeltaPct!-proxy!.shortDeltaPct!>=25?'SELL':'WAIT':'WAIT';
 const absorption=dynamicFresh&&Number.isFinite(proxy?.priceChangeBps)?
   proxy!.absorptionWatch==='BUY'&&proxy!.tradeDeltaPct!<=-45&&proxy!.priceChangeBps!>=1?'BUY':
   proxy!.absorptionWatch==='SELL'&&proxy!.tradeDeltaPct!>=45&&proxy!.priceChangeBps!<=-1?'SELL':'WAIT':'WAIT';
 const proxySide=crossSide!=='WAIT'?crossSide:isPerp||cross?.consensus==='CONFLICT'?'WAIT':
   proxy?.side==='BUY'||proxy?.side==='SELL'?proxy.side:
   proxyTapeOnly?(proxy!.tradeDeltaPct!>0?'BUY':'SELL'):'WAIT';
 if(proxy&&proxySide!=='WAIT'&&
   proxy.observedAt<=now&&now-proxy.observedAt<=12000&&proxy.tradeAt<=now&&
   now-proxy.tradeAt<=15000&&proxy.count>=3&&previous&&at!=null&&
   previous.at>=sourceAt&&previous.at<at&&at<=now&&now-at<=10000&&
   at-previous.at<=10000&&now-sourceAt<60000){
   const tail=bars.slice(-3);
   const high=Math.max(...tail.map(b=>b.high)),low=Math.min(...tail.map(b=>b.low));
   const buy=proxySide==='BUY',gap=buy?high-price:price-low;
   const approach=(buy?1:-1)*(price-previous.price);
   if(high-low<=1.5*atr&&previous.price>=low&&previous.price<=high&&
     gap>=atr*.05&&gap<=atr*.4&&approach>0&&approach<=atr*.25&&
     Math.abs(price-last.close)<=atr*.65){
     proxyPressure={side:proxySide,setupKind:'PRESSURE',trigger:buy?high:low,
       invalidation:buy?low:high,reason:crossSide!=='WAIT'?
         'اتفاق تنفيذ Bybit وBinance XAUUSDT مع اقتراب XAU من حافة M1 قبل الكسر (رصد بديل فقط)':proxyTapeOnly?
         (proxy.depthAvailable===false?'ضغط تنفيذ PAXG دون دفتر؛ ':'ضغط تنفيذ PAXG رغم تعارض الدفتر؛ ')+
         'اقتراب XAU من حافة M1 قبل الكسر (رصد بديل فقط)':
         'ضغط دفتر وتنفيذ PAXG مع اقتراب الذهب من حافة نطاق M1 قبل الكسر'};
     candidates.push(proxyPressure);
   }
 }
 // A wick at a previously known extreme plus fresh execution pressure
 // and two fresh spot quotes moving away from the extreme. Unlike a
 // closed-body continuation, this can watch a small rejection/doji.
 // Never promote cross-venue flow into a same-symbol flow vote.
 let assistedReversal:Candidate|undefined;
 const prep=proxy?.crossFlow?.preparation?.filter(p=>
   p.actionable===false&&['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual'].includes(p.source)&&
   Number.isFinite(p.asOf)&&p.asOf<=now&&now-p.asOf<=5000&&p.samples>=3&&p.spanMs>=6000&&p.spanMs<=18000&&
   Number.isFinite(p.level)&&p.level>0&&Number.isFinite(p.deltaPct)&&Math.abs(p.deltaPct)<=100&&
   Number.isFinite(p.priceChangeBps)&&Math.abs(p.priceChangeBps)<=3&&
   (p.side==='BUY'?p.deltaPct<=-40&&p.priceChangeBps>=-.6:p.side==='SELL'&&p.deltaPct>=40&&p.priceChangeBps<=.6))??[];
 const depthSide=input.scope.startsWith('GOLD:')&&proxy?.crossFlow?.consensus!=='CONFLICT'&&
   prep.length>0&&prep.every(p=>p.side===prep[0].side)?prep[0].side:'WAIT';
 const reversalEvidence=depthSide!=='WAIT'?depthSide:absorption!=='WAIT'?absorption:crossSide!=='WAIT'?crossSide:flowSide;
 // A proxy absorption watch is admitted only by the independent XAU
 // wick/reclaim + two live quote conditions below, not by delta alone.
 if(reversalEvidence!=='WAIT'&&previous&&at!=null&&
   previous.at>=sourceAt&&previous.at<at&&at<=now&&now-at<=8000&&
   at-previous.at<=10000&&now-sourceAt<60000){
   const buy=reversalEvidence==='BUY',sign=buy?1:-1;
   const old=bars.slice(-13,-1);
   const edge=buy?Math.min(...old.map(b=>b.low)):Math.max(...old.map(b=>b.high));
   const extreme=buy?last.low:last.high;
   const wick=buy?Math.min(last.open,last.close)-last.low:last.high-Math.max(last.open,last.close);
   const level=buy?last.high+atr*.04:last.low-atr*.04;
   const progress=sign*(price-edge),advance=sign*(price-previous.price);
   if(sign*(edge-extreme)>=atr*.04&&wick>=atr*.22&&
     sign*(last.close-edge)>=atr*.06&&sign*(last.close-edge)<=atr*.45&&
     progress>=atr*.06&&progress<=atr*.45&&advance>=atr*.025&&advance<=atr*.22&&
     sign*(previous.price-edge)>=0&&sign*(level-price)>=atr*.04&&
     sign*(level-price)<=atr*.5&&Math.abs(last.close-last.open)<=atr*.55&&
     last.high-last.low<=atr*1.8&&
     (crossSide==='WAIT'||(proxy&&proxy.observedAt<=now&&now-proxy.observedAt<=12000&&
       proxy.tradeAt<=proxy.observedAt&&now-proxy.tradeAt<=8000))){
     assistedReversal={side:reversalEvidence,setupKind:'RECLAIM',trigger:level,
       invalidation:extreme-sign*atr*.08,
       reason:depthSide!=='WAIT'?'ذهب: تجميع/تصريف محتمل من تجدد عمق العقود البديلة ورفض مستوى XAU قبل التفعيل':absorption!=='WAIT'?
         'ذهب: امتصاص محتمل في العقود البديلة + رفض مستوى XAU وتحديثان سعريان قبل التفعيل':
         'انعكاس مبكر: رفض قمة/قاع سابق + ضغط تنفيذ مؤيد + تحديثان سعريان قبل التفعيل'+
         (crossSide!=='WAIT'?' (عقود بديلة، ليس دفتر XAU)':' (تدفق المصدر)')};
     candidates.push(assistedReversal);
   }
 }
 // GOLD-specific short retest of a PREVIOUSLY broken local boundary.
 // The breakout and retest are completed bars; the next trigger remains
 // unbroken. Two increasing live quote timestamps establish the approach.
 // This is a conditional early watch, even when the proxy is absent.
 let goldRetest:Candidate|undefined;
 if(input.scope.startsWith('GOLD:')&&input.m1Side!=null&&input.m1Side!=='WAIT'&&
   input.m1Side===input.m15Side&&previous&&at!=null&&
   Number.isFinite(previous.price)&&previous.price>0&&previous.at>=sourceAt&&
   previous.at<at&&at<=now&&now-at<=6000&&at-previous.at<=10000&&now-sourceAt<60000){
   const buy=input.m1Side==='BUY',sign=buy?1:-1;
   const old=bars.slice(-14,-3),burst=bars.at(-3)!,test=bars.at(-2)!;
   const edge=buy?Math.max(...old.map(b=>b.high)):Math.min(...old.map(b=>b.low));
   const extreme=buy?Math.min(test.low,last.low):Math.max(test.high,last.high);
   const localEdge=buy?Math.max(test.high,last.high):Math.min(test.low,last.low);
   const level=localEdge+sign*atr*.035;
   const stop=extreme-sign*atr*.08;
   const room=sign*(level-price),risk=sign*(price-stop);
   const advance=sign*(price-previous.price);
   const opposed=goldTapeSide!=='WAIT'&&goldTapeSide!==input.m1Side;
   if(!opposed&&cross?.consensus!=='CONFLICT'&&
     sign*(burst.close-edge)>=atr*.12&&sign*(burst.close-burst.open)>=atr*.3&&
     sign*(burst.close-edge)<=atr*1.1&&
     sign*(extreme-edge)>=-atr*.14&&sign*(extreme-edge)<=atr*.28&&
     sign*(test.close-edge)>=0&&sign*(last.close-edge)>=atr*.05&&
     sign*(last.close-test.close)>=atr*.025&&
     Math.abs(last.close-last.open)<=atr*.65&&
     sign*(price-edge)>=0&&sign*(price-edge)<=atr*.75&&
     sign*(previous.price-edge)>=0&&advance>=atr*.02&&advance<=atr*.25&&
     room>=atr*.04&&room<=atr*.55&&risk>=atr*.12&&risk<=atr*1.1&&
     Math.abs(price-last.close)<=atr*.3){
     goldRetest={side:input.m1Side,setupKind:'PULLBACK',trigger:level,invalidation:stop,
       reason:'ذهب: إعادة اختبار مستوى مكسور مع توافق M1/M15 واقتراب سعري حي قبل التفعيل'};
     candidates.push(goldRetest);
   }
 }
 const onset=firstReclaim(bars,price,atr);
 if(onset){
   candidates.push({...onset,setupKind:'RECLAIM',
     reason:'أول إغلاق دقيقة استرد مستوى سابق؛ رصد بداية الارتداد قرب المستوى'});
 }
 // Rejection/reclaim of a PRE-EXISTING closed-M1 swing. We only arm an
 // unbroken local trigger; the rejection alone is not a BUY/SELL order.
 if(!side){
   const baseline=bars.slice(-16,-4),test=bars.slice(-4);
   const oldHigh=Math.max(...baseline.map(b=>b.high));
   const oldLow=Math.min(...baseline.map(b=>b.low));
   const localHigh=Math.max(...test.map(b=>b.high));
   const localLow=Math.min(...test.map(b=>b.low));
   const testEnd=test.at(-1)!;
   const sweepLow=test.some(b=>b.low<oldLow+atr*.08)&&
     testEnd.close>oldLow+atr*.12&&
     testEnd.close>test[1].close+atr*.08&&
     test.some(b=>b.close<b.open)&&
     testEnd.close-localLow<atr*1.5;
   const sweepHigh=test.some(b=>b.high>oldHigh-atr*.08)&&
     testEnd.close<oldHigh-atr*.12&&
     testEnd.close<test[1].close-atr*.08&&
     test.some(b=>b.close>b.open)&&
     localHigh-testEnd.close<atr*1.5;
   if(sweepLow!==sweepHigh){
     side=sweepLow?'BUY':'SELL';setupKind='RECLAIM';
     trigger=side==='BUY'?localHigh+atr*.04:localLow-atr*.04;
     invalidation=side==='BUY'?localLow-atr*.08:localHigh+atr*.08;
     reason='استرداد مستوى سعري سابق بعد اختبار السيولة · مراقبة تفعيل مبكر';
   }
 }
 collect();
 // Additional early, closed-bar MICRO preparation. A 3-minute range must
 // contract INSIDE an older observed 11-minute range, before either boundary
 // breaks. Direction needs rising lows/falling highs and a directional close.
 // This is price structure, NOT executed Order Flow or a guaranteed impulse.
 if(!side){
   const older=bars.slice(-14,-3),micro=bars.slice(-3);
   const olderHigh=Math.max(...older.map(b=>b.high));
   const olderLow=Math.min(...older.map(b=>b.low));
   const tinyHigh=Math.max(...micro.map(b=>b.high));
   const tinyLow=Math.min(...micro.map(b=>b.low));
   const narrow=tinyHigh-tinyLow>0&&tinyHigh-tinyLow<=atr*1.45&&
     tinyHigh-tinyLow<=(olderHigh-olderLow)*.55;
   const inside=tinyHigh<olderHigh-atr*.025&&tinyLow>olderLow+atr*.025;
   const up=narrow&&inside&&micro[1].low>=micro[0].low-atr*.07&&
     micro[2].low>=micro[1].low-atr*.07&&
     micro[2].close>micro[0].close+atr*.12&&
     micro[2].close>micro[2].open;
   const down=narrow&&inside&&micro[1].high<=micro[0].high+atr*.07&&
     micro[2].high<=micro[1].high+atr*.07&&
     micro[2].close<micro[0].close-atr*.12&&
     micro[2].close<micro[2].open;
   if(up!==down){
     const candidate=up?'BUY':'SELL';
     const higher=input.m15Side??'WAIT';
     // Do not sell only because a rising trend briefly paused, or vice versa.
     if(higher==='WAIT'||higher===candidate||sweptSide===candidate){
       side=candidate;setupKind='MICRO';
       trigger=up?tinyHigh+atr*.05:tinyLow-atr*.05;
       invalidation=up?tinyLow-atr*.12:tinyHigh+atr*.12;
       reason='ضغط صغير M1 قبل الكسر داخل نطاق سعري أقدم';
     }
   }
 }
 collect();
 // Start-of-wave COIL: three COMPLETED M1 candles squeeze, with
 // progressively lower highs AND higher lows. M15 must supply the bias.
 // Do not treat a squeeze as a trade: arm the unbroken edge first.
 if(!side&&(input.m15Side==='BUY'||input.m15Side==='SELL')){
   const old=bars.slice(-15,-3),coil=bars.slice(-3);
   const olderWidth=Math.max(...old.map(b=>b.high))-
     Math.min(...old.map(b=>b.low));
   const top=Math.max(...coil.map(b=>b.high));
   const bottom=Math.min(...coil.map(b=>b.low));
   const width=top-bottom;
   const lowerHighs=coil[0].high>coil[1].high+atr*.025&&
     coil[1].high>coil[2].high+atr*.025;
   const higherLows=coil[0].low+atr*.025<coil[1].low&&
     coil[1].low+atr*.025<coil[2].low;
   const compact=width>=atr*.22&&width<=atr*1.25&&
     olderWidth>=width*1.8;
   const center=(top+bottom)/2;
   const higher=input.m15Side;
   const directional= higher==='BUY'?coil[2].close>=center:
     coil[2].close<=center;
   const oppositeMicro=input.m1Side!=='WAIT'&&
     input.m1Side!=null&&input.m1Side!==higher;
   if(lowerHighs&&higherLows&&compact&&directional&&!oppositeMicro){
     side=higher;setupKind='COIL';
     trigger=side==='BUY'?top+atr*.045:bottom-atr*.045;
     invalidation=side==='BUY'?bottom-atr*.1:top+atr*.1;
     reason='انضغاط M1 قبل بداية موجة محتملة · مستوى كسر مراقب';
   }
 }
 collect();
 // Value-area rejection is a separate opportunity source, not a mandatory
 // gate. Quote-only profiles remain indicative and earn NO executed-flow vote.
 const profileFresh=Boolean(flow?.profileReady&&
   (flow.profileBasis==='EXECUTED_TRADES'||flow.profileBasis==='QUOTE_UPDATES')&&flow.asOf!=null&&flow.observedAt!=null&&
   flow.asOf<=now&&flow.observedAt<=now&&now-flow.asOf<=15000&&now-flow.observedAt<=15000);
 if(!side&&profileFresh&&[flow!.poc,flow!.val,flow!.vah].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)&&
   flow!.val!<flow!.vah!&&flow!.poc!>=flow!.val!&&flow!.poc!<=flow!.vah!){
   const buy=last.low<flow!.val!-atr*.04&&last.close>flow!.val!+atr*.04&&
     last.close>last.open&&price>flow!.val!&&last.high+atr*.135<flow!.poc!;
   const sell=last.high>flow!.vah!+atr*.04&&last.close<flow!.vah!-atr*.04&&
     last.close<last.open&&price<flow!.vah!&&last.low-atr*.135>flow!.poc!;
   if(buy!==sell){
     side=buy?'BUY':'SELL';setupKind='PROFILE';
     trigger=buy?last.high+atr*.035:last.low-atr*.035;
     invalidation=buy?last.low-atr*.12:last.high+atr*.12;
     reason='رفض حافة البروفايل الحالي واسترداد نطاق القيمة؛ رصد الكسر المحلي قبل حدوثه'+
       (flow!.profileBasis==='EXECUTED_TRADES'?' · عينة حجم منفذ':' · نشاط أسعار استرشادي، ليس حجم تنفيذ');
   }
 }
 collect();
 // PRE-ZONE WATCH: a pre-existing M15/H1 price low/high is known BEFORE
 // price touches it. This arms a nearby break level while the M1 move is
 // approaching the zone, never after the turn or by repurposing a LIVE wick.
 // These are historical swing references, NOT resting exchange orders.
 if(!side&&input.watch?.ready&&input.watch.asOf!=null&&
   input.watch.asOf<=sourceAt&&now-input.watch.asOf<=3600000){
   const map=input.watch;
   const levels=[
     ...map.lower.map(l=>({...l,plan:'BUY' as const})),
     ...map.upper.map(l=>({...l,plan:'SELL' as const}))
   ].filter(l=>l.price>0&&Number.isFinite(l.price)&&
     (l.source==='M15'||l.source==='H1')&&
     (l.kind==='SWING'||l.kind==='RANGE'))
    .sort((a,b)=>Math.abs(a.price-price)-Math.abs(b.price-price));
   for(const l of levels){
     const buy=l.plan==='BUY';
     const away=buy?price-l.price:l.price-price;
     // Only APPROACH from the safe side of the level, not a bounce
     // which has already passed or a distant trend continuation.
     const movingToward=buy?
       last.close<bars.at(-3)!.close-atr*.08:
       last.close>bars.at(-3)!.close+atr*.08;
     const atZone=away>=atr*.07&&away<=atr*.8&&
       (buy?last.low<=l.price+atr*.65:last.high>=l.price-atr*.65);
     const entryHigh=Math.max(...bars.slice(-2).map(b=>b.high));
     const entryLow=Math.min(...bars.slice(-2).map(b=>b.low));
     const localTrigger=buy?entryHigh+atr*.035:entryLow-atr*.035;
     const invalid=buy?l.price-atr*.42:l.price+atr*.42;
     const ahead=buy?localTrigger>price+atr*.045:
       localTrigger<price-atr*.045;
     const distance=Math.abs(localTrigger-price);
     if(!atZone||!movingToward||!ahead||distance>atr*.75)continue;
     // A recent confirmed M15 sweep against the proposed reversal is
     // contradictory evidence; an unavailable sweep is NOT agreement.
     if(sweptSide!=='WAIT'&&sweptSide!==l.plan)continue;
     side=l.plan;setupKind='ZONE';trigger=localTrigger;invalidation=invalid;
     reason='مراقبة '+(buy?'دعم':'مقاومة')+' '+l.source+
       ' مثبت سابقًا؛ قبل اختبار كسر M1';
     break;
   }
 }
 collect();
 // STRUCTURE-EDGE COMPETITOR. Detect a potential BOS on three COMPLETED
 // M1 candles APPROACHING a historical low/high, never after the break.
 // A lower-high sequence near an older floor can beat a contradictory
 // single-pattern BUY. This is NOT a sell fill or guaranteed breakdown.
 const olderEdge=bars.slice(-15,-3),edgeTail=bars.slice(-3);
 const olderHigh=Math.max(...olderEdge.map(b=>b.high));
 const olderLow=Math.min(...olderEdge.map(b=>b.low));
 const downSequence=edgeTail[0].high>edgeTail[1].high+atr*.035&&
   edgeTail[1].high>edgeTail[2].high+atr*.035&&
   edgeTail[2].close<edgeTail[0].close-atr*.20&&
   edgeTail[2].close<edgeTail[2].open;
 const upSequence=edgeTail[0].low+atr*.035<edgeTail[1].low&&
   edgeTail[1].low+atr*.035<edgeTail[2].low&&
   edgeTail[2].close>edgeTail[0].close+atr*.20&&
   edgeTail[2].close>edgeTail[2].open;
 const nearLow=last.close>olderLow+atr*.035&&
   last.close<olderLow+atr*.60&&
   price>olderLow+atr*.025&&price<olderLow+atr*.72;
 const nearHigh=last.close<olderHigh-atr*.035&&
   last.close>olderHigh-atr*.60&&
   price<olderHigh-atr*.025&&price>olderHigh-atr*.72;
 // A gentle drift next to support/resistance is not a BOS pre-move.
 // Require at least two decisive CLOSED bodies in the expected direction.
 const bearishBodies=edgeTail.filter(b=>b.open-b.close>atr*.12).length;
 const bullishBodies=edgeTail.filter(b=>b.close-b.open>atr*.12).length;
 const structureSell=downSequence&&nearLow&&bearishBodies>=2;
 const structureBuy=upSequence&&nearHigh&&bullishBodies>=2;
 const structureSide:'BUY'|'SELL'|null=structureSell!==structureBuy?
   structureSell?'SELL':'BUY':null;
 if(structureSide){
   const trendVotes=Number(input.m1Side===structureSide)+
     Number(input.m15Side===structureSide)+Number(flowSide===structureSide);
   const againstSweep=sweptSide!=='WAIT'&&sweptSide!==structureSide;
   // A strongly closed M1 structure may outrank a weaker first-picked pattern
   // when M15 has no direction yet. A known OPPOSITE M15/flow still needs
   // two independent positive votes, never infer consent from missing data.
   const m15Unknown=!input.m15Side||input.m15Side==='WAIT';
   const locallyDominant=input.m1Side===structureSide&&
     m15Unknown&&flowSide==='WAIT'&&
     (structureSide==='SELL'?bearishBodies:bullishBodies)>=2;
   const canChallenge=side==null||side!==structureSide&&
     (trendVotes>=2||locallyDominant);
   if(canChallenge&&trendVotes>=1&&!againstSweep){
     const lower=Math.min(...edgeTail.map(b=>b.low));
     const upper=Math.max(...edgeTail.map(b=>b.high));
     const edgeTrigger=structureSide==='SELL'?
       Math.min(olderLow,lower)-atr*.035:
       Math.max(olderHigh,upper)+atr*.035;
     const edgeInvalid=structureSide==='SELL'?upper+atr*.12:
       lower-atr*.12;
     const edgeRemaining=structureSide==='SELL'?
       price-edgeTrigger:edgeTrigger-price;
     const edgeRisk=structureSide==='SELL'?
       edgeInvalid-price:price-edgeInvalid;
     // Compare feasible candidates before replacement. Previously a remote
     // structure edge could overwrite a valid preparation and then fail the
     // global ATR-distance check, discarding BOTH setups.
     const edgeAlreadyTouched=(Array.isArray(input.bars)?input.bars:[])
       .some((b:Bar)=>b&&Number.isFinite(b.time)&&b.time>=sourceAt&&
         b.time<=now&&Number.isFinite(b.low)&&Number.isFinite(b.high)&&
         (structureSide==='SELL'?b.low<=edgeTrigger:b.high>=edgeTrigger));
     if(edgeRemaining>0&&edgeRemaining<=atr*.8&&edgeRisk>0&&
       !edgeAlreadyTouched){
       side=structureSide;setupKind='STRUCTURE';
       trigger=edgeTrigger;invalidation=edgeInvalid;
       reason='اقتراب M1 من '+(structureSide==='SELL'?'كسر قاع':'كسر قمة')+
         ' تاريخي مع '+(structureSide==='SELL'?'قمم أدنى':'قيعان أعلى')+
         '؛ تهيئة سابقة للكسر وليست متابعة بعده';
       if(locallyDominant&&trendVotes<2)
         reason+=' · ضغط شموع M1 رجّح الكسر رغم غياب اتجاه M15';
     }
   }
 }
 collect();
 // Score only supply/demand that had already been confirmed before the M1
 // candle tested it. Pool targets and zones recovered after a data gap do
 // not establish a live obstacle or reversal.
 const zones=knownZones.filter(z=>z.confirmedAt!<=last.time);
 const recent=bars.slice(-6);
 const recentLow=Math.min(...recent.map(b=>b.low));
 const recentHigh=Math.max(...recent.map(b=>b.high));
 // Two separated wick rejections can mark a nearer M1 barrier than the
 // M15 map, provided no later closed minute accepted price beyond it.
 const olderTests=bars.slice(0,-3);
 for(const buy of [true,false]){
   const rejected=olderTests.filter((b,i)=>i>0&&i+1<olderTests.length&&(buy?
     b.high>olderTests[i-1].high&&b.high>olderTests[i+1].high&&
       b.high-Math.max(b.open,b.close)>=atr*.3:
     b.low<olderTests[i-1].low&&b.low<olderTests[i+1].low&&
       Math.min(b.open,b.close)-b.low>=atr*.3));
   for(const b of rejected){
     const level=buy?b.high:b.low;
     const repeated=rejected.some(a=>a.time<=b.time-120000&&
       Math.abs((buy?a.high:a.low)-level)<=atr*.18);
     if(!repeated||bars.some(a=>a.time>b.time&&
       (buy?a.close>level+atr*.1:a.close<level-atr*.1)))continue;
     zones.push({kind:buy?'SUPPLY':'DEMAND',low:level-atr*.1,high:level+atr*.1,
       confirmedAt:b.time+60000,label:'رفض متكرر',source:'ذيول M1 مغلقة'});
   }
 }
 for(const z of zones){
   const buy=demand(z),edge=buy?z.high:z.low,sign=buy?1:-1;
   const tail=buy?Math.min(last.open,last.close)-last.low:last.high-Math.max(last.open,last.close);
   const touched=buy?last.low<=edge&&last.low>=z.low-atr*.2:
     last.high>=edge&&last.high<=z.high+atr*.2;
   const recovery=sign*(price-edge);
   if(!touched||tail<atr*.25||sign*(last.close-last.open)<=0||
     sign*(last.close-edge)<=0||recovery<0||recovery>atr*.45)continue;
   candidates.push({side:buy?'BUY':'SELL',setupKind:'RECLAIM',
     trigger:buy?last.high+atr*.035:last.low-atr*.035,
     invalidation:buy?last.low-atr*.08:last.high+atr*.08,
     reason:'رفض مبكر عند '+(buy?'طلب':'عرض')+' محدد قبل اللمس؛ السعر قريب من المنطقة'});
 }
 // Early price-only approach: two ordered live quotes advance toward the
 // frozen edge of a tight three-bar range. Do not infer traded volume.
 let approach:Candidate|undefined,liveBox:Candidate|undefined;
 if(scout&&previous&&at!=null&&previous.at>=sourceAt&&at-previous.at>=500&&
    at-previous.at<=10000&&previous.price>0&&input.m1Side&&input.m1Side!=='WAIT'&&
    (m15Direction==='WAIT'||m15Direction===input.m1Side)){
   const buy=input.m1Side==='BUY',sign=buy?1:-1,box=bars.slice(-3);
   const hi=Math.max(...box.map(b=>b.high)),lo=Math.min(...box.map(b=>b.low));
   const advance=sign*(price-previous.price);
   const rising=sign*(last.close-box[0].close)>atr*.12;
   // The local extrema are from the observed part of this minute. A pause
   // inside the previous bar can break well before the whole M1 range.
   if(range&&range.count>=4&&range.at-range.firstAt>=9000&&advance>=atr*.025&&
      range.high-range.low>=atr*.2&&range.high-range.low<=atr*.60&&
      range.low>=last.low&&range.high<=last.high&&spread<=atr*.12){
     liveBox={side:input.m1Side,setupKind:'MICRO',
       trigger:buy?range.high+atr*.05:range.low-atr*.05,
       invalidation:buy?range.low-atr*.08:range.high+atr*.08,
       reason:'تجمّع أسعار حي داخل آخر شمعة مغلقة مع عودة ضغط M1'};
     candidates.push(liveBox);
   }
   if(rising&&hi-lo<=atr*1.8&&hi-lo>=atr*.85&&previous.price>=lo&&previous.price<=hi&&
      advance>=Math.max(spread*.5,atr*.04)&&advance<=atr*.3){
     approach={side:input.m1Side,setupKind:'PRESSURE',
       trigger:buy?hi+atr*.05:lo-atr*.05,invalidation:buy?lo-atr*.08:hi+atr*.08,
       reason:'اقتراب مبكر من طرف نطاق ٣ شموع M1 مغلقة على تحديثين سعريين'};
     candidates.push(approach);
   }
 }
 // Treat each trigger as a prospective choice. Reject an already-crossed
 // level BEFORE comparing scores; a high-scoring remote candidate must never
 // suppress a nearby valid one. Zone observations are available but do not
 // outrank genuine pre-break preparations.
 // A pressure move already visible on two same-minute samples can
 // be monitored a little farther from the trigger, never after a touch.
 const armReach=(dir:'BUY'|'SELL')=>scout&&previous&&at!=null&&
   previous.at>=sourceAt&&at-previous.at>=500&&at-previous.at<=10000&&
   previous.price>0&&(dir==='BUY'?1:-1)*(price-previous.price)>=Math.max(atr*.04,spread*.5)&&
   (m15Direction==='WAIT'||m15Direction===dir)?atr*.95:atr*.8;
 const viable=candidates.filter(c=>{
   if(observingSameBar&&c!==liveReclaim&&c!==proxyPressure&&c!==assistedReversal&&c!==goldRetest)return false;
   const remaining=c.side==='BUY'?c.trigger-price:price-c.trigger;
   const risk=c.side==='BUY'?price-c.invalidation:c.invalidation-price;
   const buy=c.side==='BUY';
   if(scout&&range&&c.setupKind!=='ZONE'){
     const touched=buy?range.high>=c.trigger||range.low<=c.invalidation:
       range.low<=c.trigger||range.high>=c.invalidation;
     const fast=c===liveBox||c===liveReclaim;
     // A quote backing away from a near touch is not a new early warning.
     // The intraminute patterns instead define their level from that probe.
     const closest=buy?c.trigger-range.high:range.low-c.trigger;
     if(!fast&&closest<Math.max(atr*.15,spread))return false;
     if(touched||remaining<Math.max(atr*(fast ? .07 : .15),spread)||
        risk<Math.max(atr*(fast ? .16 : .55),spread*2))return false;
   }
   if(c.setupKind!=='ZONE'&&knownZones.some(z=>insideOpposition(z,buy,c.trigger)))return false;
   const extended=(buy?price-recentLow:recentHigh-price)>atr*1.8;
   if(c.setupKind!=='ZONE'&&extended&&zones.some(z=>{
     if(demand(z)===buy)return false;
     const room=buy?z.low-c.trigger:c.trigger-z.high;
     const stillAhead=buy?price<=z.high:price>=z.low;
     return stillAhead&&room<Math.min(risk,atr);
   }))return false;
   const touched=(Array.isArray(input.bars)?input.bars:[]).some((b:Bar)=>
     b&&Number.isFinite(b.time)&&b.time>=sourceAt&&b.time<=now&&
     Number.isFinite(b.low)&&Number.isFinite(b.high)&&
     (c.side==='BUY'?b.high>=c.trigger:b.low<=c.trigger));
   return remaining>0&&remaining<=armReach(c.side)&&risk>0&&!touched&&
     (c.setupKind==='ZONE'||closedImpulse==='WAIT'||closedImpulse===c.side)&&
     (flowSide==='WAIT'||flowSide===c.side)&&
     (sweptSide==='WAIT'||sweptSide===c.side);
 });
 // Independent spot tapes can corroborate an existing BTC candidate but
 // cannot invent a setup, substitute for same-source flow or bypass risk.
 const bc=input.btcCross;
 const btcConsensus=input.scope.startsWith('BTC:')&&scopeVenue!=null&&bc?.actionable===false&&
   (bc.consensus==='BUY'||bc.consensus==='SELL')&&Number.isFinite(bc.observedAt)&&
   bc.observedAt<=now&&now-bc.observedAt<=10000&&bc.venues.length===2&&
   new Set(bc.venues.map(v=>v.source)).size===2&&bc.venues.every(v=>
     ['Coinbase Exchange BTC-USD','Kraken XBT/USD'].includes(v.source)&&
     Number.isFinite(v.asOf)&&v.asOf<=bc.observedAt&&now-v.asOf<=10000&&
     Number.isInteger(v.trades)&&v.trades>=8&&Number.isFinite(v.deltaPct)&&
     Math.abs(v.deltaPct)>=30&&Math.abs(v.deltaPct)<=100&&
     (bc.consensus==='BUY'?v.deltaPct>0:v.deltaPct<0))&&
   Math.abs(bc.venues[0].asOf-bc.venues[1].asOf)<=4000?bc.consensus:'WAIT';
 const combined=input.goldCombined;
 const combinedSide=input.scope.startsWith('GOLD:')&&combined?.actionable===false&&
   combined.asOf!=null&&combined.asOf<=now&&now-combined.asOf<=8000&&
   combined.sources.length>=2&&new Set(combined.sources).size===combined.sources.length&&
   combined.sources.every(s=>['Bybit XAUUSDT perpetual','Binance XAUUSDT perpetual','Binance PAXG/USDT proxy','Kraken PAXG/USD proxy'].includes(s))&&
   combined.sources.some(s=>s.includes('XAUUSDT perpetual'))&&
   Number.isFinite(combined.delta)&&((combined.strongSide==='BUY'&&combined.state==='BUY'&&combined.delta!>=35)||
    (combined.strongSide==='SELL'&&combined.state==='SELL'&&combined.delta!<=-35))?combined.strongSide:'WAIT';
 const evidenceRank=(c:Candidate)=>{
   const tail=bars.slice(-3);
   const same=tail.filter(b=>c.side==='BUY'?
     b.close-b.open>atr*.12:b.open-b.close>atr*.12).length;
   const against=tail.filter(b=>c.side==='BUY'?
     b.open-b.close>atr*.12:b.close-b.open>atr*.12).length;
   // Ranking score is not probability of a winning trade.
   const structural={
     PRESSURE:1.0,SWEEP:1.3,COMPRESSION:1.4,RECLAIM:1.5,
     MICRO:1.25,COIL:1.3,ZONE:-3,PULLBACK:1.6,
     PROFILE:1.45,STRUCTURE:1.65
   }[c.setupKind];
   const remaining=Math.abs(c.trigger-price);
   const m1=input.m1Side==='WAIT'||!input.m1Side?0:
     input.m1Side===c.side?1.1:-.95;
   const m15=input.m15Side==='WAIT'||!input.m15Side?0:
     input.m15Side===c.side?1.0:-1.2;
   const flowVote=flowSide==='WAIT'?0:flowSide===c.side?1.2:-1.5;
   const sweepVote=sweptSide==='WAIT'?0:sweptSide===c.side?1.1:-1.6;
   const bodyVote=same>=2?1:against>=2?-1:0;
   const buy=c.side==='BUY';
   const obstacleDistances=zones.filter(z=>demand(z)!==buy)
     .map(z=>buy?z.low-c.trigger:c.trigger-z.high).filter(d=>d>0);
   const riskFromBreak=Math.abs(c.trigger-c.invalidation);
   const nearest=Math.min(...obstacleDistances);
   // In a contest prefer the setup with space after its trigger. Unknown
   // zones give no advantage and a distant target cannot erase a nearer wall.
   const roomVote=Number.isFinite(nearest)&&riskFromBreak>0?
     Math.min(0,nearest/riskFromBreak-1):0;
   const nearVote=remaining<=atr*.52?.6:0;
   // ML is a small ranking hint only on the same completed M1 snapshot.
   // It cannot create a candidate, remove a veto or certify flow.
   const ml=input.localMl;
   const vote=ml?.asOf===sourceAt&&ml.tradeAuthorized===false&&
     ml.m1.status==='HISTORICAL_EDGE'&&ml.m1.validationCount>=60&&ml.m1.validationHits>=ml.m1.baselineHits+4&&
     ml.m1.side!=='WAIT'?ml.m1.side===c.side?.3:-.3:0;
   return structural+m1+m15+flowVote+sweepVote+bodyVote+nearVote+roomVote+vote+
     (c===assistedReversal?.45:0)+(btcConsensus==='WAIT'?0:btcConsensus===c.side?.45:-.45)+
     (c===goldRetest?.65:0)+(combinedSide==='WAIT'&&input.scope.startsWith('GOLD:')&&goldTapeSide!=='WAIT'?
       (goldTapeSide===c.side?.45:-.45):0)+
     (combinedSide!=='WAIT'||acceleration==='WAIT'||absorption!=='WAIT'?0:acceleration===c.side?.3:-.3)+
     (c===assistedReversal&&(absorption===c.side||depthSide===c.side)?.8:0)+(combinedSide==='WAIT'?0:combinedSide===c.side?.45:-.45);
 };
 const ranked=viable.map((c,index)=>({c,index,rank:evidenceRank(c)}))
   .sort((a,b)=>b.rank-a.rank||a.index-b.index);
 const chosen=ranked[0]?.c;
 if(!chosen)return prior;
 ({side,setupKind,trigger,invalidation,reason}=chosen);
 if(combinedSide!=='WAIT')reason+=' · إجماع سيولة الذهب المجمعة '+(combinedSide===side?'مؤيد':'معارض')+' (ترجيح فقط)';
 if(acceleration!=='WAIT'&&absorption==='WAIT')
   reason+=' · تسارع تنفيذ بديل '+(acceleration===side?'مؤيد':'معارض');
 if(input.scope.startsWith('GOLD:')&&goldTapeSide!=='WAIT')
   reason+=' · ضغط تنفيذ الذهب البديل '+(goldTapeSide===side?'مؤيد':'معارض')+' (ترجيح فقط)';
 if(btcConsensus!=='WAIT')reason+=' · تنفيذ Coinbase/Kraken '+(btcConsensus===side?'مؤيد':'معارض')+' (ترجيح فقط)';
 if(input.localMl?.asOf===sourceAt&&input.localMl.tradeAuthorized===false&&
    input.localMl.m1.status==='HISTORICAL_EDGE'&&input.localMl.m1.validationCount>=60&&
    input.localMl.m1.validationHits>=input.localMl.m1.baselineHits+4&&input.localMl.m1.side!=='WAIT')
   reason+=' · ML محلي تاريخي '+(input.localMl.m1.side===side?'مؤيد':'معارض')+' (ترجيح بحثي فقط)';
 // Prospective consensus is counted by DISTINCT detector types, not the
 // number of correlated labels produced by the same few M1 candles.
 // The closest opposite direction, not the arbitrary second row, measures
 // true ambiguity in the winner. All figures are quality evidence, NOT P(win).
 const contrary=ranked.find(r=>r.c.side!==side);
 const selectionMargin=contrary?ranked[0].rank-contrary.rank:null;
 const selectionAgreement=ranked.some(r=>r!==ranked[0]&&
   r.c.side===side&&r.c.setupKind!==chosen.setupKind);
 const selectionConflict=selectionMargin!=null&&selectionMargin<.8;
 if(selectionAgreement)
   reason+=' · نموذجان مختلفان يؤيدان الاتجاه (ليس تأكيدًا مستقلًا من بورصة)';
 if(contrary)
   reason+=' · نموذج عكسي مرصود بفارق '+selectionMargin!.toFixed(1)+
     (selectionConflict?'؛ الإعداد متنازع عليه':'؛ الترجيح أوضح')+
     ' (ليس احتمال نجاح)';
 if(!side||![trigger,invalidation].every(Number.isFinite))return prior;
 // A recent directional displacement is a veto on fresh countertrend arming.
 // Reversal monitoring at a historical zone stays observable; a BUY/SELL
 // preparation needs new closed-bar evidence AFTER the impulse has ended.
 if(setupKind!=='ZONE'&&closedImpulse!=='WAIT'&&side!==closedImpulse)
   return prior;
 const executedTapeAligned=Boolean(freshTape&&tape?.side===side&&
   tape.trigger===trigger&&tape.invalidation===invalidation);
 // A same-venue flow/profile contradiction or fresh M15 sweep can veto setup
 // BEFORE it is armed. Missing depth/profile does not fabricate a positive vote.
 if((flowSide!=='WAIT'&&flowSide!==side)||
    (sweptSide!=='WAIT'&&sweptSide!==side))return prior;
 if(flowSide===side){
   reason+=flow!.quality==='EXECUTED_SAMPLE'?
     ' · دلتا الصفقات وPOC من نفس المصدر':
     ' · POC ونشاط عمق وسيط MT5 استرشادي';
 }else if(!executedTapeAligned)reason+=' · Order Flow المنفذ غير مؤكد';
 if(sweptSide===side)reason+=' · سحب سيولة M15 مغلق يدعم الاتجاه';
 // Evidence count is a qualitative checklist, NEVER a win probability.
 // Absent real DOM cannot earn a flow point or block price-only analysis.
 const last3=bars.slice(-3);
 const shortHeight=Math.max(...last3.map(b=>b.high))-
   Math.min(...last3.map(b=>b.low));
 const older=bars.slice(-16,-4);
 const observedEdge=side==='BUY'?Math.max(...older.map(b=>b.high)):
   Math.min(...older.map(b=>b.low));
 const directionalClose=side==='BUY'?
   last.close>bars.at(-3)!.close+atr*.09:
   last.close<bars.at(-3)!.close-atr*.09;
 // Closed-body pressure is information from the already available M1 bars.
 // Count it as ONE quality vote (or a soft deduction), not a new entry gate.
 // Do not treat a wick, missing flow, or daily VIX as executed order flow.
 const sameBodies=last3.filter(b=>side==='BUY'?
   b.close-b.open>atr*.12:b.open-b.close>atr*.12).length;
 const opposedBodies=last3.filter(b=>side==='BUY'?
   b.open-b.close>atr*.12:b.close-b.open>atr*.12).length;
 const candlePressureVote=sameBodies>=2&&opposedBodies<=1?1:
   opposedBodies>=2&&sameBodies<=1?-1:0;
 if(candlePressureVote>0)reason+=' · ضغط إغلاقات M1 يؤيد الاتجاه';
 if(candlePressureVote<0)reason+=' · ضغط إغلاقات M1 يعاكس الترصد';

 const localContinuation=setupKind==='PULLBACK'&&context===localTrend&&
   localTrend!=='WAIT'&&m15Direction==='WAIT'&&flowSide==='WAIT'&&
   (input.m1Side==null||input.m1Side==='WAIT'||input.m1Side===side);
 const priceEvidenceScore=Math.max(0,Math.min(10,2+
   // Prior closed impulse + distinct counter-bars is one technical vote,
   // never a synthetic exchange-flow vote or claimed win probability.
   (localContinuation?1:0)+(executedTapeAligned&&flowSide==='WAIT'?1:0)+
   (shortHeight>0&&shortHeight<=atr*1.65?1:0)+
   (Math.abs(trigger-price)<=atr*.65?1:0)+
   (directionalClose?1:0)+
   (Math.abs(observedEdge-trigger)<=atr*.55?1:0)+
   (input.m1Side===side?1:0)+
   (input.m15Side===side?1:0)+
   (flowSide===side?1:0)+
   (sweptSide===side?1:0)+candlePressureVote));
 // New MICRO setup is admitted from at least four independent checklist
 // points; existing confirmed compression/sweep plans retain their rules.
 if(setupKind==='MICRO'&&priceEvidenceScore<4)return prior;
 // News/sentiment cannot qualify a weak price setup on their own.
 const newsAdjustment=contextFresh&&ctx!.newsSide!=='WAIT'?(ctx!.newsSide===side ? .5 : -.5):0;
 const stressed=contextFresh&&(ctx!.stress||ctx!.newsRisk>=75);
 const regimeAdjustment=stressed?(setupKind==='PULLBACK'||setupKind==='PROFILE' ? .5 : -.5):0;
 // A weak near-tie must not masquerade as a high-confidence signal.
 // Keep watching/arming rather than blanket-blocking price analysis.
 const agreementAdjustment=selectionAgreement?.5:0;
 const conflictAdjustment=selectionConflict?-1.5:0;
 const evidenceScore=Math.max(0,Math.min(10,
   priceEvidenceScore+newsAdjustment+regimeAdjustment+
   agreementAdjustment+conflictAdjustment));
 const localStructureAligned=
   input.m1Side===side&&priceEvidenceScore>=6&&
     ['PULLBACK','RECLAIM','COMPRESSION','PROFILE','STRUCTURE'].includes(setupKind)||
   // Existing two-quote activation and target/risk checks remain mandatory.
   localContinuation&&priceEvidenceScore>=4&&!selectionConflict||
   executedTapeAligned&&priceEvidenceScore>=4&&!selectionConflict;
 if(executedTapeAligned)reason+=' · تنفيذات حقيقية حديثة من نفس المنصة، بعينة غير مكتملة';
 if(localContinuation)reason+=' · استكمال اتجاه M1 بعد تصحيح مغلق؛ M15 محايد، رصد فني وليس تدفقًا منفذًا';
 if(contextFresh)reason+=' · '+ctx!.reason;
 reason+=' · أدلة '+evidenceScore+'/10 (ليست نسبة نجاح)';
 const remaining=side==='BUY'?trigger-price:price-trigger;
 const risk=side==='BUY'?price-invalidation:invalidation-price;
 // Must be first observed BEFORE crossing, near a defined level. Reject a
 // setup already touched by any later/current observed candle, even on pullback.
 const touched=rows.some((b:Bar)=>b.time>=sourceAt&&(side==='BUY'?b.high>=trigger:b.low<=trigger))||
   (Array.isArray(input.bars)?input.bars:[]).some((b:Bar)=>b&&Number.isFinite(b.time)&&
     b.time>=sourceAt&&b.time<=now&&Number.isFinite(b.high)&&Number.isFinite(b.low)&&
     (side==='BUY'?b.high>=trigger:b.low<=trigger));
 if(remaining<=0||remaining>armReach(side)||risk<=0||touched)return prior;
 // Freeze nearby observed price objectives for EVERY setup, not just the
 // pressure detector's side. Never synthesize a profit target from ATR.
 const watchFresh=input.watch?.ready&&input.watch.asOf!=null&&
   input.watch.asOf<=now&&now-input.watch.asOf<=3600000;
 const levelPrices=watchFresh?(side==='BUY'?input.watch!.upper:input.watch!.lower)
   .map(l=>l.price):[];
 const ahead=(level:number)=>side==='BUY'?level>trigger!:level<trigger!;
 const opposingEdges=zones.filter(z=>demand(z)!==(side==='BUY'))
   .map(z=>side==='BUY'?z.low:z.high).filter(ahead);
 const magnet=side==='BUY'?liq?.above:liq?.below;
 if(liq?.ready&&liq.sourceAt!=null&&liq.sourceAt<=now&&now-liq.sourceAt<=3600000&&
   magnet&&magnet.lastConfirmedAt<=liq.sourceAt&&Number.isFinite(magnet.price)&&ahead(magnet.price))
   opposingEdges.push(magnet.price);
 const targetPrices=[...(op.side===side?op.targets:[]),...levelPrices,
   ...(setupKind==='PROFILE'&&flow?.poc!=null?[flow.poc]:[]),
   ...bars.slice(0,-2).map(b=>side==='BUY'?b.high:b.low)]
   .filter(t=>Number.isFinite(t)&&(side==='BUY'?t>trigger+atr*.1:t<trigger-atr*.1));
 // Keep even a nearby opposing edge: qualification measures room to the FIRST objective.
 targetPrices.push(...opposingEdges);
 targetPrices.sort((a,b)=>side==='BUY'?a-b:b-a);
 const targets:number[]=[];
 for(const target of targetPrices)
   if(!targets.some(t=>Math.abs(t-target)<atr*.1))targets.push(target);
 if(scout&&setupKind!=='ZONE'){
   // Keep the actual nearest objective; never move it or the stop to pass.
   const room=Math.abs(targets[0]-trigger);
   if(chosen===liveBox&&room<Math.abs(trigger-invalidation))return prior;
   if(selectionConflict||!Number.isFinite(room)||room<Math.max(spread,atr*.10)||
      room>atr*1.25)return prior;
   reason+=scout.spread==null?' · فحص المسافة والإبطال، السبريد غير متاح':' · فحص السبريد والمسافة والإبطال قبل الكسر';
 }
 return {scope:input.scope,side,scout:!!scout,approach:chosen===approach||chosen===liveBox,phase:setupKind==='ZONE'?'OBSERVING':'ARMED',
   sourceAt,armedAt:now,expiresAt:now+180000,
   trigger,invalidation,atr,priceAt:price,lastPrice:price,lastAt:now,triggeredAt:null,
   crossedAt:null,crossedQuoteAt:null,crossedPrice:null,retestAt:null,score:evidenceScore,setupKind,
   trendSide:input.m15Side??'WAIT',flowAligned:flowSide===side||executedTapeAligned,localStructureAligned,
   contextNote:contextFresh?ctx!.reason:undefined,
   selectionMargin,selectionAgreement,selectionConflict,
   targets:targets.slice(0,3),reason};
}
export function earlySetupOpportunity(state:EarlySetup|null):LiveOpportunity{
 const active=state?.phase==='ARMED'||state?.phase==='TRIGGERED';
 const opposed=state?.trendSide!=null&&state.trendSide!=='WAIT'&&state.trendSide!==state.side;
 const context:LiveOpportunity['m15Context']=opposed?'OPPOSED':
   state?.trendSide===state?.side&&state!=null?'ALIGNED':'NEUTRAL';
 const direction=state?.side==='BUY'?1:-1;
 const risk=state?direction*(state.priceAt-state.invalidation):0;
 const reward=state?.targets.length?direction*(state.targets[0]-state.priceAt):0;
 const qualified=state?.phase==='TRIGGERED'&&!state.scout&&state.liveReversalAt==null&&!opposed&&
   (context==='ALIGNED'||state.flowAligned===true||state.localStructureAligned===true)&&
   (state.score??0)>=4&&state.selectionConflict!==true&&
   risk>0&&risk<=state.atr*3&&
   reward>=risk&&reward<=state.atr*4;
 return {phase:state?.phase==='OBSERVING'?'WATCH':
   state?.phase==='ARMED'?(state.crossedAt!=null?'TESTING':'PREPARE'):
   state?.phase==='TRIGGERED'?'BREAK_CONFIRMED':
   state?'CANCELLED':'WATCH',side:active?state!.side:'WAIT',
   trigger:state?.trigger??null,invalidation:state?.invalidation??null,
   targets:active?state!.targets:[],sourceAt:state?.triggeredAt??state?.sourceAt??null,
   strength:state?.score==null?0:state.score*10,higherFrame:'NEUTRAL',m15Context:context,
   setupKind:state?.setupKind,
   quality:qualified?'SETUP':opposed?'COUNTERTREND':'OBSERVATION',
   reason:state?.reason??'انتظار إعداد قبل الحركة؛ الزخم وحده لا يصدر شراء أو بيع',
   targetNote:'مستويات مراقبة ثابتة، وليست ضمان وصول',tradeEligible:false};
}

// Keep the confirmation lifecycle independent of the price scout. Neither
// a new alert nor a rejected alert can qualify a different legacy trigger.
export function selectEarlyDisplay(confirmation:EarlySetup|null,watch:EarlySetup|null){
 if(confirmation?.phase==='TRIGGERED'&&earlySetupOpportunity(confirmation).quality==='SETUP')
   return confirmation;
 return watch;
}
