const a=require('node:assert/strict');
const {inspectFrameQuality,marketQualityBrain}=require('../lib/qannas-market-quality.ts');
const now=1800000000000;
const rows=(period=60000,n=32,mode='trend')=>Array.from({length:n},(_,i)=>{
 const p=100+(mode==='range'?((i%2)*.2):i*.2);
 const range=mode==='squeeze'&&i>=24?.1:1;
 return {time:Math.floor(now/period)*period-(n-i)*period,open:p,close:p+.03,high:p+range,low:p-range}
});
const base=rows();
const q=inspectFrameQuality('M1',base,now,true,false);
a.equal(q.state,'CURRENT');a.equal(q.regime,'TREND');a.equal(q.count,32);
a.equal(inspectFrameQuality('M1',rows(60000,32,'squeeze'),now,true,false).regime,'SQUEEZE');
a.equal(inspectFrameQuality('M1',rows(60000,32,'range'),now,true,false).regime,'RANGE');
a.equal(inspectFrameQuality('M1',base,now,false,false).state,'CLOSED');
a.equal(inspectFrameQuality('M1',base,now,true,true).state,'HISTORICAL');
a.equal(inspectFrameQuality('M1',base,now+120000,true,false).state,'STALE');
a.equal(inspectFrameQuality('M1',base.slice(1),now,true,false).state,'NO_DATA');
a.equal(inspectFrameQuality('M1',base.map((b,i)=>i===3?{...b,time:b.time-60000}:b),now,true,false).state,'GAP');
a.equal(inspectFrameQuality('M1',base.map((b,i)=>i===3?{...b,low:200}:b),now,true,false).state,'GAP');
a.equal(inspectFrameQuality('M1',[...base,{time:now+60000,open:1,high:10,low:1,close:9}],now,true,false).state,'GAP');
a.deepEqual(inspectFrameQuality('M1',[...base,{time:now,open:1,high:10000,low:.01,close:9999}],now,true,false),q,'forming candle cannot affect closed-bar measurement');
const combined=marketQualityBrain({now,marketOpen:true,historical:false,m1:base,m5:rows(300000),m15:rows(900000)});
a.equal(combined.currentCount,3);a.equal(combined.tradeAuthorized,false);
a.equal(marketQualityBrain({now,marketOpen:false,historical:false,m1:base,m5:rows(300000),m15:rows(900000)}).currentCount,0);
console.log('PASS: read-only 3-frame market quality, no future bars, gap/stale/closed gating and genuine range compression');
