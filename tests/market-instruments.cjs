const assert=require('node:assert/strict')
const fs=require('node:fs'),ts=require('typescript')
const React=require('react'),{renderToStaticMarkup:render}=require('react-dom/server')
function load(file){
 const target={}
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,
   compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
 new Function('exports','require',js)(target,require)
 return target
}
const {parseSentiment}=load('lib/market-sentiment.ts')
const {MarketMood,GoldPulse,BitcoinPulse}=load('components/MarketInstruments.tsx')
const now=Date.UTC(2026,11,20,16)
const row=(day,value)=>({timestamp:(now-day*86400000)/1000,value,value_classification:'Fear'})
const current=parseSentiment('BTC',{data:[row(0,'21'),row(1,0),row(1,40),row(-1,90),row(2,'')]},now)
assert.deepEqual(current.history.map(p=>p.value),[0,21])
for(const val of [null,'',false,101,-1]){
 assert.equal(parseSentiment('BTC',{data:[row(0,val),row(1,25)]},now).available,false)
}
const close=parseSentiment('GOLD','DATE,OPEN,HIGH,LOW,CLOSE\n12/19/2026,1,2,1,17.50\n12/20/2026,1,2,1,90\n12/18/2026,1,2,1,16',now)
assert.equal(close.value,17.5)
assert.deepEqual(close.history.map(p=>p.value),[16,17.5])
const ui=(component,props)=>render(React.createElement(component,props))
assert.match(ui(MarketMood,{asset:'BTC',current,now}),/الخوف والطمع/)
assert.match(ui(MarketMood,{asset:'BTC',current,now:now+37*3600000}),/غير متاح/)
const data={liveSources:0,displayStatus:'UNAVAILABLE',state:'UNAVAILABLE',buyPct:null}
assert.doesNotMatch(ui(GoldPulse,{data,open:false,count:5}),/50%/)
assert.match(ui(GoldPulse,{data:{...data,buyPct:63,displayStatus:'LAST'},open:false,count:5}),/محفوظة/)
assert.match(ui(GoldPulse,{data:{...data,liveSources:2,buyPct:63,displayStatus:'LIVE'},open:true,count:5}),/37%/)
const flow={venues:[{source:'Kraken XBT/USD',asOf:now,trades:9,deltaPct:-22}]}
assert.match(ui(BitcoinPulse,{flow}),/39%/)
assert.match(ui(BitcoinPulse,{flow}),/61%/)
console.log('PASS dated readings, unsupported data, stale values and liquidity displays')
