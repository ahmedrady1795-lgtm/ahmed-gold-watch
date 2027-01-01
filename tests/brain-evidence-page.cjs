const assert=require('node:assert/strict'),fs=require('node:fs');
const p=fs.readFileSync('app/brain-evidence/page.tsx','utf8');
assert.match(p,/dynamic='force-static'/,'historical report is rendered at build, not recalculated on every page view');
assert.match(p,/archive',name/);assert.match(p,/gold-preparation-lead\.json/);
assert.match(p,/preparation-release-delta\.json/);assert.match(p,/mergeMarketMemory/);
assert.match(p,/g\.netR-\.1\*g\.scored/);assert.match(p,/غير معتمد/);
assert.doesNotMatch(p,/\bfetch\(|setInterval\(|order_send\(|private-research-input/);
assert.match(fs.readFileSync('app/page.tsx','utf8'),/href="\/brain-evidence"/);
console.log('PASS: static public-paper evidence route, paired net-R and friction sensitivity, no polling or trade actions');
