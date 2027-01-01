/** Independent diagnostic over frozen, settled PAPER observations only.
 * No strategy selection, execution, or model weight updates. All source/method
 * groups are kept separate; overlapping hypotheses are never added together.
 */
import {validTrial,type EdgePlan,type EdgeResult} from './gold-edge-challenge.ts';
import type {MarketMemoryRow} from './gold-market-memory.ts';

const variantNames=['CONTINUATION','FLOW_ONLY','BITGET_CONFIRM','PRESSURE_REVERSAL','PRICE_RECLAIM'] as const;
const regimes=['TREND_UP','TREND_DOWN','PULLBACK_UP','PULLBACK_DOWN','COMPRESSION','RANGE','UNKNOWN'] as const;
type Regime=typeof regimes[number];
type Family='V1'|'V2'|'UNIFIED';
type Exclusion='UNRESOLVED'|'NO_SPREAD'|'NO_BASELINE'|'GAP'|'INVALID_RESULT'|'MISSING_RESULT';
type Candidate={row:MarketMemoryRow;family:Family;name:string;context:string;plan:EdgePlan;result?:EdgeResult};
type Score={day:string;regime:Regime;model:number;baseline:number;ambiguous:boolean};
const isSide=(v:unknown)=>v==='BUY'||v==='SELL';
const isBasis=(v:unknown)=>v==='NONE'||v==='H1'||v==='H4';
const isRegime=(v:unknown):v is Regime=>typeof v==='string'&&(regimes as readonly string[]).includes(v);
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const stressCost=.1;
const minCases=100,minDays=10;

function validObservation(r:MarketMemoryRow,now:number){
 return !!r&&typeof r.source==='string'&&!!r.source.trim()&&Number.isSafeInteger(r.target)&&r.target>0&&r.target%300000===0&&
   r.target<=now+30000&&Number.isSafeInteger(r.observedAt)&&r.observedAt<=now&&r.target-r.observedAt>=1000&&r.target-r.observedAt<=30000&&
   number(r.quoteAt)&&r.quoteAt>0&&r.quoteAt<=r.observedAt&&r.observedAt-r.quoteAt<=10000&&number(r.mid)&&r.mid>0&&number(r.atr)&&r.atr>0;
}
function validPlan(c:Candidate){
 const p=c.plan,r=c.row;
 return p.tradeAuthorized===false&&p.issuedAt===r.observedAt&&(isSide(p.side)||p.side==='WAIT')&&
   (isSide(p.baseline)||p.baseline==='WAIT')&&p.baseline===r.baseline&&p.reference===r.mid&&p.atr===r.atr&&p.spread===r.spread&&isBasis(p.contextBasis);
}
function candidates(row:MarketMemoryRow):Candidate[]{
 const out:Candidate[]=[];
 const p=row.edgePlan;
 if(p?.version==='GOLD_EDGE_V1'&&['SWEEP_RECLAIM','COMPRESSION_PRESSURE','NONE'].includes(p.setup))out.push({row,family:'V1',name:p.setup,context:p.contextBasis,plan:p,result:row.edgeResult});
 if(Array.isArray(row.edgeVariants))for(const v of row.edgeVariants){
   if(v?.plan?.version==='GOLD_EDGE_V2'&&variantNames.includes(v.name)&&v.plan.setup===v.name)
     out.push({row,family:'V2',name:v.name,context:v.plan.contextBasis,plan:v.plan,result:v.result});
 }
 const d=row.unifiedDecision;
 if(d?.plan?.version==='GOLD_UNIFIED_V1'&&['UNIFIED','EXHAUSTION'].includes(d.plan.setup)&&['HIGH','CALM','UNKNOWN'].includes(d.newsRisk))
   out.push({row,family:'UNIFIED',name:d.plan.setup,context:d.newsRisk,plan:d.plan,result:d.result});
 return out.filter(validPlan);
}
function complete(r:MarketMemoryRow,now:number){
 return r.outcome==='SETTLED'&&Number.isSafeInteger(r.settledAt)&&r.settledAt!>=r.target+303000&&r.settledAt!<=now&&
   [r.open,r.close,r.high,r.low].every(n=>number(n)&&n>0)&&r.high!>=Math.max(r.open!,r.close!)&&r.low!<=Math.min(r.open!,r.close!)&&
   r.direction===(r.close!>r.open!?'BUY':r.close!<r.open!?'SELL':'FLAT');
}
function consistentTrial(t:NonNullable<EdgeResult['model']>,direction:unknown,r:MarketMemoryRow,p:EdgePlan){
 if(!isSide(direction))return false;
 const sign=direction==='BUY'?1:-1,entry=r.open!,adverse=sign*(direction==='BUY'?r.low!-entry:r.high!-entry)/p.atr,
   favorable=sign*(direction==='BUY'?r.high!-entry:r.low!-entry)/p.atr,close=sign*(r.close!-entry)/p.atr;
 const epsilon=1e-8;
 if(t.exit==='STOP')return adverse<=-1+epsilon&&t.grossR>=adverse-epsilon&&(!t.ambiguous||favorable>=1.25-epsilon);
 if(t.exit==='TARGET')return favorable>=1.25-epsilon;
 return adverse>-1-epsilon&&favorable<1.25+epsilon&&Math.abs(t.grossR-close)<epsilon;
}
/** Results cannot become scored by merely supplying an apparently valid R.
 * Check reachable prices against the stored five-minute OHLC too; this cannot
 * recover the original intraminute path or establish actual execution. */
