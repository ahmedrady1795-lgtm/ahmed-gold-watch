import assert from 'node:assert/strict';
import fs from 'node:fs';
import {GOLD_PREPARATION_VERSION,emptyGoldLeadLedger,readGoldPreparation,
 appendGoldLead,settleGoldLead,safeGoldLeadLedger,mergeGoldLeadLedger,mergeGoldLeadCheckpoints,goldLeadScore,
 goldQuoteMatchesCandles} from '../lib/gold-preparation-lead.ts';
const MIN=60000,now=Date.parse('2026-10-21T10:40:10Z');
const source='Biquote · MT5 XAUUSD candles',quoteSource='Biquote · MT5 XAUUSD';
const start=Math.floor(now/MIN)*MIN;
const bars=Array.from({length:80},(_,i)=>{
 const level=4200+Math.sin(i*.6)*.4;
 return {time:start-(80-i)*MIN,open:level,high:level+.4,low:level-.4,close:level+.05};
});
// A genuine historical destination, formed long before the compression box.
bars[15]={...bars[15],open:4202,high:4204,low:4201,close:4202};
for(let i=72;i<80;i++){
 const j=i-72,low=4199.8+j*.06,close=4200.1+j*.085;
 bars[i]={time:bars[i].time,open:close-.05,low,high:4200.85,close};
}
const quote={ok:true,source:quoteSource,price:4200.7,bid:4200.65,ask:4200.75,
 sourceTime:now-1000,fetchedAt:now,status:'live'};
const read=(over={})=>readGoldPreparation({now,source,bars,quote,marketOpen:true,...over});
const reading=read();assert.ok(reading.plan,reading.reason);
const plan=reading.plan;
assert.equal(plan.setup,'PRESSURE_COIL');assert.equal(plan.side,'BUY');
assert.ok(plan.trigger>quote.ask&&plan.target>plan.trigger&&plan.invalidate<quote.bid);
assert.equal(plan.target,4204,'target is an actual pre-existing swing');
assert.equal(plan.issuedAt,now,'issuance cannot be backdated to the closed setup candle');
assert.equal(plan.version,GOLD_PREPARATION_VERSION);
assert.ok(plan.evidence.includes('PREBREAK_LEAD_BUFFER_V1'));
const near={...quote,price:plan.trigger-.05,bid:plan.trigger-.10,ask:plan.trigger-.025};
assert.equal(read({quote:near}).plan,null,
 'a quote too close to the trigger is not demonstrably pre-break');
const earlier={...bars[0],time:bars[0].time-3*MIN};
assert.deepEqual(read({bars:[earlier,...bars]}).plan,plan,'an older gap cannot block a complete recent window');
const frozen=structuredClone(plan);
assert.equal(read({marketOpen:false}).plan,null);
assert.equal(read({source:'Yahoo Finance · COMEX GC=F proxy'}).plan,null);
assert.equal(read({quote:{...quote,source:'Twelve Data'}}).plan,null);
assert.equal(read({quote:{...quote,sourceTime:now-11000}}).plan,null);
assert.equal(read({quote:{...quote,sourceTime:null,fetchedAt:now}}).plan,null);
assert.equal(read({quote:{...quote,sourceTime:now+5000}}).plan,null);
assert.equal(read({quote:{...quote,bid:4200.8,ask:4200.6}}).plan,null);
assert.equal(read({quote:{...quote,price:plan.trigger+.1,ask:plan.trigger+.2}}).plan,null);
assert.equal(read({bars:[...bars,{...bars.at(-1),time:start}]}).plan,null,'forming candles rejected');
const gap=structuredClone(bars);gap.splice(30,1);
assert.equal(read({bars:gap}).plan,null);
assert.ok(read({now:now+29000,quote:{...quote,sourceTime:now+29000,fetchedAt:now+29000}}).plan,
 'newly closed M1 context can still create an early alert');
