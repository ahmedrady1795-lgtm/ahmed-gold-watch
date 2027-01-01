import assert from 'node:assert/strict';
import fs from 'node:fs';
import {goldBrainStability,goldBrainFilterAudit} from '../lib/brain-stability.ts';
import {settleGoldEdge} from '../lib/gold-edge-challenge.ts';
import {mergeMarketMemory} from '../lib/gold-market-memory.ts';
import {goldVariantReport} from '../lib/gold-edge-variants.ts';

const day0=Date.UTC(2026,0,2),dayMs=86400000,now=day0+40*dayMs;
function row(day,i,wins=true,source='Biquote · MT5 XAUUSD candles',regime='RANGE'){
 const target=day0+day*dayMs+i*300000;
 const mid=100,atr=1,spread=.1,observedAt=target-10000,baseline='SELL';
 const plan={version:'GOLD_EDGE_V2',issuedAt:observedAt,side:'BUY',setup:'CONTINUATION',baseline,contextBasis:'H1',reference:mid,atr,spread,reason:'TEST',tradeAuthorized:false};
 const other=wins?101.4:98.6;
 const candles=[{time:target,open:100,close:other,high:Math.max(100,other),low:Math.min(100,other)},...Array.from({length:4},(_,j)=>({time:target+(j+1)*60000,open:other,high:other,low:other,close:other}))];
 return {target,observedAt,source,quoteAt:observedAt-1000,mid,spread,atr,baseline,regime,outcome:'SETTLED',settledAt:target+303000,open:100,close:other,high:Math.max(100,other),low:Math.min(100,other),direction:wins?'BUY':'SELL',edgeVariants:[{name:'CONTINUATION',plan,result:settleGoldEdge(plan,target,candles,target+303000)}]};
}
const run=rows=>goldBrainStability(rows,now);
const get=rows=>{const out=run(rows);assert.equal(out.groups.length,1);assert.equal(out.tradeAuthorized,false);assert.equal(out.groups[0].eligibleForLive,false);return out.groups[0];};
const many=(fn)=>Array.from({length:10},(_,d)=>Array.from({length:10},(_,i)=>fn(d,i))).flat();
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const robustRows=many((d,i)=>row(d,i,true,undefined,d%2?'TREND_UP':'COMPRESSION'));
const robust=get(robustRows);
assert.equal(robust.n,100);assert.equal(robust.days,10);assert.equal(robust.status,'REVIEW_ONLY');
close(robust.netR,110);close(robust.baselineR,-115);close(robust.stress01R,100);close(robust.stress02R,90);
close(robust.early.stress01R,50);close(robust.late.stress01R,50);close(robust.leaveBestDayOutR,90);
assert.equal(robust.stressPositiveDays,10);assert.equal(robust.stressNegativeDays,0);assert.equal(robust.regimeCohorts.length,2);
assert.equal(robust.regimeCohorts[0].n,50);assert.equal(robust.regimeCohorts[1].n,50);
assert.equal(get(robustRows.slice(0,99)).status,'INSUFFICIENT');
assert.equal(get(many((d,i)=>row(d,i,false))).status,'NEGATIVE_EDGE');
const concentrated=[...Array.from({length:100},(_,i)=>row(0,i,true)),...Array.from({length:9},(_,d)=>Array.from({length:5},(_,i)=>row(d+1,i,false))).flat()];
const fragile=get(concentrated);assert.equal(fragile.status,'FRAGILE');assert.ok(fragile.stress01R>0&&fragile.leaveBestDayOutR<0);assert.ok(fragile.late.stress01R<0);

const first=row(0,0),clone=structuredClone(first),wrong=structuredClone(first);wrong.edgeVariants[0].plan.side='SELL';
assert.equal(get([first,clone]).n,1,'identical duplicates never count twice');
const conflicts=run([first,wrong,clone]);assert.equal(conflicts.conflictingObservations,1);assert.equal(conflicts.groups.length,0);
const split=run([first,row(0,0,true,'Deriv · XAUUSD')]);assert.equal(split.groups.length,2);assert.ok(split.groups.every(g=>g.n===1));

const broken=row(0,1);broken.edgeVariants[0].result.model.netR+=.1;
const impossible=row(0,2);impossible.edgeVariants[0].result.model={exit:'STOP',grossR:-1,netR:-1.15,ambiguous:false};
const future=row(0,3);future.settledAt=now+1;
const gap=row(0,4);gap.open=100.7;gap.low=100.7;
const noSpread=row(0,5);noSpread.spread=null;noSpread.edgeVariants[0].plan.spread=null;
const noBaseline=row(0,6);noBaseline.baseline='WAIT';noBaseline.edgeVariants[0].plan.baseline='WAIT';
const missing=row(0,7);delete missing.edgeVariants[0].result;
const invalidPlan=row(0,8);invalidPlan.edgeVariants[0].plan.issuedAt=invalidPlan.target+1;
const futureObservation=row(0,9);futureObservation.observedAt=now+1;
const outcome=get([first,broken,impossible,future,gap,noSpread,noBaseline,missing,invalidPlan,futureObservation]);
assert.equal(outcome.n,1);assert.equal(outcome.issued,8);
assert.deepEqual(outcome.excluded,{UNRESOLVED:1,NO_SPREAD:1,NO_BASELINE:1,GAP:1,INVALID_RESULT:2,MISSING_RESULT:1});
assert.equal(outcome.issued,outcome.n+Object.values(outcome.excluded).reduce((a,b)=>a+b,0));

