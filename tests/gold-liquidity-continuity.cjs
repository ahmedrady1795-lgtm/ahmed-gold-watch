const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
function load(path){const exports_={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports:exports_});return exports_;}
const {combineGoldLiquidity,goldLiquidityDisplay,retainGoldVenueSamples}=load('lib/gold-liquidity-meter.ts');
const {readKrakenPaxgFlow}=load('lib/paxg-flow.ts');
const now=1700000000000;
const a={source:'Bybit XAUUSDT perpetual',side:'NEUTRAL',observedAt:now-1000,tradeAt:now-2000,count:15,tradeDeltaPct:-60};
const b={...a,source:'Binance XAUUSDT perpetual',tradeDeltaPct:-40};
const prior={...a,venueSamples:[a,b]};
const retained=retainGoldVenueSamples(a,prior,now);
assert.equal(retained.venueSamples.length,2);
assert.equal(retained.venueSamples.find(v=>v.source===b.source).tradeAt,b.tradeAt);
const live=combineGoldLiquidity(retained,null,now,true);
assert.equal(live.sources.length,2);
const gone=combineGoldLiquidity(retained,null,now+12000,true);
assert.equal(gone.sources.length,0);
const display=goldLiquidityDisplay(gone,live,now+12000,true);
assert.equal(display.buyPct,live.buyPct);
assert.equal(display.displayStatus,'LAST');
assert.equal(display.strongSide,'WAIT');
assert.equal(display.liveSources,0);
assert.equal(goldLiquidityDisplay(gone,live,now+61000,true).buyPct,live.buyPct);
assert.equal(goldLiquidityDisplay(gone,live,now+86400000,false).displayStatus,'LAST');
assert.equal(goldLiquidityDisplay(gone,live,now+86400000,false).strongSide,'WAIT');
const k=readKrakenPaxgFlow(null,[['3600','1',(now-2000)/1000+.0002,'b'],['3601','1',(now-1500)/1000+.0003,'b'],['3602','1',(now-1000)/1000+.0004,'s']],now);
assert.ok(Number.isSafeInteger(k.tradeAt));
assert.equal(combineGoldLiquidity(null,k,now,true).sources.length,1);
console.log('PASS: venue retention, timestamp precision, stale display isolated from signals');
const history={source:a.source,asOf:a.tradeAt,count:40,spanSeconds:45,buy60s:80,sell60s:20};
const initial=retainGoldVenueSamples({...a,crossFlow:{venues:[history]}},null,now);
const updated=retainGoldVenueSamples({...a,tradeAt:now,observedAt:now},initial,now);
assert.equal(combineGoldLiquidity(updated,null,now,true).buyPct,68);
assert.equal(combineGoldLiquidity(updated,null,now+12000,true).buyPct,null);
const {goldSignalConflict}=load('lib/gold-liquidity-meter.ts');
assert.equal(goldSignalConflict('SELL',{...live,strongSide:'BUY'},[]),true);
assert.equal(goldSignalConflict('BUY',{...live,strongSide:'WAIT'},['SELL']),true);
assert.equal(goldSignalConflict('BUY',{...live,strongSide:'BUY'},['BUY']),false);

// Failed or thin refreshes must not replace a still-fresh valid venue observation.
const {GOLD_LIQUIDITY_SOURCE_COUNT}=load('lib/gold-liquidity-meter.ts');
assert.equal(GOLD_LIQUIDITY_SOURCE_COUNT,5);
const bad=retainGoldVenueSamples({...a,tradeAt:now,observedAt:now,count:2,tradeDeltaPct:100},prior,now);
assert.equal(bad.venueSamples.find(v=>v.source===a.source).tradeAt,a.tradeAt);
const thin=retainGoldVenueSamples({...a,observedAt:now,count:3,tradeDeltaPct:100},prior,now);
assert.equal(thin.venueSamples.find(v=>v.source===a.source).count,a.count);
assert.equal(combineGoldLiquidity(bad,null,now+12000,true).sources.length,0);
console.log('PASS: invalid refresh does not evict live sample; source count is honest');

const thinner={...a,count:3,tradeDeltaPct:100,executionHistory:history};
assert.equal(combineGoldLiquidity({...a,venueSamples:[a,thinner]},null,now,true).buyPct,20,'thin duplicate cannot displace populated tape merely by supplying history');

// A stale embedded history must not mask a qualified current venue history.
const staleHistory={...history,asOf:now-15000};
const recovered=combineGoldLiquidity({...a,executionHistory:staleHistory,crossFlow:{venues:[history]}},null,now,true);
assert.equal(recovered.buyPct,68);
assert.equal(recovered.historyReady,true);
console.log('PASS: freshest qualified execution history wins');