function score(c:Candidate,now:number):Score|Exclusion{
 const r=c.row,p=c.plan,x=c.result;
 if(!complete(r,now))return 'UNRESOLVED';
 if(!isSide(p.baseline))return 'NO_BASELINE';
 if(!number(p.spread)||p.spread<=0||p.spread>p.atr/2)return 'NO_SPREAD';
 if(Math.abs(r.open!-p.reference)>.5*p.atr)return 'GAP';
 if(!x)return 'MISSING_RESULT';
 if(x.status!=='SCORED'||!validTrial(x.model,p)||!validTrial(x.baseline,p)||
    !consistentTrial(x.model!,p.side,r,p)||!consistentTrial(x.baseline!,p.baseline,r,p)||
    (p.side===p.baseline&&(x.model!.grossR!==x.baseline!.grossR||x.model!.exit!==x.baseline!.exit||x.model!.ambiguous!==x.baseline!.ambiguous)))return 'INVALID_RESULT';
 return {day:new Date(r.target).toISOString().slice(0,10),regime:isRegime(r.regime)?r.regime:'UNKNOWN',model:x.model!.netR,baseline:x.baseline!.netR,ambiguous:x.model!.ambiguous||x.baseline!.ambiguous};
}
const sum=(scores:readonly Score[],f:(s:Score)=>number)=>scores.reduce((n,s)=>n+f(s),0);
function summary(scores:readonly Score[]){
 const n=scores.length,netR=sum(scores,s=>s.model),baselineR=sum(scores,s=>s.baseline),days=new Set(scores.map(s=>s.day));
 return {n,days:days.size,netR,baselineR,differenceR:netR-baselineR,stress01R:netR-.1*n,stress02R:netR-.2*n,
   wins:scores.filter(s=>s.model>0).length,losses:scores.filter(s=>s.model<0).length,ambiguous:scores.filter(s=>s.ambiguous).length};
}
function dayStability(scores:readonly Score[]){
 const byDay=new Map<string,Score[]>();
 for(const s of scores){const v=byDay.get(s.day)??[];v.push(s);byDay.set(s.day,v);}
 const days=[...byDay].sort(([a],[b])=>a.localeCompare(b)).map(([day,s])=>({day,...summary(s)}));
 const split=Math.floor(days.length/2),earlyDays=new Set(days.slice(0,split).map(d=>d.day));
 const early=summary(scores.filter(s=>earlyDays.has(s.day))),late=summary(scores.filter(s=>!earlyDays.has(s.day)));
 const total=summary(scores),bestDay=days.reduce<(typeof days)[number]|null>((best,d)=>!best||d.stress01R>best.stress01R?d:best,null);
 const scoreOfDays=days.map(d=>d.stress01R),worstDay=days.reduce<(typeof days)[number]|null>((worst,d)=>!worst||d.stress01R<worst.stress01R?d:worst,null);
 // Remove the single strongest day measured by stressed net; separately
 // remove the strongest paired-difference day. Never remove both at once.
 const leaveBestDayOutR=days.length>=2?total.stress01R-bestDay!.stress01R:null;
 const leaveBestDifferenceDayOutR=days.length>=2?total.differenceR-Math.max(...days.map(d=>d.differenceR)):null;
 const stressPositiveDays=scoreOfDays.filter(n=>n>1e-9).length,stressNegativeDays=scoreOfDays.filter(n=>n<-1e-9).length;
 const status=total.n<minCases||days.length<minDays?'INSUFFICIENT':
   total.stress01R<=0||total.differenceR<=0?'NEGATIVE_EDGE':
   total.stress02R<=0||early.stress01R<=0||late.stress01R<=0||early.differenceR<=0||late.differenceR<=0||
   leaveBestDayOutR===null||leaveBestDayOutR<=0||leaveBestDifferenceDayOutR===null||leaveBestDifferenceDayOutR<=0?'FRAGILE':'REVIEW_ONLY';
 return {status,early,late,firstDay:days[0]?.day??null,lastDay:days.at(-1)?.day??null,
   stressPositiveDays,stressNegativeDays,stressFlatDays:days.length-stressPositiveDays-stressNegativeDays,
   bestDay,worstDay,leaveBestDayOutR,leaveBestDifferenceDayOutR};
}

