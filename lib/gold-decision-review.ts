/** Read-only chronological review. No automatic strategy change. */
import type {MarketMemoryRow} from './gold-market-memory.ts';
import {validTrial,type EdgePlan,type EdgeResult} from './gold-edge-challenge.ts';
const names=['CONTINUATION','FLOW_ONLY','BITGET_CONFIRM','PRESSURE_REVERSAL','PRICE_RECLAIM','UNIFIED'] as const;
type Name=typeof names[number];
type Trial={name:Name;source:string;target:number;day:string;net:number;baseline:number};
const side=(v:unknown)=>v==='BUY'||v==='SELL';
export function goldDecisionReview(rows:readonly MarketMemoryRow[],now:number){
 const seen=new Set<string>(),trials:Trial[]=[];
 for(const r of rows){
  if(r.outcome!=='SETTLED'||!Number.isSafeInteger(r.target)||r.target%300000!==0||!Number.isSafeInteger(r.observedAt)||r.target-r.observedAt<1000||r.target-r.observedAt>30000||!Number.isFinite(r.settledAt)||r.settledAt!<r.target+303000||r.settledAt!>now)continue;
  const record=(name:Name,p:EdgePlan|undefined,x:EdgeResult|undefined)=>{
   if(!p||p.tradeAuthorized!==false||p.issuedAt!==r.observedAt||!side(p.side)||!side(p.baseline)||p.atr!==r.atr||p.reference!==r.mid||p.spread!==r.spread||x?.status!=='SCORED'||!validTrial(x.model,p)||!validTrial(x.baseline,p))return;
   if(name==='UNIFIED'?(p.version!=='GOLD_UNIFIED_V1'||!['UNIFIED','EXHAUSTION'].includes(p.setup)):(p.version!=='GOLD_EDGE_V2'||p.setup!==name))return;
   const id=r.source+'|'+r.target+'|'+name;if(seen.has(id))return;seen.add(id);
   trials.push({name,source:r.source,target:r.target,day:new Date(r.target).toISOString().slice(0,10),net:x.model!.netR,baseline:x.baseline!.netR});
  };
  for(const v of r.edgeVariants??[])if(names.includes(v.name))record(v.name,v.plan,v.result);
  record('UNIFIED',r.unifiedDecision?.plan,r.unifiedDecision?.result);
 }
 const summarize=(rs:Trial[])=>({n:rs.length,days:new Set(rs.map(r=>r.day)).size,netR:rs.reduce((s,r)=>s+r.net,0),baselineR:rs.reduce((s,r)=>s+r.baseline,0),meanR:rs.length?rs.reduce((s,r)=>s+r.net,0)/rs.length:null,wins:rs.filter(r=>r.net>0).length});
 const sources=[...new Set(rows.map(r=>r.source))];
 return {scope:'CHRONOLOGICAL_REVIEW_ONLY',tradeAuthorized:false,minimumTrainingDays:10,minimumTestDays:10,minimumTradesPerPeriod:100,sources:sources.map(source=>{
  const days=[...new Set(rows.filter(r=>r.source===source&&r.outcome==='SETTLED'&&Number.isSafeInteger(r.target)&&r.target+303000<=now&&Number.isFinite(r.settledAt)&&r.settledAt!<=now).map(r=>new Date(r.target).toISOString().slice(0,10)))].sort();
  const trainDays=days.slice(0,10),testDays=days.slice(10,20);
  const groups=names.map(name=>{const rs=trials.filter(r=>r.source===source&&r.name===name);return {name,all:summarize(rs),train:summarize(rs.filter(r=>trainDays.includes(r.day))),test:summarize(rs.filter(r=>testDays.includes(r.day)))};});
  // Candidate choice uses only the earlier cohort. The later cohort is never
  // used for choosing a winner, and this review does not change live signals.
  const candidate=groups.filter(g=>g.train.n>=100&&g.train.days>=10&&g.train.netR>0&&g.train.netR>g.train.baselineR).sort((a,b)=>b.train.meanR!-a.train.meanR!||a.name.localeCompare(b.name))[0];
  const testReady=!!candidate&&testDays.length===10&&candidate.test.n>=100&&candidate.test.days>=10;
  return {source,observedDays:days.length,trainDays,testDays,groups,candidate:candidate?.name??null,reviewStatus:!candidate?'INSUFFICIENT_OR_NO_TRAIN_EDGE':!testReady?'INSUFFICIENT_LATER_DATA':candidate.test.netR>0&&candidate.test.netR>candidate.test.baselineR?'POSITIVE_LATER_REVIEW':'FAILED_LATER_REVIEW',eligibleForLive:false};
 })};
}
export type DecisionMarker={id:string;source:string;issuedAt:number;target:number;price:number;side:'BUY'|'SELL';wave:'END_UP'|'END_DOWN'|'NONE';outcome:string;result?:string};
export function goldDecisionMarkers(rows:readonly MarketMemoryRow[],now:number):DecisionMarker[]{
 const seen=new Set<string>(),out:DecisionMarker[]=[];
 for(const r of rows){
  const d=r.unifiedDecision,p=d?.plan;
  if(!p||p.version!=='GOLD_UNIFIED_V1'||p.tradeAuthorized!==false||!side(p.side)||p.issuedAt!==r.observedAt||p.issuedAt>now||r.target-p.issuedAt<1000||r.target-p.issuedAt>30000||p.reference!==r.mid||!Number.isFinite(p.reference)||p.reference<=0||!['END_UP','END_DOWN','NONE'].includes(d.wave))continue;
  if(d.wave==='END_UP'&&p.side!=='SELL'||d.wave==='END_DOWN'&&p.side!=='BUY')continue;
  const id=r.source+'|'+r.target;if(seen.has(id))continue;seen.add(id);
  out.push({id,source:r.source,issuedAt:p.issuedAt,target:r.target,price:p.reference,side:p.side as 'BUY'|'SELL',wave:d.wave,outcome:r.outcome,result:d.result?.model?.exit});
 }
 return out.sort((a,b)=>a.issuedAt-b.issuedAt).slice(-2016);
}
