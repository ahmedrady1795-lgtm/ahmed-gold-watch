// Offline only. From repo root, with baseline Git object and local MT5 exports:
// node scripts/replay-early.cjs <directory> dev|holdout <result.json> both 3000
// m1.bin = packed LE MqlRates (60 bytes). probe72.bin = repeated LE
// int64 epoch ms, two unused int32 tags, int32 n, n triples of int32
// (ms from minute start, bid*1000, ask*1000). No account data needed.
// Read only completed bars and latest sampled bid for decisions. Future bids
// score the first target vs invalidation separately; never feed them back.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),cp=require('node:child_process')
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
require.extensions['.ts']=(mod,file)=>mod._compile(compile(fs.readFileSync(file,'utf8')),file)
const lib=f=>require('../lib/'+f+'.ts')
const {assessM1DirectionalPriority}=lib('sniper-m1-priority'),{assessM5CandleLean,detectWaveEnd,detectLiveWaveEnd}=lib('sniper-m5-candle-lean')
const {lateWaveSide}=lib('sniper-m5-early-cue'),{observedM15Bias}=lib('sniper-m15-bias')
const {assessSniperLiveOpportunity}=lib('sniper-live-opportunity'),{detectPreMovePressure}=lib('pre-move-pressure')
const {detectLiquidityMagnets}=lib('sniper-liquidity-magnets'),{buildM15WatchPriceMap}=lib('sniper-m15-watch-prices')
const {buildSniperM15Liquidity}=lib('sniper-m15-liquidity')
const [dir,split,out,mode='both',cadence='3000']=process.argv.slice(2)
if(!['dev','holdout'].includes(split)||!['before','after','both'].includes(mode)||!Number.isInteger(+cadence)||+cadence<100)throw Error('invalid replay options')
const current=lib('sniper-early-setup')
const old={}
new Function('exports',compile(cp.execFileSync('git',['show','52cdc73:lib/sniper-early-setup.ts'],{encoding:'utf8'})))(old)
const engines=mode==='before'?[old]:mode==='after'?[lib('sniper-early-setup')]:[old,lib('sniper-early-setup')]
const raw=fs.readFileSync(path.join(dir,'m1.bin')),ticks=fs.readFileSync(path.join(dir,'probe72.bin'))
const M=60000,cut=Date.UTC(2026,6,1),bars=[]
for(let i=0;i<raw.length;i+=60){
 const time=Number(raw.readBigInt64LE(i))*1000
 if(time<Date.UTC(2025,11,20))continue
 bars.push({time,open:raw.readDoubleLE(i+8),high:raw.readDoubleLE(i+16),low:raw.readDoubleLE(i+24),close:raw.readDoubleLE(i+32)})
}
function aggregate(n){
 const a=[]
 for(let i=0;i<=bars.length-n;i++){
  if(bars[i].time%(M*n)||bars[i+n-1].time!==bars[i].time+(n-1)*M)continue
  const xs=bars.slice(i,i+n)
  a.push({time:xs[0].time,open:xs[0].open,high:Math.max(...xs.map(b=>b.high)),low:Math.min(...xs.map(b=>b.low)),close:xs.at(-1).close})
 }
 return a
}
const frames=[bars,aggregate(5),aggregate(15),aggregate(60)],idx=[0,0,0,0]
function closed(j,now,n){
 const xs=frames[j],size=[1,5,15,60][j]*M
 while(xs[idx[j]]?.time+size<=now)idx[j]++
 return xs.slice(Math.max(0,idx[j]-n),idx[j])
}
let samples=0,windows=0,until=0,from=null,to=null
const results=engines.map(()=>[])
for(let pos=0;pos<ticks.length;){
 const start=Math.floor(Number(ticks.readBigInt64LE(pos))/M)*M,n=ticks.readInt32LE(pos+16),offset=pos+20
 pos=offset+n*12
 if(split==='dev'?start>=cut:start<cut)continue
 const time=i=>start+ticks.readInt32LE(offset+i*12)
 const bid=i=>ticks.readInt32LE(offset+i*12+4)/1000
 const ask=i=>ticks.readInt32LE(offset+i*12+8)/1000
 if(n<=0||start<until-90*M)throw Error('unordered windows')
 const end=Math.min(time(n-1),start+90*M,split==='dev'?cut:Infinity)
 if(end<=until+4*M)continue
 const begin=Math.max(until,start);until=end
 from??=begin;to=end;windows++
 const states=engines.map(()=>({prior:null,last:null})),quotes=[]
 let range=null,i=-1,lastMin=0,c1,c5,m15,h1,m15Side,m1Side,preMove,liquidity
 for(let now=begin+Number(cadence);now<=end-3*M;now+=Number(cadence)){
  while(i+1<n&&time(i+1)<=now)i++
  if(i<0||time(i)<begin||now-time(i)>10000||quotes.at(-1)?.at===time(i))continue
  if(Math.floor(now/M)!==lastMin){
   lastMin=Math.floor(now/M)
   c1=closed(0,now,48);c5=closed(1,now,16);m15=closed(2,now,64);h1=closed(3,now,24)
   m1Side=assessM1DirectionalPriority(c1,now).side
   m15Side=observedM15Bias(m15).side
   preMove=detectPreMovePressure({asset:'GOLD',c1,c5,now})
   liquidity=detectLiquidityMagnets(m15,now,64)
  }
  const quoteAt=time(i),price=bid(i),spread=ask(i)-price,previousQuote=quotes.at(-1)
  quotes.push({at:quoteAt,price});if(quotes.length>6)quotes.shift()
  if(time(i)<lastMin*M||c1.at(-1)?.time!==lastMin*M-M)continue
  range=current.scoutRange(range,quoteAt,price,now)
  samples++
  const active=states.every(s=>['ARMED','TRIGGERED'].includes(s.prior?.phase)&&['ARMED','TRIGGERED'].includes(s.control?.phase))
  const watch=active?null:buildM15WatchPriceMap({now,price,sourceReady:true,m15,h1})
  const zones=buildSniperM15Liquidity({now,price,sourceReady:true,history:m15}).zones
  const opportunity=assessSniperLiveOpportunity({now,price,sourceReady:true,c1,c5,preMove,watch,m15Side})
  const lean=active?null:assessM5CandleLean({now,price,sourceReady:true,m1:c1,m5:c5,m1Side,m15Side})
  const input={scope:'GOLD:Exness',now,price,quoteAt,spread,previousQuote,ready:opportunity.phase!=='OFFLINE',bars:c1,scout:{range,spread},opportunity,lean,m1Side,m15Side,liquidity,watch,zones}
  for(let j=0;j<engines.length;j++){
   const s=states[j],engine=engines[j]
   s.prior=engine.advanceEarlySetup({...input,prior:s.prior})
   if(engine===current)s.control=current.advanceEarlySetup({...input,scout:undefined,prior:s.control??null})
   const a=engine===current?current.selectEarlyDisplay(s.control,s.prior):s.prior
   if(!a||!['ARMED','TRIGGERED'].includes(a.phase))continue
   const sig=engine.earlySetupOpportunity(a)
   if(sig.phase!=='PREPARE'&&sig.quality!=='SETUP')continue
   if(s.seen?.has(a.armedAt+sig.phase))continue
   const wave=detectLiveWaveEnd({now,sourceReady:true,m1:c1,quotes})??detectWaveEnd({now,price,quoteAt,sourceReady:true,m1:c1})
   if(wave&&wave.side!==a.side||lateWaveSide(now,price,c1)===a.side)continue
   if(sig.quality==='SETUP'&&c1.at(-1).time-c1.at(-20).time!==19*M)continue
   ;(s.seen??=new Set()).add(a.armedAt+sig.phase)
   const d=a.side==='BUY'?1:-1,sign=x=>d*x
   const r={t:now,k:a.approach?'EARLY_'+a.setupKind:a.setupKind,side:a.side,stage:sig.phase,arm:a.armedAt,src:a.sourceAt,trigger:a.trigger,price,goal:a.targets[0],stop:a.invalidation,atr:a.atr,score:a.score,conflict:a.selectionConflict,trend:m15Side,m1:m1Side,spread,lead:sig.phase==='PREPARE'?null:(a.crossedAt-a.armedAt)/1000,outcome:'TIMEOUT'}
   r.horizon=now+3*M
   r.key=[a.sourceAt,a.side,a.trigger.toFixed(4)].join(':')
   let crossed=sig.phase!=='PREPARE'
   for(let z=i+1;z<n&&time(z)<=now+3*M;z++){
    if(time(z)<=now)continue
    if(time(z)-time(z-1)>15000){r.outcome='GAP';break}
    const p=bid(z)
    if(sign(p-r.stop)<=0){r.outcome='STOP';break}
    if(!crossed&&sign(p-r.trigger)>=0){r.lead=(time(z)-now)/1000;crossed=true}
    if(crossed&&sign(p-r.goal)>=0){r.outcome='TARGET';r.targetTime=time(z);break}
   }
   results[j].push(r)
  }
 }
 if(windows%50===0)console.log('windows',windows,Date.now())
}
const info={split,windows,samples,from,to,cadence}
fs.writeFileSync(out,JSON.stringify({info,results}))
console.log(info,results.map(a=>[a.length,a.filter(x=>x.stage!=='PREPARE').length]))
