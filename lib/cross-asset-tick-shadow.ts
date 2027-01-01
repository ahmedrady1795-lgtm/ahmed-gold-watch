/** Forward research only. The observer receives quotes already fetched by the
 * dashboard; it never fetches markets, sends orders, supplies signals to an
 * execution engine, or claims fills. A reference BBO is not Exness execution. */
type Quote={at:number;price:number;bid:number|null;ask:number|null;source:string;live?:boolean};
type CheckedQuote={at:number;bid:number;ask:number;mid:number;source:string};
type Pair={at:number;gold:CheckedQuote;btc:CheckedQuote};
type Direction='BTC_TO_GOLD'|'GOLD_TO_BTC';
type Sign=-1|0|1;
type Reason='CLOSED'|'MISSING'|'STALE'|'SKEW'|'DUPLICATE';
type Outcome={seconds:number;status:'PENDING'|'OBSERVED'|'UNKNOWN';observedAt:number|null;
 moveBps:number|null;quotedBps:number|null;hit:boolean|null;baselineHit:boolean|null;flat:boolean;reason:string|null};
type Observation={id:string;direction:Direction;issuedAt:number;sign:Sign;prior:Sign;
 goldSource:string;btcSource:string;goldQuoteAt:number;btcQuoteAt:number;entry:CheckedQuote;leaderBps:number;followerBps:number;outcomes:Outcome[]};
export type CrossTickShadowState={history:Pair[];events:Observation[];attempts:number;accepted:number;
 rejected:Record<Reason,number>;disruptions:{SOURCE_CHANGE:number;GAP:number};firstAt:number|null;lastAttemptAt:number;lastIssuedAt:number};
const HORIZONS=[5,15,30,60,120] as const,AGE=2000,SKEW=1000,GAP=5000;
const COOLDOWN=122000;
const sign=(n:number):Sign=>n>0?1:n<0?-1:0;
const pct=(n:number,d:number)=>d?Number((100*n/d).toFixed(2)):null;
const bps=(from:number,to:number)=>(Math.log(to)-Math.log(from))*10000;
const mean=(x:number[])=>x.length?Number((x.reduce((a,b)=>a+b,0)/x.length).toFixed(4)):null;
export const emptyCrossTickShadow=():CrossTickShadowState=>({history:[],events:[],attempts:0,accepted:0,
 rejected:{CLOSED:0,MISSING:0,STALE:0,SKEW:0,DUPLICATE:0},disruptions:{SOURCE_CHANGE:0,GAP:0},
 firstAt:null,lastAttemptAt:0,lastIssuedAt:0});