assert.equal(read({now:now+36000,quote:{...quote,sourceTime:now+36000,fetchedAt:now+36000}}).plan,null,
 'a 46-second-old setup cannot be advertised as an early signal');
assert.equal(read({now:now+100000,quote:{...quote,sourceTime:now+100000,fetchedAt:now+100000}}).plan,null);
const noDest=bars.map(b=>({...b,high:Math.min(b.high,4200.9)})).filter(b=>b.high>=b.open&&b.high>=b.close);
assert.equal(read({bars:noDest}).plan,null,'no invented extended target');
const mirror=b=>({time:b.time,open:8400-b.open,close:8400-b.close,high:8400-b.low,low:8400-b.high});
const sell=read({bars:bars.map(mirror),quote:{...quote,price:4199.3,bid:4199.25,ask:4199.35}}).plan;
assert.ok(sell);assert.equal(sell.side,'SELL');assert.equal(sell.target,4196);
const nearSell={...quote,price:sell.trigger+.05,bid:sell.trigger+.025,ask:sell.trigger+.10};
assert.equal(read({bars:bars.map(mirror),quote:nearSell}).plan,null,
 'sell rejection uses direction-symmetric quote-to-trigger clearance');
assert.equal(goldQuoteMatchesCandles(quoteSource,source),true);
assert.equal(goldQuoteMatchesCandles(quoteSource,'Exness/MT5 · XAUUSD'),false);

const empty=emptyGoldLeadLedger(),armed=appendGoldLead(empty,plan);
assert.equal(armed.events.length,1);assert.equal(armed.events[0].status,'ARMED');
assert.equal(appendGoldLead(armed,{...plan,issuedAt:now+MIN}),armed,'one active independent case');
assert.equal(goldLeadScore(armed).targetRate,null);assert.equal(goldLeadScore(armed).evaluated,0);
const bar=(at,change={})=>({time:at,open:4200.7,close:4200.72,
 high:plan.trigger-.02,low:plan.invalidate+.1,...change});
const issue=bar(start),breakout=bar(start+MIN,{high:plan.trigger+.15,close:plan.trigger+.05});
const target=bar(start+2*MIN,{open:plan.trigger-.01,high:plan.target+.1,close:plan.target-.1});
const settle=(ledger,rows,at=start+3*MIN+4000,src=source)=>settleGoldLead(ledger,at,src,rows);
assert.equal(settle(armed,[issue],start+MIN-1),armed,'forming issuance minute never settles');
const crossed=settle(armed,[issue,breakout],start+2*MIN+4000);
const e=crossed.events[0];
assert.equal(e.status,'BREAKOUT');assert.equal(e.leadMinSeconds,50);assert.equal(e.leadMaxSeconds,110);
assert.deepEqual(e.breakoutBar,breakout);assert.deepEqual(e.issuanceBar,issue);
assert.equal(e.trigger,plan.trigger);assert.equal(e.issuedAt,now);
const hit=settle(crossed,[target]);
assert.equal(hit.events[0].status,'TARGET');assert.equal(goldLeadScore(hit).targetBeforeStop,1);
assert.equal(goldLeadScore(hit).evaluated,1);
assert.equal(goldLeadScore(hit).resolvedBreakouts,1);
assert.equal(goldLeadScore(hit).targetAfterBreakoutRate,1);
assert.deepEqual(goldLeadScore(hit).leadBufferCohort,
 {alerts:1,observed:1,targetTouches:1,targetRate:1});
