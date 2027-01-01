import assert from 'node:assert/strict';
import fs from 'node:fs';
import {safeGoldLeadLedger,mergeGoldLeadCheckpoints} from '../lib/gold-preparation-lead.ts';
import {mergeOpeningAudit} from '../lib/gold-opening-audit.ts';
import {mergeMarketMemory,mergeBtcMarketMemory} from '../lib/gold-market-memory.ts';
const raw=JSON.parse(fs.readFileSync('archive/gold-preparation-lead.json','utf8'));
const delta=JSON.parse(fs.readFileSync('archive/preparation-release-delta.json','utf8'));
const now=Math.max(Date.now(),delta.updatedAt);
assert.equal(delta.schema,'gold-preparation-lead-v1');
assert.equal(safeGoldLeadLedger(delta,now).events.length,delta.events.length,'every delta event must validate');
const lead=mergeGoldLeadCheckpoints(now,raw,delta);
const baseLead=safeGoldLeadLedger(raw,now).events;
assert.equal(lead.events.length,Math.min(2500,new Set([...baseLead,...delta.events].map(x=>x.id)).size),'restore cannot invent IDs or lose nonexpired observations');
assert.deepEqual(mergeGoldLeadCheckpoints(now,raw,delta,delta).events,lead.events);
for(const [key,merge,identity] of [['openingAudit',mergeOpeningAudit,x=>x.call.target],
 ['withheldAudit',mergeOpeningAudit,x=>x.call.target],
 ['marketMemory',mergeMarketMemory,x=>x.source+'|'+x.target],
 ['btcMarketMemory',mergeBtcMarketMemory,x=>x.source+'|'+x.target]]){
 const base=merge(now,raw[key]),both=merge(now,raw[key],delta[key]);
 assert.ok(both.length>=base.length,'release checkpoint must not reduce existing coverage');
 assert.equal(new Set(both.map(identity)).size,both.length);
 assert.deepEqual(merge(now,raw[key],delta[key],delta[key]),both,'restore must be idempotent');
}
for(const file of ['scripts/gold-preparation-worker.mjs','scripts/btc-opening-worker.mjs'])
 assert.match(fs.readFileSync(file,'utf8'),/archive\/preparation-release-delta\.json/);
console.log('PASS: validated release-delta merge, immutable paper checkpoint, idempotent restore on both observers');
