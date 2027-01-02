const assert=require('node:assert/strict')
const fs=require('node:fs'),ts=require('typescript')
const api={}
const js=ts.transpileModule(fs.readFileSync('lib/chart-explorer.ts','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText
new Function('exports',js)(api)
const {chartEMA,averagePath,findBar,chartWindows}=api
assert.deepEqual(chartWindows,[24,48,96,144])
for(const n of chartWindows){
 const dx=307/n
 for(let i=0;i<n;i++) assert.equal(findBar(8+(i+.5)*dx,8,dx,n),i)
 assert.equal(findBar(315,8,dx,n),-1,'projection lane cannot select real prices')
}
assert.equal(findBar(7,8,3,24),-1)
assert.equal(findBar(10,8,3,0),-1)
const bars=Array.from({length:160},(_,i)=>({time:300000*(i+1),close:i+1}))
const slow=chartEMA(bars,21)
assert.ok(slow.slice(0,20).every(v=>v===null))
assert.equal(slow[20],11)
assert.equal(slow[21],12)
assert.equal(chartEMA(bars,9)[8],5)
assert.deepEqual(chartEMA(bars.slice(0,70),21),slow.slice(0,70),'causal')
const zoom=averagePath(slow,24,8,10,v=>v)
assert.ok(zoom.startsWith('M13.00 127.00')&&zoom.endsWith('L243.00 150.00'))
const gap=chartEMA(bars.filter((_,i)=>i!==70),21)
assert.ok(gap.slice(70,90).every(v=>v===null))
assert.equal(gap[90],82)
assert.equal(averagePath(gap,gap.length,8,10,v=>v).split('M').length,3)
assert.equal(averagePath([],0,8,10,v=>v),'')
console.log('PASS M5 inspection boundaries, causal EMA, zoom and missing bars')