const twoHist=combineGoldLiquidity({...a,executionHistory:history,venueSamples:[{...b,executionHistory:{...history,source:b.source}}]},null,now,true);
assert.equal(twoHist.persistentBuyPct,80);assert.equal(twoHist.persistentSources,2);assert.equal(twoHist.persistentSourceIds.length,2);
assert.equal(twoHist.fastBuyPct,25);assert.equal(recovered.persistentBuyPct,undefined);
assert.equal(goldLiquidityDisplay(gone,twoHist,now+12000,true).persistentBuyPct,undefined);
console.log('PASS fast execution separated from qualified long pressure; no stale live pressure');

const ratios=live.venueRatios;
assert.equal(ratios.length,2);
assert.equal(ratios.find(r=>r.source===a.source).buyPct,20);
assert.equal(ratios.find(r=>r.source===b.source).sellPct,70);
assert.ok(Math.abs(ratios.reduce((n,r)=>n+r.weightPct,0)-100)<1e-9);
assert.equal(goldLiquidityDisplay(gone,live,now+12000,true).venueRatios.length,0);
assert.equal(goldLiquidityDisplay(live,null,now,false).buyPct,null);
const olderHistory={...history,asOf:now-9000};
const older=combineGoldLiquidity({...a,tradeAt:now-5000,executionHistory:olderHistory},null,now,true);
assert.equal(older.asOf,olderHistory.asOf,'age must include oldest actually used history');
assert.equal(older.venueRatios[0].historyAt,olderHistory.asOf);
assert.equal(older.venueRatios[0].historyBuyPct,80);
console.log('PASS per-venue percentages and weights, conservative history age, stale and closed market isolation');

const {restoreGoldLiquidityDisplay}=load('lib/gold-liquidity-meter.ts');
const restored=restoreGoldLiquidityDisplay({asOf:live.asOf,buyPct:live.buyPct,sellPct:live.sellPct,strongSide:'BUY',sources:['forged']},now+86400000);
assert.equal(restored.strongSide,'WAIT');assert.equal(restored.sources.length,0);assert.equal(goldLiquidityDisplay(gone,restored,now+86400000,true).buyPct,live.buyPct);assert.equal(restoreGoldLiquidityDisplay({asOf:now+1,buyPct:80,sellPct:20},now),null);assert.equal(restoreGoldLiquidityDisplay({asOf:now,buyPct:90,sellPct:90},now),null);
console.log('PASS persistent last-known display across outage, market close and reload; no live authorization');

const {goldFlowDisplayClock}=load('lib/gold-liquidity-meter.ts');
const justReceived={...a,observedAt:now+400,tradeAt:now+200,clientReceivedAt:now+500};
assert.equal(combineGoldLiquidity(justReceived,null,now,true).buyPct,null,'decision clock must reject future samples');
assert.equal(goldFlowDisplayClock(now,justReceived),now+500);
assert.equal(combineGoldLiquidity(justReceived,null,goldFlowDisplayClock(now,justReceived),true).buyPct,20);
assert.equal(goldFlowDisplayClock(now,{...a,clientReceivedAt:now+30000}),now);
assert.equal(goldFlowDisplayClock(now,{...a,observedAt:now+1000}),now);
assert.equal(goldFlowDisplayClock(now+12000,justReceived),now+12000);
console.log('PASS receipt-clock alignment for display only, no future-timestamp authorization');

const win={seconds:5,asOf:now-1000,sampledAt:now,count:10,buy:7,sell:3};
const wh={...history,windows:[win,{...win,seconds:60,count:40,buy:2,sell:8}]};
const windows=combineGoldLiquidity({...a,executionHistory:wh},null,now,true).pressureWindows;
assert.equal(windows.find(x=>x.seconds===5).buyPct,70);assert.equal(windows.find(x=>x.seconds===60).buyPct,20);
assert.equal(combineGoldLiquidity({...a,executionHistory:wh},null,now+6000,true).pressureWindows.some(x=>x.seconds===5),false);
assert.equal(goldLiquidityDisplay(gone,{...live,pressureWindows:windows},now+12000,true).pressureWindows.length,0);
assert.equal(combineGoldLiquidity({...a,executionHistory:{...wh,windows:[{...win,sampledAt:now+1}]}},null,now,true).pressureWindows.length,0);
console.log('PASS fixed observed pressure horizons, original timestamps, no stale short horizon');
