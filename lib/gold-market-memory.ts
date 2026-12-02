import {assessPrewave,type PrewaveDecision,type PrewaveFlow} from './sniper-prewave.ts';
import {analyzeIctH4,assessIctDecision,type IctDecision} from './ict-h4-context.ts';
import {goldOpeningRegime,type GoldRegime,type OpeningSide} from './gold-opening-call.ts';
import {acceptGoldPulse} from './gold-tick-quality.ts';
import {goldQuoteMatchesCandles} from './gold-preparation-lead.ts';
import type {GoldCombinedLiquidity} from './gold-liquidity-meter.ts';
import {captureGoldEdge,settleGoldEdge,goldEdgeReport,type EdgePlan,type EdgeResult} from './gold-edge-challenge.ts';
import {captureGoldVariants,settleGoldVariants,goldVariantReport,type Variant} from './gold-edge-variants.ts';
import type {ExtraGoldReading} from './gold-extra-venues.ts';
import {validLateEntry,goldEntryTimingReport,type EntryTimingQuote} from './gold-entry-timing.ts';
import {capturePriceSetupAudit,priceSetupAuditReport,type PriceSetupAudit} from './gold-price-setup-audit.ts';
import {assessUnifiedGold,settleUnifiedGold,unifiedGoldReport,type UnifiedDecision} from './gold-unified-decision.ts';
type Bar={time:number;open:number;high:number;low:number;close:number};
type Side='BUY'|'SELL'|'FLAT';
export type MarketMemoryRow={
 target:number;observedAt:number;source:string;quoteAt:number;mid:number;spread:number|null;
 regime:GoldRegime;baseline:OpeningSide;trend:OpeningSide;atr:number;
 flowAt:number|null;flowDelta:number|null;fastDelta:number|null;flowSources:number;flowSide:OpeningSide;
 ictShadow?:IctDecision;
 edgePlan?:EdgePlan;edgeResult?:EdgeResult;edgeVariants?:Variant[];unifiedDecision?:UnifiedDecision;lateEntryQuote?:EntryTimingQuote;priceSetupAudit?:PriceSetupAudit;
 prewave?:PrewaveDecision;
 compressionShadow?:{version:'COMPRESSION_CHALLENGER_V1';side:'BUY'|'SELL';basis:'PERSISTENT_PROXY'|'INVERSE_BODY';issuedAt:number};
 session:string;outcome:'PENDING'|'UNKNOWN'|'SETTLED';settledAt?:number;
 open?:number;close?:number;high?:number;low?:number;direction?:Side;
 moveAtr?:number;buyReachAtr?:number;sellReachAtr?:number;firstThreshold?:'BUY'|'SELL'|'AMBIGUOUS'|'NONE';firstMinute?:number|null;
};
const validBar=(b:any,now:number):b is Bar=>b&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&
 b.time%60000===0&&b.time+60000<=now-3000&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
function barsAt(raw:unknown,now:number){
 const map=new Map<number,Bar>();
 if(!Array.isArray(raw))return map;
 const rejected=new Set<number>();
 for(const b of raw){
   if(!validBar(b,now)||rejected.has(b.time))continue;
   const p=map.get(b.time);
   if(p&&[p.open,p.high,p.low,p.close].some((v,i)=>v!==[b.open,b.high,b.low,b.close][i])){
     map.delete(b.time);rejected.add(b.time);continue;
   }
   map.set(b.time,b);
 }
 return map;
}
export function marketSessionBucket(at:number){
 const h=new Date(at).getUTCHours();
 return h<7?'ASIA_UTC':h<13?'EUROPE_UTC':h<17?'OVERLAP_UTC':h<22?'US_UTC':'LATE_UTC';
}
/** Historical ticks must have been fresh at receipt, not at the final
 * decision time. The prewave engine separately limits the sequence to 20s,
 * requires the current tick to be fresh, and rejects duplicate timestamps. */