assert.equal(goldLeadScore(hit).modelQualified,false);
assert.equal(goldLeadScore(hit).tradingEnabled,false);
assert.equal(settle(hit,[]),hit,'terminal outcome never repaints');
assert.deepEqual(plan,frozen,'frozen plan not mutated');
assert.equal(settle(armed,[{...issue,high:plan.trigger+.1}]).events[0].status,'TIMING_UNPROVEN');
assert.equal(settle(armed,[issue,{...breakout,low:plan.invalidate-.1}]).events[0].status,'AMBIGUOUS');
assert.equal(settle(armed,[issue,bar(start+MIN,{low:plan.invalidate-.1})]).events[0].status,'INVALIDATED');
assert.equal(settle(crossed,[{...target,low:plan.invalidate-.1}]).events[0].status,'AMBIGUOUS');
assert.equal(settle(crossed,[bar(start+2*MIN,{low:plan.invalidate-.1})]).events[0].status,'STOP');
assert.equal(settle(armed,[issue,{...breakout,open:plan.trigger+.1}]).events[0].status,'UNKNOWN');
assert.equal(settle(armed,[issue,breakout],start+3*MIN+4000,'Twelve Data · XAU/USD').events[0].status,'UNKNOWN');
assert.equal(settle(armed,[issue],start+6*MIN).events[0].status,'UNKNOWN','missing bars are excluded');
const noBreak=settle(armed,Array.from({length:6},(_,i)=>bar(start+i*MIN)),start+6*MIN+4000);
assert.equal(noBreak.events[0].status,'NO_BREAK');assert.equal(goldLeadScore(noBreak).targetRate,0);
const expired=settle(crossed,Array.from({length:15},(_,i)=>bar(start+(i+2)*MIN)),start+17*MIN+4000);
assert.equal(expired.events[0].status,'TIMEOUT');
const futureTarget={...target,time:start+3*MIN};
assert.notEqual(settle(crossed,[futureTarget],start+3*MIN+2000).events[0].status,'TARGET');
// Persisted proof is retained even if a provider revises a previously observed
// candle. Future evidence starts at evaluatedThrough, never replays the past.
const revised=settle(crossed,[{...breakout,high:plan.trigger-.01},target]);
assert.equal(revised.events[0].leadMinSeconds,50);
assert.equal(revised.events[0].status,'TARGET');
const restored=safeGoldLeadLedger(hit,start+4*MIN);
assert.equal(restored.events.length,1);assert.equal(restored.events[0].status,'TARGET');
const merged=mergeGoldLeadLedger(armed,hit,start+4*MIN);
assert.equal(merged.events[0].status,'TARGET');
assert.equal(mergeGoldLeadLedger(hit,armed,start+4*MIN).events[0].status,'TARGET');
const tampered=structuredClone(hit);tampered.events[0].target+=1;
assert.equal(mergeGoldLeadLedger(armed,tampered,start+4*MIN).events[0].status,'ARMED','level rewrites rejected');
const forged=structuredClone(hit);forged.events[0].leadMinSeconds=800;
assert.equal(safeGoldLeadLedger(forged,start+4*MIN).events.length,0);
const conflicting=structuredClone(hit);conflicting.events[0].status='STOP';
assert.equal(mergeGoldLeadLedger(hit,conflicting,start+4*MIN).events[0].status,'UNKNOWN');
assert.equal(mergeGoldLeadCheckpoints(start+4*MIN,hit,empty).events.length,1,'empty local cannot erase packaged outcomes');
assert.equal(mergeGoldLeadCheckpoints(start+4*MIN,empty,hit,armed).events[0].status,'TARGET','stale local pending cannot erase archive closure');
assert.equal(mergeGoldLeadCheckpoints(start+4*MIN,hit,conflicting,hit).events[0].status,'UNKNOWN','conflicts stay excluded even when original closure repeats');
assert.equal(mergeGoldLeadCheckpoints(start+4*MIN,armed,{schema:'wrong',events:[hit.events[0]]}).events[0].status,'ARMED','malformed archive cannot settle a pending observation');