/** Strict retrospective validation. This is deliberately a separate audit,
 * not a replacement for the existing frozen ledger or an independent test.
 * Caller supplies immutable market-memory merges; conflicting duplicate
 * observations reaching this function are excluded rather than chosen by outcome.
 */
export function goldBrainStability(rows:readonly MarketMemoryRow[],now=Date.now()){
 const unique=new Map<string,Candidate>(),conflicts=new Set<string>();
 for(const row of rows){
   if(!validObservation(row,now))continue;
   for(const c of candidates(row)){
     const id=[row.source,row.target,c.family,c.family==='V2'?c.name:'MODEL'].join('|');
     if(conflicts.has(id))continue;
     const prior=unique.get(id);
     if(prior){
       // Construct a stable fingerprint from relevant fields, not property order.
       const fingerprint=(p:Candidate)=>JSON.stringify([p.name,p.context,p.plan.issuedAt,p.plan.side,p.plan.baseline,p.plan.atr,p.plan.spread,p.plan.reference,p.plan.reason,p.result?.status,
         p.result?.model?.exit,p.result?.model?.grossR,p.result?.model?.netR,p.result?.model?.ambiguous,p.result?.baseline?.exit,p.result?.baseline?.grossR,p.result?.baseline?.netR,p.result?.baseline?.ambiguous,
         p.row.outcome,p.row.settledAt,p.row.open,p.row.close,p.row.high,p.row.low,p.row.direction,p.row.regime,p.row.quoteAt]);
       if(fingerprint(prior)!==fingerprint(c)){unique.delete(id);conflicts.add(id);}
     }else unique.set(id,c);
   }
 }
 type Group={key:string;source:string;family:Family;name:string;context:string;observed:number;issued:number;excluded:Record<Exclusion,number>;scores:Score[]};
 const byGroup=new Map<string,Group>();
 for(const c of unique.values()){
   const key=[c.row.source,c.family,c.name,c.context].join('|');
   const g=byGroup.get(key)??{key,source:c.row.source,family:c.family,name:c.name,context:c.context,observed:0,issued:0,
     excluded:{UNRESOLVED:0,NO_SPREAD:0,NO_BASELINE:0,GAP:0,INVALID_RESULT:0,MISSING_RESULT:0},scores:[]};byGroup.set(key,g);
   g.observed++;
   if(!isSide(c.plan.side))continue;
   g.issued++;
   const s=score(c,now);if(typeof s==='string')g.excluded[s]++;else g.scores.push(s);
 }
 const groups=[...byGroup].sort(([a],[b])=>a.localeCompare(b)).map(([,g])=>{
   const {scores,...metadata}=g,total=summary(scores),stability=dayStability(scores);
   const regimeCohorts=regimes.map(regime=>({regime,...summary(scores.filter(s=>s.regime===regime))})).filter(s=>s.n>0);
   return {...metadata,...total,...stability,regimeCohorts,eligibleForLive:false as const};
 });
 return {version:'BRAIN_STABILITY_V1',scope:'RETROSPECTIVE_FROZEN_PAPER_NOT_INDEPENDENT',tradeAuthorized:false as const,
   reviewMinimum:{scored:minCases,days:minDays},stressCostR:stressCost,conflictingObservations:conflicts.size,groups};
}