export function prewaveObservedQuotes(previous:readonly any[],quote:any,now:number){
 return [...previous.slice(-2),quote].map((q,i,rows)=>{
   const received=Number(q?.fetchedAt);
   const v=q?.source===quote?.source&&q?.ok===true&&Number.isFinite(received)&&received<=now&&
     now-received<=20000?acceptGoldPulse(q,i===rows.length-1?now:received):null;
   return v&&v.sourceTime<=received&&now-v.sourceTime<=20000?
     {at:v.sourceTime,price:v.price}:{at:NaN,price:NaN};
 });
}
export function captureMarketMemory(now:number,source:string,raw:unknown,quote:any,flow:GoldCombinedLiquidity,frames?:{h1?:unknown;m5?:unknown},pre?:{quotes:readonly any[];priorFlow?:PrewaveFlow|null;news?:any;extras?:readonly ExtraGoldReading[]}):MarketMemoryRow|null{
 const target=(Math.floor(now/300000)+1)*300000;
 if(target-now>30000||target-now<1000||!goldQuoteMatchesCandles(quote?.source,source))return null;
 const tick=acceptGoldPulse(quote,now);
 if(!tick||tick.sourceTime>now||now-tick.sourceTime>10000)return null;
 const bars=[...barsAt(raw,now).values()].sort((a,b)=>a.time-b.time).slice(-16);
 if(bars.length!==16||bars.at(-1)!.time!==target-120000||bars.some((b,i)=>i>0&&b.time-bars[i-1].time!==60000))return null;
 const ranges=bars.slice(1).map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-bars[i].close),Math.abs(b.low-bars[i].close)));
 const atr=ranges.reduce((a,b)=>a+b,0)/ranges.length;
 if(!Number.isFinite(atr)||atr<=0)return null;
 const r=goldOpeningRegime(bars,now);
 const flowFresh=flow.asOf!=null&&flow.asOf<=now&&now-flow.asOf<=10000&&flow.sources.length>0;
 const finitePct=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=100?v:null;
 // Experimental challenger only. Compare independent sustained proxy tape
 // with a separate contrarian last-body hypothesis in compression. Freeze
 // before the target; no access to the outcome or permission to trade.
 const delta=flowFresh?finitePct(flow.delta):null;
 const fast=flowFresh&&flow.fastBuyPct!=null?finitePct(flow.fastBuyPct*2-100):null;
 let compressionShadow:MarketMemoryRow['compressionShadow'];
 if(r.regime==='COMPRESSION'){
   const persistent=flowFresh&&new Set(flow.sources).size>=2&&
     flow.historyReady===true&&flow.state!=='CONFLICT'&&delta!==null&&fast!==null&&
     Math.abs(delta)>=25&&Math.abs(fast)>=25&&Math.sign(delta)===Math.sign(fast);
   if(persistent)compressionShadow={version:'COMPRESSION_CHALLENGER_V1',side:delta!>0?'BUY':'SELL',basis:'PERSISTENT_PROXY',issuedAt:now};
   else if(r.baseline!=='WAIT')compressionShadow={version:'COMPRESSION_CHALLENGER_V1',side:r.baseline==='BUY'?'SELL':'BUY',basis:'INVERSE_BODY',issuedAt:now};
 }
 const ictContext=frames?.h1?analyzeIctH4(frames.h1,now):undefined;
 const ictShadow=ictContext?assessIctDecision(ictContext,{now,price:tick.price,quoteAt:tick.sourceTime,sourceReady:true,m1:raw,m5:frames?.m5,flow}):undefined;
 const quotes=pre?prewaveObservedQuotes(pre.quotes,quote,now):[];
 const prewave=pre?assessPrewave({now,price:tick.price,quoteAt:tick.sourceTime,sourceReady:true,m1:raw,quotes,flow,priorFlow:pre.priorFlow,news:pre.news}):undefined;
 const spread=tick.bid!=null&&tick.ask!=null&&tick.ask>tick.bid?tick.ask-tick.bid:null;
 const edgePlan=captureGoldEdge({now,target,bars,mid:tick.price,atr,spread,baseline:r.baseline,flow,ict:ictShadow,ictStructureReady:ictContext?.ready===true});
 const edgeVariants=captureGoldVariants({now,target,bars,mid:tick.price,atr,spread,baseline:r.baseline,flow,ict:ictShadow,ictStructureReady:ictContext?.ready===true,extras:pre?.extras,priorFlow:pre?.priorFlow});
 const unifiedDecision=assessUnifiedGold({now,target,bars,mid:tick.price,atr,spread,baseline:r.baseline,flow,edge:edgePlan,variants:edgeVariants,ict:ictShadow,prewave});
 const priceSetupAudit=capturePriceSetupAudit({now,target,bars,mid:tick.price,atr,flow,ict:ictShadow,ictStructureReady:ictContext?.ready===true});
 return {target,observedAt:now,source,quoteAt:tick.sourceTime,mid:tick.price,edgePlan,edgeVariants,unifiedDecision,priceSetupAudit,
   ...(prewave?{prewave}:{}),
   ...(ictShadow?{ictShadow}:{}),
   ...(compressionShadow?{compressionShadow}:{}),
   spread,
   regime:r.regime,baseline:r.baseline,trend:r.trend,atr,
   flowAt:flowFresh?flow.asOf:null,flowDelta:flowFresh?finitePct(flow.delta):null,
   fastDelta:flowFresh&&flow.fastBuyPct!=null?finitePct(flow.fastBuyPct*2-100):null,
   flowSources:flowFresh?new Set(flow.sources).size:0,flowSide:flowFresh?flow.strongSide:'WAIT',
   session:marketSessionBucket(target),outcome:'PENDING'};
}
export function settleMarketMemory(rows:readonly MarketMemoryRow[],now:number,source:string,raw:unknown):MarketMemoryRow[]{
 const bars=barsAt(raw,now);
 return rows.map(r=>{
   if(r.outcome!=='PENDING'||now<r.target+303000)return r;
   const window=Array.from({length:5},(_,i)=>bars.get(r.target+i*60000));
   if(source!==r.source||window.some(b=>!b))return now>=r.target+900000?{...r,outcome:'UNKNOWN',settledAt:now}:r;
   const w=window as Bar[],open=w[0].open,close=w[4].close,high=Math.max(...w.map(b=>b.high)),low=Math.min(...w.map(b=>b.low));
   // First 1-ATR excursion is interval-censored to M1, not an exact tick.
   // If both sides cross in one minute, the first side is unknowable.
   let firstThreshold:MarketMemoryRow['firstThreshold']='NONE',firstMinute:number|null=null;
   for(let i=0;i<w.length;i++){
     const up=w[i].high>=open+r.atr,down=w[i].low<=open-r.atr;
     if(up||down){firstThreshold=up&&down?'AMBIGUOUS':up?'BUY':'SELL';firstMinute=i+1;break;}
   }
   const edgeResult=r.edgePlan?settleGoldEdge(r.edgePlan,r.target,w,now):null;
   return {...r,outcome:'SETTLED',settledAt:now,open,close,high,low,...(edgeResult?{edgeResult}:{}),...(r.edgeVariants?{edgeVariants:settleGoldVariants(r.edgeVariants,r.target,w,now)}:{}),...(r.unifiedDecision?{unifiedDecision:settleUnifiedGold(r.unifiedDecision,r.target,w,now)}:{}),
     direction:close>open?'BUY':close<open?'SELL':'FLAT',moveAtr:(close-open)/r.atr,
     buyReachAtr:(high-open)/r.atr,sellReachAtr:(open-low)/r.atr,firstThreshold,firstMinute};
 });
}
function validRow(r:any,now:number,sources:readonly string[]):r is MarketMemoryRow{
 if(!r||!Number.isSafeInteger(r.target)||r.target%300000!==0||
  !Number.isSafeInteger(r.observedAt)||r.observedAt>now||r.target-r.observedAt<1000||r.target-r.observedAt>30000||
  !(sources[0].startsWith('Kraken')?Number.isFinite(r.quoteAt)&&r.quoteAt>0&&r.quoteAt<=Number.MAX_SAFE_INTEGER:Number.isSafeInteger(r.quoteAt))||r.quoteAt>r.observedAt||r.observedAt-r.quoteAt>10000||
  !sources.includes(r.source)||
  ![r.mid,r.atr].every(n=>Number.isFinite(n)&&n>0)||
  !['PENDING','SETTLED','UNKNOWN'].includes(r.outcome))return false;
 if(r.outcome==='PENDING')return true;
 if(!Number.isSafeInteger(r.settledAt)||r.settledAt<r.target+303000||r.settledAt>now)return false;
 if(r.outcome==='UNKNOWN')return true;
 return [r.open,r.close,r.high,r.low].every(n=>Number.isFinite(n)&&n>0)&&
 r.high>=Math.max(r.open,r.close)&&r.low<=Math.min(r.open,r.close)&&
 r.direction===(r.close>r.open?'BUY':r.close<r.open?'SELL':'FLAT');
}
export const GOLD_MEMORY_LIMIT=7200;
function mergeMemoryForSources(now:number,sources:readonly string[],limit:number,...inputs:unknown[]):MarketMemoryRow[]{
 const map=new Map<string,MarketMemoryRow>();
 for(const input of inputs){
   if(!Array.isArray(input))continue;
   for(const r of input.slice(-limit)){
     if(!validRow(r,now,sources))continue;
     const key=r.source+'|'+r.target;
     const rawPrior=map.get(key);
     let prior=rawPrior;
     if(prior){
       if(prior.observedAt===r.observedAt&&prior.mid===r.mid&&prior.atr===r.atr&&prior.quoteAt===r.quoteAt&&!prior.lateEntryQuote&&validLateEntry(prior,r.lateEntryQuote)){
         prior={...prior,lateEntryQuote:r.lateEntryQuote};map.set(key,prior);
       }
       if(prior.outcome!=='PENDING'||r.outcome==='PENDING'||prior.observedAt!==r.observedAt||prior.mid!==r.mid||prior.atr!==r.atr)continue;
       map.set(key,{...prior,outcome:r.outcome,settledAt:r.settledAt,open:r.open,close:r.close,high:r.high,low:r.low,
       direction:r.direction,moveAtr:r.moveAtr,buyReachAtr:r.buyReachAtr,sellReachAtr:r.sellReachAtr,firstThreshold:r.firstThreshold,firstMinute:r.firstMinute,
         ...(prior.edgePlan&&r.edgePlan&&JSON.stringify(prior.edgePlan)===JSON.stringify(r.edgePlan)&&r.edgeResult?{edgeResult:r.edgeResult}:{}),
         ...(prior.edgeVariants?{edgeVariants:prior.edgeVariants.map(v=>{const x=r.edgeVariants?.find(q=>q.name===v.name&&JSON.stringify(q.plan)===JSON.stringify(v.plan));return x?.result?{...v,result:x.result}:v;})}:{}),
         ...(prior.unifiedDecision&&r.unifiedDecision&&JSON.stringify(prior.unifiedDecision.plan)===JSON.stringify(r.unifiedDecision.plan)&&r.unifiedDecision.result?{unifiedDecision:{...prior.unifiedDecision,result:r.unifiedDecision.result}}:{})});
     }else {const {lateEntryQuote,...rest}=r;map.set(key,validLateEntry(r,lateEntryQuote)?r:rest);}
   }
 }
 return [...map.values()].sort((a,b)=>a.target-b.target).slice(-limit);
}
export function compressionShadowReport(rows:readonly MarketMemoryRow[]){
 const seen=new Set<string>();
 const groups=['PERSISTENT_PROXY','INVERSE_BODY'].map(basis=>{
   let issued=0,graded=0,hits=0,baselineHits=0,firstN=0,firstHits=0,baselineFirstHits=0;
   for(const r of rows){
     const c=r.compressionShadow;
     if(!c||c.version!=='COMPRESSION_CHALLENGER_V1'||c.basis!==basis||
       r.regime!=='COMPRESSION'||c.issuedAt!==r.observedAt||c.issuedAt>=r.target||
       r.target-c.issuedAt<1000||r.target-c.issuedAt>30000||
       (c.side!=='BUY'&&c.side!=='SELL'))continue;
     const key=r.source+'|'+r.target;
     if(seen.has(key))continue;seen.add(key);issued++;
     if(r.outcome!=='SETTLED'||!Number.isFinite(r.settledAt)||r.settledAt!<r.target+303000||
       (r.baseline!=='BUY'&&r.baseline!=='SELL'))continue;
     if(r.direction==='BUY'||r.direction==='SELL'){
       graded++;if(c.side===r.direction)hits++;if(r.baseline===r.direction)baselineHits++;
     }
     if(r.firstThreshold==='BUY'||r.firstThreshold==='SELL'){
       firstN++;if(c.side===r.firstThreshold)firstHits++;if(r.baseline===r.firstThreshold)baselineFirstHits++;
     }
   }
   return {basis,issued,graded,hits,baselineHits,firstN,firstHits,baselineFirstHits};
 });
 return {groups,tradeAuthorized:false,note:'Forward-only challenger; first ATR excursion interval-censored to M1; no fill or proof of profit'};
}
export function ictShadowReport(rows:readonly MarketMemoryRow[]){
 const seen=new Set<string>();let observed=0,issued=0,graded=0,hits=0,baselineHits=0,firstN=0,firstHits=0,baselineFirstHits=0,missedFirst=0;
 for(const r of rows){
   const c=r.ictShadow;
   if(!c||c.version!=='ICT_FUSION_V1'||c.issuedAt!==r.observedAt||c.issuedAt>=r.target||
     r.target-c.issuedAt<1000||r.target-c.issuedAt>30000||c.tradeAuthorized!==false)continue;
   const key=r.source+'|'+r.target;if(seen.has(key))continue;seen.add(key);observed++;
   const directional=c.side==='BUY'||c.side==='SELL';if(directional)issued++;
   if(r.outcome!=='SETTLED'||!Number.isFinite(r.settledAt)||r.settledAt!<r.target+303000)continue;
   const strong=r.firstThreshold==='BUY'||r.firstThreshold==='SELL';
   if(!directional){if(strong)missedFirst++;continue;}
   if(r.baseline!=='BUY'&&r.baseline!=='SELL')continue;
   if(r.direction==='BUY'||r.direction==='SELL'){graded++;if(c.side===r.direction)hits++;if(r.baseline===r.direction)baselineHits++;}
   if(strong){firstN++;if(c.side===r.firstThreshold)firstHits++;if(r.baseline===r.firstThreshold)baselineFirstHits++;}
 }
 return {observed,issued,graded,hits,baselineHits,firstN,firstHits,baselineFirstHits,missedFirst,tradeAuthorized:false};
}
/** Separate prospective cohorts, no automatic promotion. */
export function prewaveReport(rows:readonly MarketMemoryRow[],now=Date.now()){
 const seen=new Set<string>(),groups=new Map<string,{observed:number;issued:number;settled:number;strong:number;missed:number;paired:number;hits:number;baselineHits:number;onlyModel:number;onlyBaseline:number}>();
 for(const r of rows){
  const p=r.prewave;
  if(!p||p.version!=='PREWAVE_V1'||p.tradeAuthorized!==false||p.issuedAt!==r.observedAt||p.issuedAt>now||
   r.target-p.issuedAt<1000||r.target-p.issuedAt>30000)continue;
  const id=r.source+'|'+r.target;if(seen.has(id))continue;seen.add(id);
  const key=[r.source,r.regime,p.stage,p.newsRisk,p.profileBasis].join('|');
  const g=groups.get(key)??{observed:0,issued:0,settled:0,strong:0,missed:0,paired:0,hits:0,baselineHits:0,onlyModel:0,onlyBaseline:0};
  groups.set(key,g);g.observed++;
  const side=p.side==='BUY'||p.side==='SELL';if(side)g.issued++;
  if(r.outcome!=='SETTLED'||!Number.isFinite(r.settledAt)||r.settledAt!<r.target+303000||r.settledAt!>now)continue;
  g.settled++;
  if(r.firstThreshold!=='BUY'&&r.firstThreshold!=='SELL')continue;
  g.strong++;if(!side){g.missed++;continue;}
  if(r.baseline!=='BUY'&&r.baseline!=='SELL')continue;
  const hit=p.side===r.firstThreshold,b=r.baseline===r.firstThreshold;
  g.paired++;if(hit)g.hits++;if(b)g.baselineHits++;if(hit&&!b)g.onlyModel++;if(b&&!hit)g.onlyBaseline++;
 }
 return {groups:[...groups].map(([key,g])=>{
  const n=g.onlyModel+g.onlyBaseline,z=1.96,p=n?g.onlyModel/n:0;
  const lower=n?(p+z*z/(2*n)-z*Math.sqrt((p*(1-p)+z*z/(4*n))/n))/(1+z*z/n):0;
  return {key,...g,pairedLower95:lower,researchEdge:g.paired>=40&&n>=20&&g.hits>g.baselineHits&&lower>.5};
 }),tradeAuthorized:false};
}
export function marketMemoryReport(rows:readonly MarketMemoryRow[]){
 const groups=new Map<string,MarketMemoryRow[]>();
 for(const r of rows){
   const key=r.source+'|'+r.session+'|'+r.regime;
   const a=groups.get(key)??[];a.push(r);groups.set(key,a);
 }
 return {observed:rows.length,settled:rows.filter(r=>r.outcome==='SETTLED').length,
 pending:rows.filter(r=>r.outcome==='PENDING').length,unknown:rows.filter(r=>r.outcome==='UNKNOWN').length,
 groups:[...groups].map(([key,all])=>{
   const rs=all.filter(r=>r.outcome==='SETTLED'),strong=rs.filter(r=>Math.abs(r.moveAtr??0)>=1);
   return {key,n:rs.length,strong:strong.length,strongUp:strong.filter(r=>r.direction==='BUY').length,
   strongDown:strong.filter(r=>r.direction==='SELL').length,flowCovered:rs.filter(r=>r.flowSources>=2).length};
 }),compressionShadow:compressionShadowReport(rows),ictShadow:ictShadowReport(rows),prewave:prewaveReport(rows),edgeChallenge:goldEdgeReport(rows),edgeVariants:goldVariantReport(rows),unified:unifiedGoldReport(rows),entryTiming:goldEntryTimingReport(rows),priceSetupAudit:priceSetupAuditReport(rows),scope:'FORWARD_RESEARCH_NO_TRADE_PROFIT'};
}

export function mergeMarketMemory(now:number,...inputs:unknown[]){return mergeMemoryForSources(now,['Biquote · MT5 XAUUSD candles','Deriv · XAUUSD'],GOLD_MEMORY_LIMIT,...inputs);}
export function mergeBtcMarketMemory(now:number,...inputs:unknown[]){return mergeMemoryForSources(now,['Kraken XBT/USD · fresh-candle fallback','Coinbase BTC-USD · extended M1'],2016,...inputs);}