function checked(q:Quote|null|undefined,now:number):{quote:CheckedQuote|null;reason:'MISSING'|'STALE'|null}{
 if(!q||!Number.isFinite(q.at)||!Number.isFinite(q.price)||q.price<=0||typeof q.source!=='string'||!q.source.trim()||
  typeof q.bid!=='number'||typeof q.ask!=='number'||!Number.isFinite(q.bid)||!Number.isFinite(q.ask)||
  q.bid<=0||q.ask<q.bid)return {quote:null,reason:'MISSING'};
 if(q.live!==true||q.at>now||now-q.at>AGE)return {quote:null,reason:'STALE'};
 return {quote:{at:q.at,bid:q.bid,ask:q.ask,mid:q.bid+(q.ask-q.bid)/2,source:q.source},reason:null};
}
const sameSource=(p:Pair,e:Observation)=>p.gold.source===e.goldSource&&p.btc.source===e.btcSource;
const assetQuote=(p:Pair,d:Direction)=>d==='BTC_TO_GOLD'?p.gold:p.btc;
function unknown(e:Observation,reason:string,now:number){
 for(const o of e.outcomes)if(o.status==='PENDING')Object.assign(o,{status:'UNKNOWN',observedAt:now,reason});
}
function expire(state:CrossTickShadowState,now:number){
 for(const e of state.events)for(const o of e.outcomes)
  if(o.status==='PENDING'&&now>e.issuedAt+o.seconds*1000+AGE)Object.assign(o,{status:'UNKNOWN',observedAt:now,reason:'NO_SYNCHRONIZED_QUOTE_AT_HORIZON'});
}
function settle(state:CrossTickShadowState,p:Pair){
 for(const e of state.events){
  if(!sameSource(p,e)){unknown(e,'SOURCE_CHANGE',p.at);continue;}
  for(const o of e.outcomes){
   if(o.status!=='PENDING'||p.at<e.issuedAt+o.seconds*1000)continue;
   if(p.at>e.issuedAt+o.seconds*1000+AGE){Object.assign(o,{status:'UNKNOWN',observedAt:p.at,reason:'LATE_QUOTE'});continue;}
   const q=assetQuote(p,e.direction);
   // Require both the observation clock AND the follower provider clock to
   // have advanced at least the stated horizon. A fresh but delayed tick
   // from before the target cannot prematurely settle an observation.
   if(q.at<e.entry.at+o.seconds*1000)continue;
   const move=bps(e.entry.mid,q.mid),side=sign(move);
   const executable=e.sign>0?(q.bid-e.entry.ask):(e.entry.bid-q.ask);
   const quotedBps=executable/e.entry.mid*10000;
   if(!Number.isFinite(move)||!Number.isFinite(quotedBps)){Object.assign(o,{status:'UNKNOWN',observedAt:p.at,reason:'INVALID_PRICE_MATH'});continue;}
   Object.assign(o,{status:'OBSERVED',observedAt:p.at,moveBps:e.sign*move,
    quotedBps,hit:side===0?null:e.sign===side,
    baselineHit:side===0||e.prior===0?null:e.prior===side,flat:side===0});
  }
 }
}
function point(history:Pair[],at:number){
 for(let i=history.length-1;i>=0;i--)if(history[i].at<=at)return at-history[i].at<=2000?history[i]:null;
 return null;
}
function sigma(x:number[]){
 const m=x.reduce((a,b)=>a+b,0)/x.length;
 return Math.sqrt(x.reduce((a,b)=>a+(b-m)**2,0)/(x.length-1));
}
function maybeIssue(state:CrossTickShadowState,p:Pair){
 if(state.lastIssuedAt&&p.at-state.lastIssuedAt<COOLDOWN)return;
 const prior:Pair[]=[];
 // Eight non-overlapping historical five-second returns, ending at the
 // previous anchor; current impulse never contributes to the normalizer.
 for(let i=1;i<=9;i++){const q=point(state.history,p.at-i*5000);if(!q||prior.at(-1)?.at===q.at)return;prior.push(q);}
 const past=prior.slice(0,-1).map((a,i)=>({gold:bps(prior[i+1].gold.mid,a.gold.mid),btc:bps(prior[i+1].btc.mid,a.btc.mid)}));
 const sg=sigma(past.map(x=>x.gold)),sb=sigma(past.map(x=>x.btc));
 if(!Number.isFinite(sg)||!Number.isFinite(sb)||sg<1e-6||sb<1e-6)return;
 const dg=bps(prior[0].gold.mid,p.gold.mid),db=bps(prior[0].btc.mid,p.btc.mid);
 let direction:Direction,lead:number,follow:number;
 if(Math.abs(db)>=2*sb&&Math.abs(dg)<=.5*sg){direction='BTC_TO_GOLD';lead=db;follow=dg;}
 else if(Math.abs(dg)>=2*sg&&Math.abs(db)<=.5*sb){direction='GOLD_TO_BTC';lead=dg;follow=db;}
 else return;
 const observation:Observation={id:[p.at,direction,p.gold.source,p.btc.source].join('|'),direction,issuedAt:p.at,sign:sign(lead),prior:sign(follow),
  goldSource:p.gold.source,btcSource:p.btc.source,goldQuoteAt:p.gold.at,btcQuoteAt:p.btc.at,entry:{...assetQuote(p,direction)},leaderBps:lead,followerBps:follow,
  outcomes:HORIZONS.map(seconds=>({seconds,status:'PENDING',observedAt:null,moveBps:null,quotedBps:null,hit:null,baselineHit:null,flat:false,reason:null}))};
 state.events.push(observation);state.events=state.events.slice(-300);state.lastIssuedAt=p.at;
}
/** now is the server observation time, not provider event time. No delayed
 * observation can be retroactively assigned to a past horizon. */
