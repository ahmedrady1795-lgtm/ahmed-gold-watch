const assert=require('node:assert/strict'),fs=require('node:fs');
const nav=fs.readFileSync('components/QannasResearchNav.tsx','utf8');
const styles=fs.readFileSync('app/qannas-terminal-2027.css','utf8');
for(const r of ['/','/scalp','/spot','/cross-research','/news-calendar','/system-health','/brain-evidence'])assert.ok(nav.includes("'"+r+"'"),r);
assert.match(nav,/aria-current=\{current===href\?'page':undefined\}/);
assert.match(nav,/prefetch=\{false\}/,'avoid waking free services just for links');
for(const p of ['cross-research','news-calendar','brain-evidence','system-health']){
 const s=fs.readFileSync('app/'+p+'/page.tsx','utf8');
 assert.ok(s.includes('QannasResearchNav current="/'+p+'"'),p);
 assert.ok(s.includes('qannas-research-page'),p);
}
assert.match(styles,/\.qannas-research-nav nav\{[^}]*flex-wrap:wrap/);
assert.match(styles,/\.qannas-chart-desk\{direction:ltr;grid-template-columns:minmax\(0,1fr\) clamp/);
assert.match(styles,/height:clamp\(390px,calc\(100dvh - 260px\),680px\)/);
console.log('PASS: consistent read-only navigation, no automatic research fetching, responsive laptop chart and current-page semantics');
