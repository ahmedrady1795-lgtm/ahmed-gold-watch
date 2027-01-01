const assert=require('node:assert/strict')
const fs=require('node:fs'),ts=require('typescript')
const engine={}
new Function('exports',ts.transpileModule(fs.readFileSync('lib/sniper-early-setup.ts','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText)(engine)
const {scoutRange:observe,advanceEarlySetup:step,earlySetupOpportunity:signal}=engine
const start=Date.UTC(2026,1,2,10),now=start+15000
let range=null
for(const [i,p] of [100,99.85,100.12,99.97,100].entries())
 range=observe(range,start+3000*(i+1),p,start+3000*(i+1))
assert.equal(range.low,99.85)
assert.equal(range.high,100.12)
assert.equal(observe(range,now,100,now),range)
assert.equal(observe(range,now-1,99,now),null)
assert.equal(observe(range,now+1,99,now),null)
assert.equal(observe(range,now,100,now+10001),null)
assert.equal(observe(range,start+60000,101,start+60000).low,101)
const bars=Array.from({length:18},(_,i)=>({time:start-(18-i)*60000,
 open:100,low:99.5,high:100.5,close:100}))
const base={scope:'GOLD:test',now,price:100,ready:true,prior:null,quoteAt:now,bars,
 lean:{side:'WAIT',reason:''},scout:{range,spread:.05},
 opportunity:{phase:'PREPARE',sourceAt:start,side:'BUY',trigger:100.3,invalidation:99.3,targets:[101.5]}}
const armed=step(base)
assert.equal(armed.phase,'ARMED')
assert.equal(signal(armed).tradeEligible,false)
assert.equal(step({...base,scout:{range:{...range,high:100.25},spread:.05}}),null,'a near-touch cannot be recycled on retreat')
assert.equal(step({...base,scout:{range:{...range,high:100.31},spread:.05}}),null)
assert.equal(step({...base,scout:{range:{...range,low:99.2},spread:.05}}),null)
for(const spread of [NaN,-1,.26])assert.equal(step({...base,scout:{range,spread}}),null)
assert.equal(step({...base,scout:{range:null,spread:null}}),null)
assert.equal(step({...base,scout:{range,spread:null}}).phase,'ARMED')
const advance=(prior,ms,p)=>step({...base,prior,now:now+ms,price:p,quoteAt:now+ms,
 scout:{range:observe(range,now+ms,p,now+ms),spread:.05}})
const test=advance(armed,3000,100.32)
assert.equal(signal(test).phase,'TESTING')
assert.equal(advance(test,20000,100.38).phase,'CANCELLED')
assert.equal(advance(test,6000,100.38).phase,'TRIGGERED')
assert.equal(advance(test,6000,100.05).phase,'CANCELLED')
console.log('PASS scout timing, sampled extrema, spread and two-quote activation')
for(const d of [1,-1]){
 const side=d===1?'BUY':'SELL'
 const ready={...base,opportunity:{...base.opportunity,side,trigger:100+d*.85,
   invalidation:100-d*.8,targets:[100+d*1.2]}}
 const prev={at:now-3000,price:100-d*.1}
 assert.equal(step(ready),null)
 assert.equal(step({...ready,previousQuote:prev})?.side,side)
 assert.equal(step({...ready,previousQuote:{...prev,at:now}}),null)
 assert.equal(step({...ready,previousQuote:prev,m15Side:d===1?'SELL':'BUY'}),null)
 assert.equal(step({...ready,previousQuote:prev,scout:{range:{...range,high:101,low:99},spread:.05}}),null)
}
console.log('PASS earlier price approach on both sides without reusing quotes')
const reference={...armed,scout:false,phase:'TRIGGERED',trendSide:'BUY',score:7,
 priceAt:100.36,targets:[101.6],triggeredAt:now+6000}
assert.equal(signal(reference).quality,'SETUP')
const newWatch={...reference,scout:true}
assert.equal(signal(newWatch).quality,'OBSERVATION')
assert.equal(engine.selectEarlyDisplay(null,newWatch),newWatch)
assert.equal(engine.selectEarlyDisplay(reference,newWatch),reference)
assert.equal(engine.selectEarlyDisplay({...reference,selectionConflict:true},armed),armed)
console.log('PASS price scout cannot issue independent confirmed calls')
