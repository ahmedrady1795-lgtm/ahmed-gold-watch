const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
let now=Date.parse('2026-11-15T10:00:00Z'),timers=[],sockets=[],failConstructor=false,goldFetches=0,goldPoll=null;
class FakeWS{
 constructor(url){if(failConstructor)throw Error('down');this.url=url;sockets.push(this);}
 send(x){this.sent=JSON.parse(x);}
 close(){this.onclose?.();}
 publish(packet){this.onmessage?.({data:JSON.stringify(packet)});}
}
const context=vm.createContext({
 Date:class extends Date{static now(){return now}},
 WebSocket:FakeWS,console,
 setTimeout:(fn,ms)=>{const t={fn,ms,unref(){}};timers.push(t);return t;},
 setInterval:(fn,ms)=>{goldPoll=fn;return {unref(){}};}
});
const cache=new Map();
function load(file){
 file=path.resolve(file);if(cache.has(file))return cache.get(file);
 const exports={};cache.set(file,exports);
 context.exports=exports;
 context.require=id=>id==='./market-hub'?{getQuoteData:async()=>{goldFetches++;return null;}}:id.startsWith('.')?load(path.resolve(path.dirname(file),id+'.ts')):require(id);
 // Independent module context with shared fake global and timers.
 const mod=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const fn=vm.runInContext('(function(exports,require){'+mod+'\n})',context);
 fn(exports,context.require);
 return exports;
}
const brain=load('lib/server-tick-brain.ts');
const packet=(at=now,price=100)=>({type:'ticker',product_id:'BTC-USD',time:new Date(at).toISOString(),price:String(price),best_bid:String(price-.1),best_ask:String(price+.1)});
assert.equal(brain.parseCoinbaseTicker({...packet(),time:null},now),null);
assert.equal(brain.parseCoinbaseTicker({...packet(),time:'2026-11-15T10:00:00'},now),null);
assert.equal(brain.parseCoinbaseTicker(packet(now+1),now),null);
assert.equal(brain.parseCoinbaseTicker(packet(now-10001),now),null);
assert.equal(brain.parseCoinbaseTicker({...packet(),product_id:'ETH-USD'},now),null);
assert.equal(brain.parseCoinbaseTicker({...packet(),best_bid:'101',best_ask:'100'},now).bid,null);
assert.equal(brain.parseCoinbaseTicker({...packet(),best_bid:null},now).ask,null);
assert.equal(brain.parseCoinbaseTicker(packet(),now).at,now);
brain.startServerTickBrain();brain.startServerTickBrain();
assert.equal(sockets.length,1);assert.equal(goldFetches,0,'no gold network poll while standard market closed');const first=sockets[0];
first.onopen();assert.equal(first.sent.product_ids[0],'BTC-USD');
first.publish(packet());
first.publish(packet(now,200));first.publish(packet(now-1,200));
assert.equal(brain.getCoinbaseServerQuote(now).price,100,'duplicate or backdated packets cannot overwrite latest');
first.publish({...packet(),time:'invalid',price:'900'});
assert.equal(brain.getCoinbaseServerQuote(now).price,100,'invalid provider time must not be replaced by receipt time');
for(let i=1;i<=4;i++){now+=100;first.publish(packet(now,100+i));}
assert.equal(brain.getServerTickSignal('BTC',now),null,'five ticks over 400ms cannot prove an eight-second window');
for(let i=1;i<=10;i++){now+=1000;first.publish(packet(now,104+i));}
const signal=brain.getServerTickSignal('BTC',now);
assert.ok(signal&&signal.samples>=5&&signal.velocity8s>0);
assert.equal(brain.getCoinbaseServerQuote(now-1),null,'a future quote is not usable retrospectively');
first.onerror();first.onclose();assert.equal(timers.length,1,'one reconnect for close+error');
assert.equal(context.__predatorTickBrain.sockets.length,0,'closed socket reference removed');
const runTimer=()=>{const t=timers.shift();t.fn();return t.ms};
assert.equal(runTimer(),1800);
const second=sockets[1];second.onclose();assert.equal(timers.length,1);
assert.equal(runTimer(),3600,'no valid packet means exponential retry');
const third=sockets[2];third.publish(packet(now-99999,777));third.onclose();
assert.equal(runTimer(),7200,'stale packet cannot reset retry throttle');
const fourth=sockets[3];now++;fourth.publish(packet(now,115));first.publish(packet(now+100,999));
assert.equal(brain.getCoinbaseServerQuote(now).price,115,'closed sockets ignored');
fourth.onclose();assert.equal(timers[0].ms,1800,'valid accepted packet resets retry delay');
failConstructor=true;runTimer();
assert.equal(timers.length,1,'constructor errors retry rather than permanently stopping');
for(let i=0;i<10;i++){assert.ok(runTimer()<=60000);assert.equal(timers.length,1);}
assert.equal(timers[0].ms,60000);
now=Date.parse('2026-11-16T10:00:00Z');void goldPoll();assert.equal(goldFetches,1,'existing poll resumes at open, no extra timer');
console.log('PASS: causal BTC ticker time, source BBO integrity, no phantom horizons, no closed-socket leak, bounded single retry');