const filterGates=['NO_GEOMETRY','NO_FLOW','FLOW_OPPOSITE_OR_WEAK','ICT_NOT_ALIGNED','ALL_ALIGNED'] as const;
type FilterGate=typeof filterGates[number];
function filterEvidence(row:MarketMemoryRow){
 const p=row.priceSetupAudit;
 if(p?.version!=='PRICE_SETUP_AUDIT_V1'||p.tradeAuthorized!==false||p.issuedAt!==row.observedAt||
   !filterGates.includes(p.gate)||![p.geometry,p.ict,p.flow].every(v=>isSide(v)||v==='WAIT'))return null;
 const consistent=p.gate==='NO_GEOMETRY'?p.geometry==='WAIT':!isSide(p.geometry)?false:
  p.gate==='NO_FLOW'?p.flow==='WAIT':p.gate==='FLOW_OPPOSITE_OR_WEAK'?p.flow!==p.geometry:
  p.gate==='ICT_NOT_ALIGNED'?p.flow===p.geometry&&p.ict!==p.geometry:p.flow===p.geometry&&p.ict===p.geometry;
 return consistent?p:null;
}
/** A separate descriptive ablation brain: why the pre-existing continuation
 * rule was rejected and how the geometry performed against its *paired*
 * prior-body baseline. Groups are never treated as causal intervention arms.
 */
export function goldBrainFilterAudit(rows:readonly MarketMemoryRow[],now=Date.now()){
 const seen=new Map<string,MarketMemoryRow>(),conflicts=new Set<string>();
 for(const row of rows){
   if(!validObservation(row,now)||!filterEvidence(row))continue;
   const id=row.source+'|'+row.target;if(conflicts.has(id))continue;
   const prior=seen.get(id);
   if(!prior)seen.set(id,row);
   else {
     const fingerprint=(r:MarketMemoryRow)=>JSON.stringify([r.observedAt,r.baseline,r.firstThreshold,r.firstMinute,r.settledAt,r.outcome,r.open,r.high,r.low,r.close,r.atr,r.priceSetupAudit]);
     if(fingerprint(prior)!==fingerprint(row)){seen.delete(id);conflicts.add(id);}
   }
 }
 const groups=new Map<string,{source:string;gate:FilterGate;observed:number;settled:number;strongMoves:number;paired:number;geometryHits:number;baselineHits:number;days:Set<string>}>();
 for(const row of seen.values()){
   const p=filterEvidence(row)!,key=row.source+'|'+p.gate;
   const g=groups.get(key)??{source:row.source,gate:p.gate,observed:0,settled:0,strongMoves:0,paired:0,geometryHits:0,baselineHits:0,days:new Set<string>()};groups.set(key,g);g.observed++;
   if(!complete(row,now))continue;
   g.settled++;
   const first=row.firstThreshold;
   if(!isSide(first)||!Number.isSafeInteger(row.firstMinute)||row.firstMinute!<1||row.firstMinute!>5||
      (first==='BUY'?row.high!<row.open!+row.atr:row.low!>row.open!-row.atr))continue;
   g.strongMoves++;
   if(!isSide(p.geometry)||!isSide(row.baseline))continue;
   g.paired++;g.geometryHits+=Number(p.geometry===first);g.baselineHits+=Number(row.baseline===first);g.days.add(new Date(row.target).toISOString().slice(0,10));
 }
 return {version:'BRAIN_FILTER_AUDIT_V1',scope:'FROZEN_GEOMETRY_ABLATION_NOT_CAUSAL_OR_PROFIT',tradeAuthorized:false as const,conflictingObservations:conflicts.size,
   groups:[...groups.values()].sort((a,b)=>a.source.localeCompare(b.source)||filterGates.indexOf(a.gate)-filterGates.indexOf(b.gate)).map(({days,...g})=>({...g,days:days.size}))};
}
