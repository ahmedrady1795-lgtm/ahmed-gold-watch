// Regression tests for macro-release direction gates.
// A difference between the consensus forecast and the previous result
// MUST NOT become an actionable pre-announcement forecast.
const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
const exports_={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/news-intelligence.ts','utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText,{exports:exports_});
const now=Date.parse('2026-10-14T12:00:00Z');
const event=(name,time,actual,forecast,previous)=>({
  id:'real-provider-id',name,time,actual,forecast,previous,
  importance:3,exactTime:true,source:'https://www.forexfactory.com/calendar'
});
const {buildNewsIntelligence:assess}=exports_;
const upcoming=event('CPI',now+3600000,'','3.2%','3.0%');
for(const asset of ['GOLD','BTC']){
  const result=assess(asset,[upcoming],now);
  assert.equal(result.phase,'PRE_EVENT');
  assert.equal(result.side,'WAIT','pre-announcement data must not become a trading direction');
  assert.equal(result.directional,false);
  assert.equal(result.weight,0);
  assert.ok(result.risk>0,'news risk is still visible');
}
const released=event('CPI',now-60000,'3.6%','3.2%','3.0%');
const gold=assess('GOLD',[released],now);
assert.equal(gold.phase,'RELEASED');
assert.equal(gold.side,'SELL','CPI above consensus may weigh on gold, conditional on market response');
assert.equal(gold.directional,true);
const btc=assess('BTC',[released],now);
assert.equal(btc.side,'WAIT','BTC macro direction must not blindly inherit gold');
assert.equal(btc.directional,false);
assert.equal(assess('GOLD',[event('Fed Chair Powell Speaks',now+10000,'','','')],now).side,'WAIT');
assert.equal(assess('GOLD',[],now).side,'WAIT');
console.log('PASS: news risk before release, no pre-Actual directional edge, independent BTC direction');

const adp=event('ADP Weekly Employment Change',now-60000,'21K','','23.8K');
const adpGold=assess('GOLD',[adp],now);
assert.equal(adpGold.directional,false);
assert.equal(adpGold.weight,0);
assert.equal(exports_.adpWeeklyTrend(adp.name,adp.actual,adp.previous,adp.forecast),'UP');
assert.ok(adpGold.reasons.some(x=>x.includes('ADP')));
assert.equal(exports_.adpWeeklyTrend(adp.name,'21K','23.8K','20K'),null);

assert.equal(assess('GOLD',[adp,event('CPI',now+30*60000,'','2%','2%')],now).event.name,adp.name);

const wrongUnits=assess('GOLD',[event('CPI',now-60000,'0.2%','200K','0.3%')],now);
assert.equal(wrongUnits.side,'WAIT');assert.equal(wrongUnits.weight,0);
const approximate=assess('GOLD',[{...released,exactTime:false}],now);
assert.equal(approximate.side,'WAIT');assert.equal(approximate.directional,false);
assert.equal(assess('GOLD',[{...released,source:''}],now).weight,0);
const futureActual=assess('GOLD',[{...upcoming,actual:'3.6%'}],now);
assert.equal(futureActual.event.actual,'','future Actual must never be exposed by news intelligence');
assert.equal(futureActual.weight,0);
assert.equal(assess('GOLD',[event('Payrolls',now-60000,'0.15M','100K','80K')],now).side,'SELL','different count-scale suffixes remain compatible');
assert.equal(exports_.adpWeeklyTrend(adp.name,'21K','2.3%',''),null);
console.log('PASS: exact release time, source, same unit, no future Actual and count-scale conversion');
