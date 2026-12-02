/** Parallel preregistered prospective hypotheses. No live orders or selection
 * by future results. V1 remains untouched as a reference. */
import type {GoldCombinedLiquidity} from './gold-liquidity-meter.ts';
import type {IctDecision} from './ict-h4-context.ts';
import type {ExtraGoldReading} from './gold-extra-venues.ts';
import {settleGoldEdge,validTrial,type EdgePlan,type EdgeResult} from './gold-edge-challenge.ts';
type Bar={time:number;open:number;high:number;low:number;close:number};
type Side='BUY'|'SELL';
const side=(x:unknown):x is Side=>x==='BUY'||x==='SELL';
const names=['CONTINUATION','FLOW_ONLY','BITGET_CONFIRM','PRESSURE_REVERSAL','PRICE_RECLAIM'] as const;
type Name=typeof names[number];
export type Variant={name:Name;plan:EdgePlan;result?:EdgeResult};
type Input={now:number;target:number;bars:readonly Bar[];mid:number;atr:number;spread:number|null;baseline:unknown;flow:GoldCombinedLiquidity;ict?:IctDecision;ictStructureReady?:boolean;extras?:readonly ExtraGoldReading[];priorFlow?:{asOf:number|null;fastBuyPct?:number;sources:readonly string[];state:string}|null};
const validPct=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const direction=(v:number,threshold:number):Side|'WAIT'=>v>=threshold?'BUY':v<=-threshold?'SELL':'WAIT';
export function captureGoldVariants(a:Input):Variant[]{
 const {now,target,bars,mid,atr,flow,ict}=a;
 const base:EdgePlan={version:'GOLD_EDGE_V2',issuedAt:now,side:'WAIT',setup:'NONE',baseline:side(a.baseline)?a.baseline:'WAIT',contextBasis:'NONE',reference:mid,atr,spread:a.spread,reason:'NO_CONTEXT',tradeAuthorized:false};
 const out:Variant[]=names.map(name=>({name,plan:{...base,setup:name}}));
 const put=(name:Name,s:Side|'WAIT',reason:string,basis:EdgePlan['contextBasis']='NONE')=>{const v=out.find(x=>x.name===name)!;v.plan={...v.plan,side:s,reason,contextBasis:basis};};
 if(!Number.isSafeInteger(now)||target-now<1000||target-now>30000||!Number.isFinite(mid)||mid<=0||!Number.isFinite(atr)||atr<=0||bars.length!==16||bars.at(-1)!.time!==target-120000||bars.some((b,i)=>b.time+63000>now||i>0&&b.time-bars[i-1].time!==60000||![b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)))return out;
 // Separate price-only hypothesis: a closed M1 sweep of a local four-bar
 // extreme and reclaim into its former range, before the next M5 begins.
 // It intentionally does not require proxy flow or H4. Never feeds UNIFIED.
 const recent=bars.slice(-5,-1),closed=bars.at(-1)!;
 const high=Math.max(...recent.map(b=>b.high)),low=Math.min(...recent.map(b=>b.low));
 const range=closed.high-closed.low;
 const reclaimBuy=range>0&&closed.low<low-.05*atr&&closed.close>low&&closed.close>=closed.low+.65*range&&mid>=low&&Math.abs(mid-closed.close)<=.5*atr;
 const reclaimSell=range>0&&closed.high>high+.05*atr&&closed.close<high&&closed.close<=closed.high-.65*range&&mid<=high&&Math.abs(mid-closed.close)<=.5*atr;
 put('PRICE_RECLAIM',reclaimBuy!==reclaimSell?(reclaimBuy?'BUY':'SELL'):'WAIT',reclaimBuy!==reclaimSell?'CLOSED_LOCAL_RECLAIM':'NO_LOCAL_RECLAIM');
 const fresh=flow.asOf!=null&&flow.asOf<=now&&now-flow.asOf<=10000&&new Set(flow.sources).size>=2&&flow.sources.some(s=>s.includes('XAUUSDT perpetual'))&&flow.state!=='CONFLICT'&&validPct(flow.fastBuyPct);
 if(!fresh){for(const name of names)if(name!=='PRICE_RECLAIM')put(name,'WAIT','NO_FRESH_FLOW');return out;}
 const fast=2*flow.fastBuyPct!-100,fs=direction(fast,20),last=bars.at(-1)!;
 put('FLOW_ONLY',fs,side(fs)?'FRESH_MULTI_VENUE_PRESSURE':'WEAK_PRESSURE');
 const extra=a.extras?.find(v=>v.source==='Bitget XAU'&&v.status==='LIVE'&&v.executionWeight===0&&v.sample?.source==='Bitget XAU'&&Number.isSafeInteger(v.sample.at)&&v.sample.at<=now&&now-v.sample.at<=8000&&v.sample.count>=10&&v.sample.spanSeconds>=5&&validPct(v.sample.buyPct)&&v.sample.sellPct===100-v.sample.buyPct);
 const bs=extra?direction(2*extra.sample!.buyPct-100,20):'WAIT';
 put('BITGET_CONFIRM',side(fs)&&fs===bs?fs:'WAIT',!extra?'BITGET_UNAVAILABLE':side(fs)&&fs===bs?'INDEPENDENT_CONFIRMATION':'BITGET_NOT_ALIGNED');
 const ready=a.ictStructureReady===true&&ict?.version==='ICT_FUSION_V1'&&ict.issuedAt===now&&ict.tradeAuthorized===false&&ict.stage!=='INVALIDATED';
 const lean=ready?(side(ict!.h4)?ict!.h4:ict!.h1):'WAIT';
 const basis:EdgePlan['contextBasis']=ready&&side(ict!.h4)?'H4':ready&&side(ict!.h1)?'H1':'NONE';
 const impulse=bars.slice(-8,-3),pullback=bars.slice(-3),travel=impulse.at(-1)!.close-impulse[0].open;
 const top=Math.max(...impulse.map(b=>b.high)),bottom=Math.min(...impulse.map(b=>b.low));
 // A real prior impulse followed by a modest pullback, with entry still
 // inside its prior extreme. No after-break chase.
 const buy=lean==='BUY'&&fs==='BUY'&&travel>=atr*.75&&Math.min(...pullback.map(b=>b.low))>=bottom&&top-Math.min(...pullback.map(b=>b.low))<=atr*2&&mid<top&&mid>=top-atr*1.25&&last.close>=pullback[0].close-atr*.4&&Math.abs(mid-last.close)<=atr*.6;
 const sell=lean==='SELL'&&fs==='SELL'&&travel<=-atr*.75&&Math.max(...pullback.map(b=>b.high))<=top&&Math.max(...pullback.map(b=>b.high))-bottom<=atr*2&&mid>bottom&&mid<=bottom+atr*1.25&&last.close<=pullback[0].close+atr*.4&&Math.abs(mid-last.close)<=atr*.6;
 put('CONTINUATION',buy!==sell?(buy?'BUY':'SELL'):'WAIT',buy!==sell?'PULLBACK_BEFORE_REBREAK':!ready?'NO_ICT_CONTEXT':'NO_PULLBACK_SETUP',basis);
 const p=a.priorFlow,prior=p&&p.asOf!=null&&p.asOf<=now&&now-p.asOf<=20000&&flow.asOf!>p.asOf&&flow.asOf!-p.asOf>=1000&&p.state!=='CONFLICT'&&validPct(p.fastBuyPct)&&[...new Set(p.sources)].sort().join('|')===[...new Set(flow.sources)].sort().join('|')?2*p.fastBuyPct-100:null;
 const priorBars=bars.slice(-7,-1),leg=priorBars.at(-1)!.close-priorBars[0].open;
 // A pressure flip following a prior leg and a closed price rejection.
 // This is a reversal hypothesis, not a claim of actual absorption.
 const revBuy=prior!==null&&prior<=-20&&fast>=20&&leg<=-atr*.75&&last.close>last.open&&last.low<=Math.min(...priorBars.map(b=>b.low))&&mid>=last.close-atr*.25&&mid<=last.close+atr*.5;
 const revSell=prior!==null&&prior>=20&&fast<=-20&&leg>=atr*.75&&last.close<last.open&&last.high>=Math.max(...priorBars.map(b=>b.high))&&mid<=last.close+atr*.25&&mid>=last.close-atr*.5;
 put('PRESSURE_REVERSAL',revBuy!==revSell?(revBuy?'BUY':'SELL'):'WAIT',revBuy!==revSell?'PRESSURE_FLIP_REJECTION':prior===null?'NO_COMPARABLE_PRIOR_FLOW':'NO_REVERSAL_SETUP',basis);
 return out;
}
export function settleGoldVariants(v:readonly Variant[],target:number,w:readonly Bar[],now:number):Variant[]{
 return v.map(x=>({...x,result:settleGoldEdge(x.plan,target,w,now)??undefined}));
}
type Row={source:string;target:number;observedAt:number;outcome:string;settledAt?:number;firstThreshold?:string;edgeVariants?:Variant[]};
export function goldVariantReport(rows:readonly Row[],now=Date.now()){
 const groups=new Map<string,{name:Name;source:string;observed:number;issued:number;settled:number;strongMoves:number;missed:number;firstHits:number;scored:number;netR:number;baselineNetR:number;wins:number;losses:number;gap:number;noSpread:number;noBaseline:number;days:Set<string>}>(),seen=new Set<string>();
 for(const r of rows){
  if(!Number.isSafeInteger(r.target)||r.target%300000!==0||!Number.isSafeInteger(r.observedAt)||r.observedAt>now)continue;
  for(const v of r.edgeVariants??[]){
   const p=v.plan;if(!names.includes(v.name)||!p||p.version!=='GOLD_EDGE_V2'||p.setup!==v.name||p.tradeAuthorized!==false||p.issuedAt!==r.observedAt||r.target-p.issuedAt<1000||r.target-p.issuedAt>30000||!Number.isFinite(p.atr)||p.atr<=0)continue;
   const id=r.source+'|'+r.target+'|'+v.name;if(seen.has(id))continue;seen.add(id);
   const key=r.source+'|'+v.name+'|'+p.contextBasis,g=groups.get(key)??{name:v.name,source:r.source,observed:0,issued:0,settled:0,strongMoves:0,missed:0,firstHits:0,scored:0,netR:0,baselineNetR:0,wins:0,losses:0,gap:0,noSpread:0,noBaseline:0,days:new Set<string>()};groups.set(key,g);
   g.observed++;if(side(p.side))g.issued++;
   if(r.outcome!=='SETTLED'||!Number.isFinite(r.settledAt)||r.settledAt!<r.target+303000||r.settledAt!>now)continue;
   g.settled++;if(side(r.firstThreshold)){g.strongMoves++;if(!side(p.side))g.missed++;else if(p.side===r.firstThreshold)g.firstHits++;}
   const x=v.result;if(!x||!side(p.side))continue;
   if(x.status==='GAP')g.gap++;if(x.status==='NO_SPREAD')g.noSpread++;if(x.status==='NO_BASELINE')g.noBaseline++;
   if(x.status!=='SCORED'||!side(p.baseline)||!validTrial(x.model,p)||!validTrial(x.baseline,p))continue;
   g.scored++;g.netR+=x.model!.netR;g.baselineNetR+=x.baseline!.netR;g.wins+=Number(x.model!.netR>0);g.losses+=Number(x.model!.netR<0);g.days.add(new Date(r.target).toISOString().slice(0,10));
  }
 }
 return {version:'GOLD_EDGE_V2',scope:'PROSPECTIVE_PARALLEL_PAPER_NOT_REAL_FILLS',tradeAuthorized:false,groups:[...groups].map(([key,{days,...g}])=>({key,...g,days:days.size,meanNetR:g.scored?g.netR/g.scored:null,pairedDifferenceR:g.scored?(g.netR-g.baselineNetR)/g.scored:null,minimumReviewSample:g.scored>=100&&days.size>=10,eligibleForLive:false}))};
}