export function observeCrossTick(state:CrossTickShadowState,now:number,gold:Quote|null|undefined,btc:Quote|null|undefined,marketOpen:boolean){
 if(!Number.isFinite(now)||now<=state.lastAttemptAt)return;
 state.lastAttemptAt=now;state.attempts++;expire(state,now);
 if(!marketOpen){
  state.rejected.CLOSED++;state.history=[];for(const e of state.events)unknown(e,'MARKET_CLOSED',now);return;
 }
 const g=checked(gold,now),b=checked(btc,now);
 if(!g.quote||!b.quote){state.rejected[g.reason==='STALE'||b.reason==='STALE'?'STALE':'MISSING']++;return;}
 if(Math.abs(g.quote.at-b.quote.at)>SKEW){state.rejected.SKEW++;return;}
 const last=state.history.at(-1);
 if(last&&(g.quote.at<=last.gold.at||b.quote.at<=last.btc.at)){state.rejected.DUPLICATE++;return;}
 const p={at:now,gold:g.quote,btc:b.quote};
 if(last&&(last.gold.source!==p.gold.source||last.btc.source!==p.btc.source||p.at-last.at>GAP)){
  const reason=last.gold.source!==p.gold.source||last.btc.source!==p.btc.source?'SOURCE_CHANGE':'GAP';
  state.disruptions[reason]++;state.history=[];for(const e of state.events)unknown(e,reason,now);
 }
 state.firstAt??=now;state.accepted++;
 state.history=[...state.history.filter(x=>now-x.at<=60000),p].slice(-100);
 settle(state,p);maybeIssue(state,p);
}
export function summarizeCrossTick(state:CrossTickShadowState,now:number,marketOpen:boolean){
 const last=state.history.at(-1),observation=state.events.at(-1);
 // A stored pair's provider clocks age after receipt. Do not use a 5s
 // receipt-only TTL to keep a quote labeled recent beyond the 2s policy.
 const freshUntil=last?Math.min(last.gold.at,last.btc.at)+AGE:null;
 const pairFresh=Boolean(marketOpen&&Number.isFinite(now)&&last&&freshUntil!=null&&
   now>=last.at&&now<=freshUntil&&now-last.at<=AGE);
 const lastObservation=observation?{
  direction:observation.direction,issuedAt:observation.issuedAt,
  leaderChangeBps:Number(observation.leaderBps.toFixed(4)),
  followerChangeBps:Number(observation.followerBps.toFixed(4)),
  goldSource:observation.goldSource,btcSource:observation.btcSource,goldQuoteAt:observation.goldQuoteAt,btcQuoteAt:observation.btcQuoteAt,
  pendingHorizons:observation.outcomes.filter(o=>o.status==='PENDING'&&now<=observation.issuedAt+o.seconds*1000+AGE).length,
  current:pairFresh&&last!=null&&sameSource(last,observation)&&
    observation.outcomes.some(o=>o.status==='PENDING'&&now<=observation.issuedAt+o.seconds*1000+AGE)
 }:null;
 const results=(['BTC_TO_GOLD','GOLD_TO_BTC'] as Direction[]).flatMap(direction=>HORIZONS.map(seconds=>{
  const rows=state.events.filter(e=>e.direction===direction).map(e=>({issuedAt:e.issuedAt,outcome:e.outcomes.find(o=>o.seconds===seconds)!}));
  const observed=rows.filter(x=>x.outcome.status==='OBSERVED').map(x=>x.outcome);
  const directional=observed.filter(o=>o.hit!=null),hits=directional.filter(o=>o.hit).length;
  const paired=directional.filter(o=>o.baselineHit!=null),pairHits=paired.filter(o=>o.hit).length,baselineHits=paired.filter(o=>o.baselineHit).length;
  const unknown=rows.filter(x=>x.outcome.status==='UNKNOWN'||x.outcome.status==='PENDING'&&now>x.issuedAt+seconds*1000+AGE).length;
  return {direction,seconds,issued:rows.length,observed:observed.length,directional:directional.length,hits,
   accuracyPct:pct(hits,directional.length),flat:observed.filter(o=>o.flat).length,paired:paired.length,pairedHits:pairHits,baselineHits,
   unknown,pending:rows.length-observed.length-unknown,quotedPositive:observed.filter(o=>Number(o.quotedBps)>0).length,
   meanQuotedBps:mean(observed.map(o=>o.quotedBps!).filter(Number.isFinite)),qualified:false as const};
 }));
 return {scope:'PROSPECTIVE_REFERENCE_QUOTES_ONLY' as const,tradeAuthorized:false as const,checkedAt:now,lastObservation,persistence:'PROCESS_MEMORY_NOT_DURABLE' as const,
  status:!marketOpen?'MARKET_CLOSED':!pairFresh?'NO_FRESH_SYNCHRONIZED_PAIR':'COLLECTING',
  coverage:{attempts:state.attempts,acceptedPairs:state.accepted,rejected:{...state.rejected},disruptions:{...state.disruptions},firstAt:state.firstAt,lastPairAt:last?.at??null,
   goldSource:last?.gold.source??null,btcSource:last?.btc.source??null,dollarSource:null,freshUntil:pairFresh?freshUntil:null},
  policy:{maxEvents:300,maxQuoteAgeMs:AGE,maxQuoteSkewMs:SKEW,maxPairGapMs:GAP,lookbackReturns:8,impulseSeconds:5,
   leaderMinZ:2,followerMaxZ:.5,cooldownSeconds:COOLDOWN/1000},results};
}
