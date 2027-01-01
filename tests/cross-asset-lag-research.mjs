import assert from 'node:assert/strict';
import {auditCrossAssetLag,LAG_BAR_MS as S} from '../lib/cross-asset-lag-research.ts';
const start=1800000000000-(1800000000000%S);
function bars(moves){
 let value=100;
 return moves.map((m,i)=>({time:start+i*S,close:value*=Math.exp(m)}));
}
const moves=Array.from({length:50},(_,i)=>i%2?.001:-.001);
const b=[...moves],g=[...moves];
// An unusually strong BTC candle and quiet GOLD at the same completed bar.
b[40]=.005;g[40]=0;g[41]=.004;
const btc={source:'BTC frozen test',bars:bars(b)},gold={source:'GOLD frozen test',bars:bars(g)};
const asOf=start+50*S;
const pick=r=>r.results.find(x=>x.direction==='BTC_TO_GOLD'&&x.horizonMinutes===15);
const full=auditCrossAssetLag(gold,btc,asOf);
assert.equal(full.coverage.common,50);assert.equal(full.tradeAuthorized,false);
const complete=pick(full);
assert.equal(complete.issued,1);assert.equal(complete.observed,1);assert.equal(complete.hits,1);
assert.equal(complete.paired,0,'a truly flat follower prior candle has no comparable direction baseline');
assert.equal(complete.status,'COLLECTING');
const atIssue=auditCrossAssetLag(gold,btc,start+41*S);
assert.equal(pick(atIssue).issued,1,'signal exists immediately after its own M15 bar closes');
assert.equal(pick(atIssue).observed,0,'unclosed future candle cannot score');
assert.equal(pick(atIssue).missing,1);
const gap=auditCrossAssetLag({...gold,bars:gold.bars.filter(x=>x.time!==start+41*S)},btc,asOf);
assert.equal(pick(gap).observed,0,'missing future path is never interpolated');
const duplicate=auditCrossAssetLag(gold,{...btc,bars:[...btc.bars,{...btc.bars[40],close:btc.bars[40].close+1}]},asOf);
assert.equal(duplicate.coverage.conflicts.bitcoin,1);assert.equal(pick(duplicate).issued,0);
const noCommon=auditCrossAssetLag(gold,{...btc,bars:btc.bars.map(x=>({...x,time:x.time+S/2}))},asOf);
assert.equal(noCommon.coverage.common,0);
assert.equal(noCommon.sources.dollar,null);
assert.equal(auditCrossAssetLag(gold,btc,NaN).coverage.common,0,'invalid cutoff must fail closed');
console.log('PASS: exact M15 alignment, causal lag issuance, unknown missing futures, no false reference, duplicate rejection, research-only flag');
