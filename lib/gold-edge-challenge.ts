/** Preregistered prospective GOLD challenger; no execution or promotion.
 * All predictors are frozen before the target M5 opens. Quote/OHLC results
 * are conservative simulations, not executable fills or actual profit. */
import type {GoldCombinedLiquidity} from './gold-liquidity-meter.ts';
import type {IctDecision} from './ict-h4-context.ts';
type Side='BUY'|'SELL';
type Bar={time:number;open:number;high:number;low:number;close:number};
export type EdgePlan={version:'GOLD_EDGE_V1'|'GOLD_EDGE_V2'|'GOLD_UNIFIED_V1';issuedAt:number;side:Side|'WAIT';setup:'SWEEP_RECLAIM'|'COMPRESSION_PRESSURE'|'CONTINUATION'|'FLOW_ONLY'|'BITGET_CONFIRM'|'PRESSURE_REVERSAL'|'PRICE_RECLAIM'|'UNIFIED'|'EXHAUSTION'|'NONE';baseline:Side|'WAIT';contextBasis:'H4'|'H1'|'NONE';reference:number;atr:number;spread:number|null;reason:string;tradeAuthorized:false};
type Trial={exit:'STOP'|'TARGET'|'TIME';grossR:number;netR:number;ambiguous:boolean};
export type EdgeResult={status:'SCORED'|'NO_SPREAD'|'GAP'|'NO_SETUP'|'NO_BASELINE';model?:Trial;baseline?:Trial};
const side=(x:unknown):x is Side=>x==='BUY'||x==='SELL';
const mean=(v:number[])=>v.reduce((a,b)=>a+b,0)/Math.max(1,v.length);
export function captureGoldEdge(a:{now:number;target:number;bars:readonly Bar[];mid:number;atr:number;spread:number|null;baseline:unknown;flow:GoldCombinedLiquidity;ict?:IctDecision;ictStructureReady?:boolean}):EdgePlan{
 const p:EdgePlan={version:'GOLD_EDGE_V1',issuedAt:a.now,side:'WAIT',setup:'NONE',contextBasis:'NONE',baseline:side(a.baseline)?a.baseline:'WAIT',reference:a.mid,atr:a.atr,spread:a.spread,reason:'NO_CONTEXT',tradeAuthorized:false};
 const {now,target,bars,mid,atr,flow,ict}=a;
 if(!Number.isSafeInteger(now)||target-now<1000||target-now>30000||!Number.isFinite(atr)||atr<=0||!Number.isFinite(mid)||mid<=0||
  bars.length!==16||bars.at(-1)!.time!==target-120000||bars.some((b,i)=>b.time+63000>now||i>0&&b.time-bars[i-1].time!==60000||
  ![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)))return p;
 const recent=flow.asOf!=null&&flow.asOf<=now&&now-flow.asOf<=10000&&new Set(flow.sources).size>=2&&flow.sources.some(s=>s.includes('XAUUSDT perpetual'))&&flow.state!=='CONFLICT'&&
  typeof flow.fastBuyPct==='number'&&Number.isFinite(flow.fastBuyPct)&&flow.fastBuyPct>=0&&flow.fastBuyPct<=100;
 if(!recent)return {...p,reason:'NO_FRESH_FLOW'};
 const context=a.ictStructureReady===true&&ict?.version==='ICT_FUSION_V1'&&ict.issuedAt===now&&ict.tradeAuthorized===false&&ict.stage!=='INVALIDATED';
 if(!context)return {...p,reason:'NO_ICT_CONTEXT'};
 const lean=side(ict!.h4)?ict!.h4:side(ict!.h1)?ict!.h1:'WAIT';
 if(!side(lean))return {...p,reason:'NO_DIRECTIONAL_STRUCTURE'};
 p.contextBasis=side(ict!.h4)?'H4':'H1';
 const fast=2*flow.fastBuyPct!-100,last=bars.at(-1)!,prior=bars.slice(-9,-1),hi=Math.max(...prior.map(b=>b.high)),lo=Math.min(...prior.map(b=>b.low));
 // Closed sweep of an earlier range followed by reclaim and buying/selling
 // pressure. Context must agree with a discount/premium or H4/H1 direction.
 // This is a reversal hypothesis, not proof of hidden order absorption.
 const up=last.low<lo-.05*atr&&last.close>lo&&last.close-last.open>=.15*atr&&fast>=20&&
  (ict!.position==='DISCOUNT'||ict!.h4==='BUY'||ict!.h1==='BUY');
 const dn=last.high>hi+.05*atr&&last.close<hi&&last.open-last.close>=.15*atr&&fast<=-20&&
  (ict!.position==='PREMIUM'||ict!.h4==='SELL'||ict!.h1==='SELL');
 if(Math.abs(mid-last.close)<=.5*atr&&up!==dn)return {...p,side:up?'BUY':'SELL',setup:'SWEEP_RECLAIM',reason:'CLOSED_SWEEP_RECLAIM_FLOW_ICT'};
 const box=bars.slice(-6),top=Math.max(...box.map(b=>b.high)),bottom=Math.min(...box.map(b=>b.low));
 const compressed=mean(box.map(b=>b.high-b.low))<=.8*mean(bars.slice(0,8).map(b=>b.high-b.low))&&top-bottom<=2.5*atr;
 const ids=flow.persistentSourceIds??[],slow=flow.persistentBuyPct==null?null:2*flow.persistentBuyPct-100;
 const qualified=slow!==null&&Number.isFinite(slow)&&Math.abs(slow)<=100&&new Set(ids).size>=2&&ids.every(s=>flow.sources.includes(s))&&ids.some(s=>s.includes('XAUUSDT perpetual'));
 if(compressed&&qualified&&mid>bottom&&mid<top){
  if(fast>=25&&slow!>=25&&top-mid<=.5*atr&&lean==='BUY'&&ict!.h1!=='SELL')return {...p,side:'BUY',setup:'COMPRESSION_PRESSURE',reason:'PREBREAK_BUY_PRESSURE'};
  if(fast<=-25&&slow!<=-25&&mid-bottom<=.5*atr&&lean==='SELL'&&ict!.h1!=='BUY')return {...p,side:'SELL',setup:'COMPRESSION_PRESSURE',reason:'PREBREAK_SELL_PRESSURE'};
 }
 return {...p,reason:'NO_SETUP'};
}
function simulate(s:Side,w:readonly Bar[],risk:number,cost:number):Trial{
 const entry=w[0].open,sign=s==='BUY'?1:-1,stop=entry-sign*risk,tp=entry+sign*1.25*risk;
 for(const b of w){
  const stopped=s==='BUY'?b.low<=stop:b.high>=stop,won=s==='BUY'?b.high>=tp:b.low<=tp;
  // Adverse gap pays the open, favorable gap receives no improvement.
  if(stopped){const gross=Math.min(-1,sign*(b.open-entry)/risk);return {exit:'STOP',grossR:gross,netR:gross-cost,ambiguous:won};}
  if(won)return {exit:'TARGET',grossR:1.25,netR:1.25-cost,ambiguous:false};
 }
 const gross=sign*(w.at(-1)!.close-entry)/risk;
 return {exit:'TIME',grossR:gross,netR:gross-cost,ambiguous:false};
}
export function settleGoldEdge(p:EdgePlan,target:number,w:readonly Bar[],now:number):EdgeResult|null{
 if((p.version!=='GOLD_EDGE_V1'&&p.version!=='GOLD_EDGE_V2'&&p.version!=='GOLD_UNIFIED_V1')||p.tradeAuthorized!==false||target-p.issuedAt<1000||target-p.issuedAt>30000||now<target+303000||
  w.length!==5||w.some((b,i)=>b.time!==target+i*60000||![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close))||
  !Number.isFinite(p.atr)||p.atr<=0||!Number.isFinite(p.reference)||p.reference<=0)return null;
 if(!side(p.side))return {status:'NO_SETUP'};
 if(!side(p.baseline))return {status:'NO_BASELINE'};
 if(p.spread===null||!Number.isFinite(p.spread)||p.spread<=0||p.spread>p.atr/2)return {status:'NO_SPREAD'};
 if(Math.abs(w[0].open-p.reference)>.5*p.atr)return {status:'GAP'};
 // Entry is the next M1 open proxy, stop 1 ATR, target 1.25 ATR.
 // Round-trip spread plus an explicit stress allowance of 0.25 spread per side.
 const cost=1.5*p.spread/p.atr;
 return {status:'SCORED',model:simulate(p.side,w,p.atr,cost),baseline:simulate(p.baseline,w,p.atr,cost)};
}
type Row={source:string;target:number;observedAt:number;outcome:string;settledAt?:number;firstThreshold?:string;edgePlan?:EdgePlan;edgeResult?:EdgeResult};
export const validTrial=(t:Trial|undefined,p:EdgePlan)=>!!t&&p.spread!==null&&Number.isFinite(p.spread)&&p.spread>0&&p.spread<=p.atr/2&&Number.isFinite(t.grossR)&&Number.isFinite(t.netR)&&Math.abs(t.netR-(t.grossR-1.5*p.spread/p.atr))<1e-8&&
 ['STOP','TARGET','TIME'].includes(t.exit)&&typeof t.ambiguous==='boolean'&&(!t.ambiguous||t.exit==='STOP')&&(t.exit==='STOP'?t.grossR<=-1:t.exit==='TARGET'?t.grossR===1.25:t.grossR>-1&&t.grossR<1.25);
