import assert from 'node:assert/strict';
import {capturePriceSetupAudit,priceSetupAuditReport} from '../lib/gold-price-setup-audit.ts';
const target=Date.parse('2026-12-01T12:00:00Z'),now=target-20000;
const bars=Array.from({length:16},(_,i)=>({time:target-(17-i)*60000,open:100,high:101,low:99,close:100}));
for(let i=8;i<=12;i++){const p=100+(i-8)*.25;bars[i]={...bars[i],open:p,close:p+.2,high:p+.3,low:p-.15};}
for(let i=13;i<=15;i++)bars[i]={...bars[i],open:100.8,close:100.75,high:101,low:100.5};
const flow={asOf:now-1000,sources:['Bybit XAUUSDT perpetual','OKX XAUUSDT perpetual'],state:'BUY',fastBuyPct:70};
const ict={version:'ICT_FUSION_V1',issuedAt:now,tradeAuthorized:false,stage:'NO_CONTEXT',h4:'WAIT',h1:'BUY'};
const a={now,target,bars,mid:100.8,atr:1,flow,ict,ictStructureReady:true};
const p=capturePriceSetupAudit(a);assert.equal(p.geometry,'BUY');assert.equal(p.gate,'ALL_ALIGNED');
assert.equal(capturePriceSetupAudit({...a,flow:{...flow,asOf:now+1}}).gate,'NO_FLOW');
assert.equal(capturePriceSetupAudit({...a,flow:{...flow,fastBuyPct:30}}).gate,'FLOW_OPPOSITE_OR_WEAK');
assert.equal(capturePriceSetupAudit({...a,ictStructureReady:false}).gate,'ICT_NOT_ALIGNED');
assert.equal(capturePriceSetupAudit({...a,mid:101.4}).gate,'NO_GEOMETRY');
const row={source:'XAU',target,observedAt:now,outcome:'SETTLED',settledAt:target+303000,firstThreshold:'BUY',priceSetupAudit:p};
const report=priceSetupAuditReport([row,row],target+303000);assert.equal(report.groups[0].geometryHits,1);assert.equal(report.tradeAuthorized,false);
assert.equal(priceSetupAuditReport([row],target).groups[0].geometryHits,0);
console.log('PASS isolated price geometry and gate attribution, no future result, no live authorization');
