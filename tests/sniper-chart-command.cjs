const assert=require('node:assert/strict');
const fs=require('node:fs');
const panel=fs.readFileSync('components/SniperM15Panel.tsx','utf8');
const early=fs.readFileSync('components/EarlyMoveAlert.tsx','utf8');
const css=fs.readFileSync('app/qannas-chart-focus.css','utf8');
const startup=fs.readFileSync('scripts/start-with-audit-archive.mjs','utf8');
const liveEntry=fs.readFileSync('components/SniperChartEntry.tsx','utf8');
const homeUi=fs.readFileSync('components/AICommandCenter.tsx','utf8');
assert.match(panel,/data-qannas-chart-signal=\{commandState\}/,
 'main BUY/SELL and WATCH must appear in the chart itself');
assert.match(panel,/const commandConfirmed=commandLive&&[\s\S]{0,160}quality==='SETUP'/,
 'only original qualified breakout can be called BUY/SELL');
assert.match(panel,/const commandM1=commandFastLive&&movementSignal\.phase==='PREPARE'/,
 'prospective early record can be a WATCH only');
assert.match(panel,/const commandM5=commandFastLive&&!commandM1&&cuePrebreak/,
 'independent genuine M5 prebreak is preserved');
assert.match(panel,/movementSignal\.trigger>price:movementSignal\.trigger<price/,
 'watch trigger must remain ahead of real current price');
assert.match(panel,/data-qannas-chart-side=\{commandSide\}/,
 'chart direction must be explicit and testable');
assert.match(panel,/<EarlyMoveAlert key=\{asset\}[\s\S]{0,120}compact\/>/,
 'server early radar must move inside tiny chart rail');
assert.doesNotMatch(panel,/<SniperM15PreMoveConsole\b/,
 'large standalone LOCAL AI and liquidity radar may not clutter the page');
assert.doesNotMatch(panel,/sniper-intelligence-drawer/,
 'large duplicate intelligence deck was removed');
assert.match(panel,/<details className="sniper-m15-levels-below"/,
 'secondary levels stay available but collapsed');
assert.match(early,/if\(compact\)return null/,
 'radar data feed should have no independent visible card in chart-only mode');
assert.match(panel,/data-qannas-chart-early=\{leadVerified\?'DEPTH_WATCH':'PRICE_WATCH'\}/,
 'genuine prebreak lead remains visible within real chart with correct source');
assert.match(early,/onSignal\?\.\(next\)/,
 'compact radar must forward only observed packets into in-chart markers');
assert.match(css,/sniper-m15-chart-box \.sniper-chart-command\{/,
 'chart sidebar must have a dedicated responsive overlay');
// SVG has W=492, last real M5 is x=320, price axis starts x=422.
// Keep the decision rail inside 320..422, never over fresh candles.
assert.match(panel,/const \{W,H,left,split,end,plotTop,plotBottom\}=chartGeometry/,
 'the chart uses measured layout geometry without changing data');
const {qannasChartGeometry}=require('../lib/qannas-chart-geometry.ts');
assert.deepEqual(qannasChartGeometry(false),{W:492,H:704,left:8,split:320,end:422,plotTop:26,plotBottom:671});
for(const [width,height] of [[720,390],[1000,480],[1366,600],[1800,680]]){
 const g=qannasChartGeometry(true,width,height);
 assert.equal(g.W,width); assert.equal(g.H,height);
 assert.ok(g.left<g.split&&g.split<g.end&&g.end<g.W);
 assert.equal(g.W-g.end,92,'dedicated price axis, outside candle field');
 assert.equal(g.plotBottom,g.H-34);
}
assert.match(panel,/new ResizeObserver\(measure\)/);
assert.match(css,/left:calc\(65\.04% \+ 2px\)/,
 'signal card must start AFTER the last real M5 candle (320/492)');
assert.match(css,/right:14\.23%/,
 'signal card must stop BEFORE the actual price axis (422/492)');
assert.match(css,/width:auto;max-width:none;min-width:0/,
 'mobile must not force a 112px overlay onto newest real candles');
assert.match(startup,/await Promise\.all\(\[restoreSniperArchive\(\),restoreScalpArchive\(\)\]\)/,
 'independent remote archive restores should run in parallel before server starts');
assert.ok(startup.indexOf('await Promise.all([restoreSniperArchive(),restoreScalpArchive()]);')<
 startup.indexOf("const child=spawn('npm',['start']"),
 'never start analysis before saved result histories were restored');
assert.ok(homeUi.includes("import SniperChartEntry from './SniperChartEntry';"),
 'live homepage loads only the active lightweight chart module');
assert.ok(liveEntry.includes('return <SniperM15Panel {...props}/>;'),
 'lightweight entry must pass through real M5 chart and unchanged observations');
assert.doesNotMatch(homeUi,/import ForecastIllustration from/,
 'unmounted 1600-line legacy chart cannot enter first-load JS bundle');
console.log('PASS chart-only prospective BUY/SELL rail, hidden details, safe fast parallel startup');

assert.match(panel,/<\/div>\s*<aside className=\{'sniper-chart-command sniper-command-below/,'decision rail is outside the candle plot');
