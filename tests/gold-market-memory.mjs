import assert from 'node:assert/strict';
import {captureMarketMemory,settleMarketMemory,mergeMarketMemory,marketMemoryReport,compressionShadowReport,prewaveReport,prewaveObservedQuotes} from '../lib/gold-market-memory.ts';
const target=Date.parse('2026-11-26T19:35:00Z'),now=target-20000;
const source='Biquote · MT5 XAUUSD candles';
const bars=Array.from({length:16},(_,i)=>{const p=3500+i*.1;return {time:target-(17-i)*60000,open:p,close:p+.05,high:p+.1,low:p-.1};});
const q={ok:true,status:'live',source:'Biquote · MT5 XAUUSD',price:3501.6,bid:3501.58,ask:3501.62,sourceTime:now-1000,fetchedAt:now};
const flow={asOf:now-1000,sources:['Bybit XAUUSDT perpetual','OKX XAUUSDT perpetual'],strongSide:'BUY',delta:40,fastBuyPct:80};
const snap=captureMarketMemory(now,source,bars,q,flow);
assert.ok(snap);assert.equal(snap.target,target);assert.equal(snap.outcome,'PENDING');assert.equal(snap.flowSources,2);
assert.equal(captureMarketMemory(now,source,bars,{...q,sourceTime:now-15000},flow),null);
assert.equal(captureMarketMemory(now,source,bars.filter((_,i)=>i!==8),q,flow),null);
assert.deepEqual(captureMarketMemory(now,source,[...bars,{time:target,open:3500,close:4000,high:4100,low:3400}],q,flow),snap);
assert.equal(captureMarketMemory(now,source,bars,q,{...flow,asOf:now-15000}).flowDelta,null);
const future=Array.from({length:5},(_,i)=>({time:target+i*60000,open:3500+i*.1,close:3500+i*.1+.05,high:3500+i*.1+.11,low:3499.95+i*.1}));
assert.equal(settleMarketMemory([snap],target+60000,source,future)[0].outcome,'PENDING');
const settled=settleMarketMemory([snap],target+303000,source,future)[0];
assert.equal(settled.outcome,'SETTLED');assert.equal(settled.direction,'BUY');assert.equal(settled.firstThreshold,'BUY');
assert.equal(settleMarketMemory([snap],target+303000,'foreign',future)[0].outcome,'PENDING');
assert.equal(settleMarketMemory([snap],target+900000,source,future.slice(1))[0].outcome,'UNKNOWN');
const both=[{...future[0],high:3501,low:3499},...future.slice(1)];
assert.equal(settleMarketMemory([snap],target+303000,source,both)[0].firstThreshold,'AMBIGUOUS');
assert.deepEqual(mergeMarketMemory(target+303000,[snap],[settled]),[settled]);
assert.deepEqual(mergeMarketMemory(target+303000,[snap],[{...settled,mid:1}]),[snap]);
assert.equal(marketMemoryReport([settled]).settled,1);
console.log('PASS: market memory captures no-signal windows, past-only data, source integrity, ambiguous excursions and immutable checkpoint');

// Compression challenger is frozen before the target and evaluated on the
// same observations as the simple last-closed body baseline.
const compressed=bars.map((b,i)=>({...b,open:3500,close:3500+(i===15?.01:0),high:3500.1,low:3499.9}));
const inverse=captureMarketMemory(now,source,compressed,q,flow);
assert.equal(inverse.regime,'COMPRESSION');
assert.equal(inverse.compressionShadow?.basis,'INVERSE_BODY');
assert.equal(inverse.compressionShadow?.side,'SELL');
const persistent=captureMarketMemory(now,source,compressed,q,{...flow,historyReady:true,state:'BUY'});
assert.equal(persistent.compressionShadow?.basis,'PERSISTENT_PROXY');
assert.equal(persistent.compressionShadow?.side,'BUY');
assert.equal(captureMarketMemory(now,source,compressed,q,{...flow,historyReady:true,state:'CONFLICT'}).compressionShadow?.basis,'INVERSE_BODY');
const judged=settleMarketMemory([inverse],target+303000,source,future)[0];
assert.deepEqual(judged.compressionShadow,inverse.compressionShadow);
const result=compressionShadowReport([judged,judged]).groups.find(g=>g.basis==='INVERSE_BODY');
assert.equal(result.graded,1);assert.equal(result.hits,0);assert.equal(result.baselineHits,1);
assert.equal(compressionShadowReport([{...judged,compressionShadow:{...judged.compressionShadow,issuedAt:target}}]).groups[1].issued,0);
console.log('PASS compression challenger freezes pre-open, separates proxy and inverse-body, compares paired outcomes');

const recorded=captureMarketMemory(now,source,bars,q,flow,undefined,{quotes:[]});
assert.equal(recorded.prewave.version,'PREWAVE_V1');
assert.equal(recorded.prewave.side,'WAIT');
const missed=settleMarketMemory([recorded],target+303000,source,future)[0];
const cohort=prewaveReport([missed,missed],target+303000).groups[0];
assert.equal(cohort.observed,1);assert.equal(cohort.missed,1);
assert.equal(prewaveReport([missed],target).groups[0].settled,0);
assert.deepEqual(mergeMarketMemory(target+303000,[recorded],[{...missed,prewave:{...recorded.prewave,side:'BUY'}}])[0].prewave,recorded.prewave);
console.log('PASS prewave immutable memory, missed moves and no future outcomes');

const oldTick={...q,price:3501.4,sourceTime:now-13000,fetchedAt:now-12000};
const middleTick={...q,price:3501.5,sourceTime:now-7000,fetchedAt:now-6000};
assert.deepEqual(prewaveObservedQuotes([oldTick,middleTick],q,now).map(v=>v.at),
 [oldTick.sourceTime,middleTick.sourceTime,q.sourceTime],
 'a genuine prior tick received fresh 12s earlier is not a stale current quote');
assert.equal(Number.isNaN(prewaveObservedQuotes([{...oldTick,source:'other'},middleTick],q,now)[0].at),true);
assert.equal(Number.isNaN(prewaveObservedQuotes([{...oldTick,sourceTime:now-22000},middleTick],q,now)[0].at),true);
assert.equal(Number.isNaN(prewaveObservedQuotes([{...oldTick,sourceTime:oldTick.fetchedAt+1},middleTick],q,now)[0].at),true);
console.log('PASS prospective quote sequence retains original observation times and rejects stale/foreign/future-at-receipt quotes');

const {GOLD_MEMORY_LIMIT}=await import('../lib/gold-market-memory.ts');
assert.equal(GOLD_MEMORY_LIMIT,7200);
const memoryRows=Array.from({length:7201},(_,i)=>{const t=target+i*300000;return {...snap,target:t,observedAt:t-20000,quoteAt:t-21000};});
const retained=mergeMarketMemory(memoryRows.at(-1).target,memoryRows);assert.equal(retained.length,7200);assert.equal(retained[0].target,target+300000);
console.log('PASS expanded GOLD research retention, bounded to 7200 genuine windows');