const filterRow=(day,i,wins,gate='ALL_ALIGNED')=>{
 const r=row(day,i,wins);
 const filtered={...r,firstThreshold:wins?'BUY':'SELL',firstMinute:1,priceSetupAudit:{version:'PRICE_SETUP_AUDIT_V1',issuedAt:r.observedAt,geometry:'BUY',ict:gate==='ICT_NOT_ALIGNED'?'SELL':'BUY',flow:gate==='NO_FLOW'?'WAIT':gate==='FLOW_OPPOSITE_OR_WEAK'?'SELL':'BUY',gate,tradeAuthorized:false}};
 if(gate==='NO_GEOMETRY')filtered.priceSetupAudit.geometry='WAIT';
 return filtered;
};
const a=filterRow(0,1,true),b=filterRow(0,2,false),missingDirection=filterRow(0,3,true);missingDirection.firstThreshold='AMBIGUOUS';
const geometryAbsent=filterRow(0,4,true,'NO_GEOMETRY'),opposite=filterRow(0,5,true,'FLOW_OPPOSITE_OR_WEAK');
const invalidGate=filterRow(0,6,true);invalidGate.priceSetupAudit.flow='WAIT';
const impossibleMove=filterRow(0,7,true);impossibleMove.firstThreshold='SELL';
const filter=goldBrainFilterAudit([a,b,a,missingDirection,geometryAbsent,opposite,invalidGate,impossibleMove],now);
assert.equal(filter.tradeAuthorized,false);assert.equal(filter.groups.length,3);
const aligned=filter.groups.find(g=>g.gate==='ALL_ALIGNED');assert.equal(aligned.observed,4);assert.equal(aligned.settled,4);assert.equal(aligned.paired,2);assert.equal(aligned.geometryHits,1);assert.equal(aligned.baselineHits,1);
const absent=filter.groups.find(g=>g.gate==='NO_GEOMETRY');assert.equal(absent.strongMoves,1);assert.equal(absent.paired,0);
assert.equal(filter.groups.find(g=>g.gate==='FLOW_OPPOSITE_OR_WEAK').geometryHits,1);
const conflictFilter=structuredClone(a);conflictFilter.priceSetupAudit.ict='SELL';conflictFilter.priceSetupAudit.gate='ICT_NOT_ALIGNED';
assert.equal(goldBrainFilterAudit([a,conflictFilter,a],now).conflictingObservations,1);

// Exercise the same public archives as the build-time /brain-evidence page.
// Data snapshots may grow, so compare against the existing same-archive scorer.
const base=JSON.parse(fs.readFileSync('archive/gold-preparation-lead.json','utf8'));
const delta=JSON.parse(fs.readFileSync('archive/preparation-release-delta.json','utf8'));
const merged=mergeMarketMemory(Date.now(),base.marketMemory,delta.marketMemory),actual=goldBrainStability(merged),reference=goldVariantReport(merged);
assert.ok(actual.groups.some(g=>g.n>0));assert.ok(actual.groups.every(g=>g.eligibleForLive===false));
assert.ok(actual.groups.every(g=>g.n<=g.issued&&g.issued<=g.observed));
for(const g of actual.groups.filter(g=>g.family==='V2'&&g.n)){
 const ref=reference.groups.find(r=>r.source===g.source&&r.name===g.name&&r.key.split('|').at(-1)===g.context);
 assert.ok(ref&&g.n<=ref.scored);
 if(g.n===ref.scored){close(g.netR,ref.netR);close(g.baselineR,ref.baselineNetR);}
 assert.equal(g.n,g.regimeCohorts.reduce((n,c)=>n+c.n,0));
}
const realFilters=goldBrainFilterAudit(merged);assert.ok(realFilters.groups.some(g=>g.paired>0));assert.ok(realFilters.groups.every(g=>g.geometryHits<=g.paired&&g.baselineHits<=g.paired&&g.paired<=g.strongMoves&&g.strongMoves<=g.settled&&g.settled<=g.observed));
console.log('PASS: retrospective paper stability, independent method/source cohorts, chronological day splits, friction, dominant-day sensitivity, duplicate conflicts, invalid result/path exclusion, strict filter attribution, and actual archive reconciliation; no trading authority');
