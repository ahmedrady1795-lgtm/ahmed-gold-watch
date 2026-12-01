const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const ex={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/ict-h4-context.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports:ex});
const {closedIctHours,aggregateIctHours,analyzeIctH4}=ex;
const H=3600000,t=Date.parse('2026-11-16T00:00:00Z'),now=t+144*H;
const bars=Array.from({length:144},(_,i)=>({time:t+i*H,open:100+i*.1,close:100+i*.1+.04,high:100+i*.1+.2,low:100+i*.1-.1}));
const h=closedIctHours(bars,now),h4=aggregateIctHours(h,4,now);
assert.equal(h4.length,36);assert.equal(h4[0].open,bars[0].open);assert.equal(h4[0].close,bars[3].close);
assert.equal(aggregateIctHours(h,24,now).length,6);
assert.equal(aggregateIctHours(h.filter((_,i)=>i!==2),4,now).length,35);
assert.equal(aggregateIctHours(closedIctHours([...bars,{...bars[2],close:100.3}],now),4,now).length,35);
assert.equal(aggregateIctHours(closedIctHours(bars,now-1),4,now-1).length,35);
const s=analyzeIctH4(bars,now);assert.equal(s.ready,true);assert.equal(s.tradeAuthorized,false);
assert.equal(JSON.stringify(analyzeIctH4([...bars,{...bars[0],time:now}],now)),JSON.stringify(s));
assert.equal(analyzeIctH4(bars.slice(0,12),now).ready,false);
assert.equal(analyzeIctH4(bars,now+24*H).ready,false);
assert.equal(s.pivots.every(p=>p.at>=p.time+12*H),true);
console.log('PASS complete UTC H4/D1 aggregation, gap and duplicate handling, no future or partial candles, no trading authorization');

const {assessIctDecision}=ex;
const ctx={...s,bias:'SELL',internalBias:'BUY',fib:{low:90,high:110,f618:102.36,f705:104.1,f786:105.72},
 scenario:{entry:{side:'SELL',frame:'H4',kind:'OB',low:104,high:106,at:now-4*H,touched:false},invalidation:110,targets:[{price:95,label:'SSL'}],conditional:true,confluence:true},demand:[{side:'BUY',frame:'H4',kind:'OB',low:94,high:96,at:now-4*H,touched:false}],supply:[]};
const args={now:now+5000,price:105,quoteAt:now+4000,sourceReady:true,m1:[],m5:[]};
assert.equal(assessIctDecision(ctx,args).stage,'AT_ZONE');
assert.equal(assessIctDecision(ctx,args).position,'PREMIUM');
assert.equal(assessIctDecision(ctx,{...args,price:95}).stage,'TARGET_APPROACH');
assert.equal(assessIctDecision(ctx,{...args,price:111}).stage,'INVALIDATED');
assert.equal(assessIctDecision(ctx,{...args,quoteAt:now-30000}).stage,'NO_CONTEXT');
assert.equal(assessIctDecision(ctx,args).side,'WAIT');
assert.equal(assessIctDecision(ctx,args).tradeAuthorized,false);
console.log('PASS: fusion context distinguishes retrace, zone, target reaction watch and invalidation; no stale or unauthorized entry');

const m1=Array.from({length:8},(_,i)=>({time:now-(8-i)*60000,open:105.2,close:105.1,high:105.4,low:104.8}));
m1[7]={...m1[7],open:105.2,high:105.4,low:103.4,close:103.5};
const m5=Array.from({length:8},(_,i)=>({time:now-(8-i)*300000,open:107-i*.45,close:106.7-i*.45,high:107.1-i*.45,low:106.6-i*.45}));
const pressure={asOf:now+3000,sources:['venueA','venueB'],strongSide:'SELL',state:'SELL',historyReady:true,delta:-50,fastBuyPct:20};
const sale={...args,price:103.5,m1,m5,flow:pressure};
assert.equal(assessIctDecision(ctx,sale).side,'SELL');
assert.equal(assessIctDecision(ctx,sale).stage,'REJECTION');
assert.equal(assessIctDecision(ctx,{...sale,flow:{...pressure,historyReady:false}}).side,'WAIT');
assert.equal(assessIctDecision(ctx,{...sale,flow:{...pressure,state:'CONFLICT'}}).side,'WAIT');
assert.equal(assessIctDecision(ctx,{...sale,quoteAt:now-1}).side,'WAIT');
assert.equal(assessIctDecision(ctx,{...sale,m1:m1.filter((_,i)=>i!==3)}).side,'WAIT');
const mirror=b=>({...b,open:200-b.open,close:200-b.close,high:200-b.low,low:200-b.high});
const correction={...args,price:96.5,m1:m1.map(mirror),m5:m5.map(mirror),flow:{...pressure,strongSide:'BUY',state:'BUY',delta:50,fastBuyPct:80}};
assert.equal(assessIctDecision(ctx,correction).side,'BUY');
assert.equal(assessIctDecision(ctx,correction).mode,'CORRECTION');
assert.equal(assessIctDecision(ctx,correction).h4,'SELL');
assert.equal(assessIctDecision(ctx,correction).tradeAuthorized,false);
console.log('PASS: aligned rejection, countertrend correction, stale quote, missing bars and flow conflict');

const highs=[105,106,110,106,105,106,112,108,106,106,107,108,109,110,111,112];
const lows=[100,99,98,99,100,101,100,101,102,101,100,101,102,103,102,103];
const swingHours=highs.flatMap((high,i)=>Array.from({length:4},(_,j)=>({time:t+(i*4+j)*H,open:104,close:104,high,low:lows[i]})));
const lean=analyzeIctH4(swingHours,t+64*H);assert.equal(lean.ready,true);assert.equal(lean.bias,'BUY');assert.equal(lean.biasBasis,'CONFIRMED_SWINGS');assert.equal(lean.tradeAuthorized,false);
console.log('PASS ICT paired confirmed HH and HL without invented BOS or execution');

const ids=['Bybit XAUUSDT perpetual','OKX XAUUSDT perpetual'];
const extraFlow={...pressure,historyReady:false,sources:[...ids,'Kraken PAXG/USD proxy'],persistentSourceIds:ids,persistentBuyPct:20};
assert.equal(assessIctDecision(ctx,{...sale,flow:extraFlow}).side,'SELL');
assert.equal(assessIctDecision(ctx,{...sale,flow:{...extraFlow,persistentBuyPct:80}}).side,'WAIT');
console.log('PASS ICT qualified persistent source cohort and opposing long pressure guard');

for(const e of [...lean.events,...lean.internalEvents])assert.ok(e.originTime<e.time&&e.at<=t+64*H);
const chart=fs.readFileSync('components/IctH4Chart.tsx','utf8');
assert.match(chart,/xAt\(e.originTime\)/);
assert.match(chart,/rows=s.h4.slice\(-80\)/);
assert.match(chart,/decision\?\.stage!=='INVALIDATED'/);
assert.match(chart,/rows.findIndex\(b=>b.time>=z.at\)/);
console.log('PASS ICT confirmed event anchors, historical zone start and conditional path guards');