const cooled=appendGoldLead(noBreak,{...plan,id:plan.id+':other',issuedAt:now+7*MIN});
assert.equal(cooled,noBreak,'no repeat correlated alerts inside 15 minutes');
const sellArmed=appendGoldLead(empty,sell);
const sellHit=settle(sellArmed,[issue,breakout,target].map(mirror));
assert.equal(sellHit.events[0].status,'TARGET','mirrored sell is symmetric');
const score=goldLeadScore({schema:empty.schema,updatedAt:now,events:[hit.events[0],noBreak.events[0],
 {...hit.events[0],status:'INVALIDATED'}, {...hit.events[0],status:'TIMING_UNPROVEN'}]});
assert.equal(score.evaluated,3);assert.equal(score.targetRate,1/3);assert.equal(score.excluded,1);
assert.equal(score.resolvedBreakouts,1,'non-break and invalidations never count as broken setups');
assert.equal(score.targetAfterBreakoutRate,1);
const group=score.bySetupAndSource[0];
assert.equal(group.issued,4);assert.equal(group.evaluated,3);assert.equal(group.excluded,1);
assert.equal(group.targetTouches,1);assert.equal(group.resolvedBreakouts,1);
assert.equal(group.noBreak,1);assert.equal(group.invalidated,1);assert.equal(group.timingUnproven,1);
assert.equal(group.modelQualified,false);
const separate=goldLeadScore({...hit,events:[hit.events[0],
 {...hit.events[0],source:'Deriv · XAUUSD',status:'STOP'},
 {...hit.events[0],setup:'LIVE_REJECTION',status:'TIMING_UNPROVEN'}]}).bySetupAndSource;
assert.equal(separate.length,3,'sources and setup types must not share evidence');
assert.equal(separate.find(x=>x.source==='Deriv · XAUUSD').targetAfterBreakoutRate,0);
assert.equal(separate.find(x=>x.setup==='LIVE_REJECTION').targetAfterBreakoutRate,null);
assert.equal(separate.reduce((n,x)=>n+x.issued,0),3);

const oldUnqualified={...hit.events[0],evidence:['legacy event without a buffer']};
const oldScore=goldLeadScore({...hit,events:[oldUnqualified]});
assert.equal(oldScore.leadBufferCohort.alerts,0,
 'new buffer variant must not claim outcomes from historical setups');
const ui=fs.readFileSync('components/GoldRadarBadge.tsx','utf8');
assert.match(ui,/leadMinSeconds/);assert.match(ui,/preparationLead/);
assert.match(ui,/لم تثبت دقته خارج العينة/);
assert.match(fs.readFileSync('scripts/start-with-audit-archive.mjs','utf8'),/gold-preparation-worker\.mjs/);
console.log('PASS: causal pre-break plans, historical targets, immutable proof, future-only lead bounds, source/gap/ambiguity guards, honest denominator and restore');

for(const buy of [true,false]){
 const flip=p=>buy?p:8400-p;
 const at=start+51000;
 const tick=(t,p)=>({...quote,price:flip(p),bid:flip(p)-.05,ask:flip(p)+.05,sourceTime:t,fetchedAt:t});
 const approach=tick(at-10000,4200.62),probe=tick(at-5000,4199.55),inside=tick(at,4200.08);
 const input={now:at,bars:buy?bars:bars.map(mirror),quote:inside,previousQuotes:[approach,probe]};
 const v=read(input);
 assert.equal(v.plan?.setup,'LIVE_REJECTION',v.reason);
 assert.equal(v.plan.side,buy?'BUY':'SELL');
 assert.equal(v.plan.issuedAt,at);
 assert.equal(safeGoldLeadLedger(appendGoldLead(emptyGoldLeadLedger(),v.plan),at).events.length,1);
 assert.equal(read({...input,previousQuotes:[probe,approach]}).plan,null);
 assert.equal(read({...input,previousQuotes:[approach,{...probe,source:'different'}]}).plan,null);
 assert.equal(read({...input,quote:tick(at,4201.4)}).plan,null,'never issue after trigger');
 assert.equal(read({...input,previousQuotes:[{...approach,sourceTime:at-30000},probe]}).plan,null);
}
