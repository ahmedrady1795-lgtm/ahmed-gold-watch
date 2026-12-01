const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const vm=require('node:vm');
const source=fs.readFileSync('components/SniperHunterSidebars.tsx','utf8');
const transpiled=ts.transpileModule(source,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX
}}).outputText;
const mod={exports:{}};
vm.runInNewContext(transpiled,{
  module:mod,exports:mod.exports,
  require:id=>{
    if(id==='react/jsx-runtime')return {jsx:()=>null,jsxs:()=>null,Fragment:()=>null};
    if(id==='../lib/sniper-m15-display-evidence')
      return {assessM15HuntDisplay:()=>({
        state:'UNCERTAIN',side:'WAIT',reason:'مساران للمراقبة'})};
    throw Error('Unexpected dynamic module: '+id);
  }
},{filename:'components/SniperHunterSidebars.tsx'});
const {closedM15PriceActivity}=mod.exports;
const start=Date.parse('2026-11-03T05:00:00Z'),T=900000;
const bars=Array.from({length:40},(_,i)=>{
  const open=3950+Math.sin(i/5)*4,close=open+.3;
  return {time:start+i*T,open,close,high:open+1.2,low:open-1.1};
});
const profile=closedM15PriceActivity(bars,3952,11);
assert.equal(profile.length,11);
assert.ok(profile.some(b=>b.touches>0));
assert.ok(profile.every(b=>Number.isFinite(b.at)&&b.touches>=0&&b.touches<=40));
assert.ok(profile[0].at>profile.at(-1).at);
assert.equal(closedM15PriceActivity(bars.slice(0,6),3952,11).length,0,
 'insufficient observed closed M15 candles must not produce a synthetic profile');
assert.equal(closedM15PriceActivity(bars,null,11).length,0);
const panel=fs.readFileSync('components/SniperM15Panel.tsx','utf8');
const css=fs.readFileSync('app/hunter-cockpit-layout.css','utf8');
const root=fs.readFileSync('app/layout.tsx','utf8');
const page=fs.readFileSync('app/page.tsx','utf8');
const sidebars=fs.readFileSync('components/SniperHunterSidebars.tsx','utf8');
const chartIndex=panel.indexOf('className="sniper-m15-chart-box"');
const startIndex=panel.indexOf('className="sniper-hunter-workbench"');
const liquidityIndex=panel.indexOf('<SniperLiquidityColumn ');
const centerIndex=panel.indexOf('className="sniper-hunter-center"');
const scenarioIndex=panel.indexOf('<SniperScenarioColumn ');
const endIndex=panel.indexOf('className="sniper-hunter-bottom"');
assert.ok(0<startIndex&&startIndex<centerIndex&&centerIndex<chartIndex&&
 liquidityIndex===-1&&scenarioIndex===-1&&endIndex===-1,
 'real M5 chart is the sole decision surface; duplicate full-page sidebars are removed');
assert.match(panel,/style=\{\{display:"block"\}\}/,
 'chart workbench must use the full available width, not old three-column slots');
assert.doesNotMatch(panel,/<SniperM1CandleHunter|<SniperM1CandleTape|قنص كل شمعة/,
 'removed M1 each-candle mode cannot reappear in the live cockpit');
assert.match(panel,/<SniperM15HuntOverlay forecast=\{huntPreview\}/,
 'actual M15 conditional candles must remain on the live chart');
const detailsAt=panel.indexOf('<details className="sniper-chart-command-details">');
assert.ok(detailsAt>chartIndex&&panel.indexOf('className="sniper-diagnostic-mini"',detailsAt)>detailsAt,
 'consolidated engine details remain accessible below the chart');
assert.match(panel,/<details className="sniper-hunt-advanced">\s*<summary>تفاصيل التحليل/,
 'secondary research stays in one optional section');
assert.doesNotMatch(panel,/<details className="sniper-m15-diagnostics">/,
 'no duplicate standalone diagnostics drawer');
assert.match(sidebars,/ليس دفتر أوامر/,
 'profile must not be sold as real L2/order book');
assert.match(sidebars,/محطات محاكاة ATR/,
 'simulated target stations are not implied live executions');
assert.match(panel,/className="sniper-diagnostic-mini"/,
 'M1/M15, liquidity and real order-flow evidence stay accessible in one short row');
assert.match(panel,/const commandFastLive=marketOpen&&Boolean\(m\.sniper\.view\.priceFresh\)&&!providerTransition/,
 'stale price or a changing provider must prevent active M1 watches');
assert.match(panel,/const commandLive=commandFastLive&&m\.historyFresh/,
 'qualified chart BUY/SELL keeps the higher-frame archive freshness gate');
assert.match(sidebars,/watch\.asOf===guide\.anchorTime\+900000/,
 'scenario reference and finished M15 liquidity map must match');
assert.match(sidebars,/Math\.max\(entry,quote\)\+atr\*\.08/,
 'bullish liquidity must be beyond both current quote and trigger');
assert.match(sidebars,/Math\.min\(entry,quote\)-atr\*\.08/,
 'bearish liquidity must be beyond both current quote and trigger');
assert.match(sidebars,/Math\.abs\(v\.price-quote\)<=atr\*4/,
 'nearby scalp watch excludes remote targets');
assert.match(sidebars,/إبطال رصد M15/);
assert.match(sidebars,/أقرب سيولة حقيقية/);
const decision=fs.readFileSync('lib/sniper-m15-display-evidence.ts','utf8');
assert.match(decision,/تعارض M1 مع M15/);
assert.match(sidebars,/evidence.state==='CONFLICT'/);
assert.match(sidebars,/M15 · لا ترجيح موثوق/);
assert.match(sidebars,/تأكيد الإغلاق مطلوب/,
 'touching a threshold does not imply confirmed breakout or broker fill');
assert.match(sidebars,/مستويات مستنتجة/,
 'liquidity clues are observed price zones not hidden institutional accounts');
assert.doesNotMatch(sidebars,/87%|62%|38%|14 صفقة|ربح اليوم/,
 'image mock-up wins and probabilities must not be inserted as real facts');
assert.match(css,/grid-template-columns:minmax\(160px,\.74fr\)/);
assert.match(css,/@media\(max-width:1100px\)/);
assert.match(css,/@media\(max-width:640px\)/);
assert.match(css,/\.sniper-hunter-center\{order:0\}/,
 'mobile displays true M15 chart before secondary panels');
assert.match(root,/hunter-cockpit-layout\.css/);
assert.match(page,/AICommandCenter assetView="ALL"/,
 'production homepage continues to mount the same real chart data flow');
console.log('PASS: single M5 chart first, optional liquidity sidebar and scenario diagnosis below, no fabricated trade data');
