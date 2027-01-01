const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
const e={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/mt5-public-view.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports:e});
const sample={connected:true,fresh:true,candlesFresh:true,tickAgeMs:100,bridgeAgeMs:200,candlesAgeMs:300,
 privateOuter:'FAKE_OUTER_SECRET',status:{symbol:'XAUUSDm',tickTimeMs:1798780000000,bid:4000,ask:4000.2,mode:'dry-run',
 account:{login:987654321,balance:12345.67,equity:12344.56,marginLevel:9.9},lastQuality:{token:'FAKE_SECRET'},microstructure:{untrusted:'FAKE_NESTED_SECRET'},
 privateOther:'FAKE_FIELD',candles:{c1:[{account:987654321}],c5:[1,2],c15:[],c60:[]}}};
const view=e.publicMt5BridgeView(sample),s=JSON.stringify(view);
assert.equal(view.status.symbol,'XAUUSDm');assert.equal(view.status.bid,4000);assert.equal(view.status.candleCounts.m5,2);
for(const forbidden of ['account','login','balance','equity','marginLevel','987654321','12345.67','FAKE_','lastQuality','microstructure'])assert.ok(!s.includes(forbidden),'public response leaked '+forbidden);
assert.equal(e.publicMt5BridgeView({...sample,connected:'false'}).connected,false);
assert.equal(e.publicMt5BridgeView({...sample,status:{...sample.status,mode:'FAKE_SECRET'}}).status.mode,'unknown');
assert.equal(e.publicMt5BridgeView({...sample,status:{...sample.status,symbol:'FAKE_SECRET'}}).status,null);
assert.equal(e.publicMt5BridgeView({...sample,status:{...sample.status,bid:4500,ask:4000}}).status.bid,null);
assert.equal(e.publicMt5BridgeView({status:null}).status,null);
for(const path of ['app/api/analysis/route.ts','app/api/snapshot/route.ts','app/api/mt5/status/route.ts']){
 const route=fs.readFileSync(path,'utf8');assert.match(route,/publicMt5BridgeView\(/);
 assert.doesNotMatch(route,/mt5:s\.mt5|\.\.\.snapshot\.mt5|lastQuality:s\.status\.lastQuality/);
}
console.log('PASS: public quote-only allowlist, no account, arbitrary quality or nested private values in any public snapshot');
// Invoke the actual public GET handlers using synthetic connected broker data.
// No live API, account, token or network is accessed by this test.
function load(file,requireMock){
 const exports={};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:requireMock,Date,Response,Request,Number,Math,console});
 return exports;
}
const market={c1:[],c5:[],c15:[],c60:[],events:[],newsReady:true,checkedAt:Date.now()};
const hub={getMarketSnapshot:async()=>({market,quote:{ok:true,price:4000},mt5:sample}),
 getMt5BridgeStatus:()=>sample,getMt5GoldDomReading:()=>({available:false,reason:'NO_BOOK'})};
const mock=id=>id.endsWith('/mt5-public-view')?e:id.endsWith('/market-hub')?hub:
 id.endsWith('/engine')?{analyze:()=>({ok:true}),defaults:{}}:id.endsWith('/runtime')?{getRuntimeEnv:()=>({})}:
 id.endsWith('/market-lead-ai')?{}:(()=>{throw Error('unexpected '+id)})();
(async()=>{
 for(const route of ['app/api/analysis/route.ts','app/api/snapshot/route.ts','app/api/mt5/status/route.ts']){
  const response=await load(route,mock).GET(),raw=JSON.stringify(await response.json());
  assert.equal(response.status,200);
  for(const value of ['987654321','12345.67','12344.56','FAKE_','account','balance','equity','marginLevel','lastQuality'])
   assert.ok(!raw.includes(value),route+' exposed '+value);
  console.log('PASS synthetic connected public route',route);
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