export function goldEdgeReport(rows:readonly Row[],now=Date.now()){
 const seen=new Set<string>(),groups=new Map<string,{observed:number;issued:number;settled:number;missed:number;noSpread:number;gap:number;noBaseline:number;n:number;modelNet:number;baselineNet:number;wins:number;losses:number;ambiguous:number;days:Set<string>;daily:Map<string,number>}>();
 for(const r of rows){
  const p=r.edgePlan;if(!p||p.version!=='GOLD_EDGE_V1'||p.tradeAuthorized!==false||p.issuedAt!==r.observedAt||p.issuedAt>now||r.target-p.issuedAt<1000||r.target-p.issuedAt>30000||!Number.isFinite(p.atr)||p.atr<=0)continue;
  const id=r.source+'|'+r.target;if(seen.has(id))continue;seen.add(id);
  const key=r.source+'|'+p.setup+'|'+(p.contextBasis??'NONE'),g=groups.get(key)??{observed:0,issued:0,settled:0,missed:0,noSpread:0,gap:0,noBaseline:0,n:0,modelNet:0,baselineNet:0,wins:0,losses:0,ambiguous:0,days:new Set<string>(),daily:new Map<string,number>()};groups.set(key,g);
  g.observed++;if(side(p.side))g.issued++;
  if(r.outcome!=='SETTLED'||!Number.isFinite(r.settledAt)||r.settledAt!<r.target+303000||r.settledAt!>now)continue;
  g.settled++;if(!side(p.side)&&(r.firstThreshold==='BUY'||r.firstThreshold==='SELL'))g.missed++;
  const x=r.edgeResult;if(!x)continue;
  if(x.status==='NO_SPREAD')g.noSpread++;if(x.status==='GAP')g.gap++;if(x.status==='NO_BASELINE')g.noBaseline++;
  if(!side(p.side)||!side(p.baseline)||x.status!=='SCORED'||!validTrial(x.model,p)||!validTrial(x.baseline,p))continue;
  const m=x.model!,b=x.baseline!,day=new Date(r.target).toISOString().slice(0,10);
  g.n++;g.modelNet+=m.netR;g.baselineNet+=b.netR;g.wins+=Number(m.netR>0);g.losses+=Number(m.netR<0);g.ambiguous+=Number(m.ambiguous);g.days.add(day);g.daily.set(day,(g.daily.get(day)??0)+m.netR-b.netR);
 }
 return {version:'GOLD_EDGE_V1',scope:'FORWARD_OHLC_COST_STRESS_NOT_REAL_FILLS',tradeAuthorized:false,
 groups:[...groups].map(([key,{days,daily,...g}])=>({key,...g,days:days.size,meanNetR:g.n?g.modelNet/g.n:null,pairedMeanDifferenceR:g.n?(g.modelNet-g.baselineNet)/g.n:null,positiveDifferenceDays:[...daily.values()].filter(x=>x>0).length,
 // Descriptive only; serially correlated outcomes require independent later validation.
 minimumReviewSample:g.n>=100&&days.size>=10,eligibleForLive:false}))};
}
