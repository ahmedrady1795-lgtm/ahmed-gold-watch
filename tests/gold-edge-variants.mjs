import assert from 'node:assert/strict';
import {captureGoldVariants,settleGoldVariants,goldVariantReport} from '../lib/gold-edge-variants.ts';
const target=Date.parse('2026-12-01T12:00:00Z'),now=target-20000;
const bars=Array.from({length:16},(_,i)=>({time:target-(17-i)*60000,open:100,high:101,low:99,close:100}));
const flow={asOf:now-1000,sources:['Bybit XAUUSDT perpetual','OKX XAUUSDT perpetual'],state:'BUY',fastBuyPct:70};
const sample={source:'Bitget XAU',at:now-1000,count:20,buyPct:70,sellPct:30,spanSeconds:15};
const extra={source:'Bitget XAU',status:'LIVE',sample,error:null,executionWeight:0};
const a={now,target,bars,mid:100,atr:1,spread:.1,baseline:'SELL',flow,extras:[extra]};
const v=captureGoldVariants(a),get=(rows,name)=>rows.find(x=>x.name===name).plan;
assert.equal(v.length,5);assert.equal(get(v,'FLOW_ONLY').side,'BUY');assert.equal(get(v,'BITGET_CONFIRM').side,'BUY');assert.equal(get(v,'CONTINUATION').side,'WAIT');
assert.equal(get(captureGoldVariants({...a,extras:[{...extra,sample:{...sample,at:now-9000}}]}),'BITGET_CONFIRM').side,'WAIT');
assert.ok(captureGoldVariants({...a,flow:{...flow,asOf:now+1}}).every(x=>x.plan.side==='WAIT'));
assert.ok(captureGoldVariants({...a,flow:{...flow,state:'CONFLICT'}}).every(x=>x.plan.side==='WAIT'));
const b=bars.map(x=>({...x}));for(let i=8;i<=12;i++){const p=100+(i-8)*.25;b[i]={...b[i],open:p,close:p+.2,high:p+.3,low:p-.15};}for(let i=13;i<=15;i++)b[i]={...b[i],open:100.8,close:100.75,high:101,low:100.5};
const ict={version:'ICT_FUSION_V1',issuedAt:now,tradeAuthorized:false,stage:'NO_CONTEXT',h4:'WAIT',h1:'BUY'};
const c={...a,bars:b,mid:100.8,ict,ictStructureReady:true};
assert.equal(get(captureGoldVariants(c),'CONTINUATION').side,'BUY');assert.equal(get(captureGoldVariants({...c,mid:101.4}),'CONTINUATION').side,'WAIT');
const w=Array.from({length:5},(_,i)=>({time:target+i*60000,open:100,high:100.4,low:99.8,close:100.2}));w[0].high=101.3;w[0].low=98.9;
const settled=settleGoldVariants(v,target,w,target+303000),row={source:'XAU',target,observedAt:now,outcome:'SETTLED',settledAt:target+303000,firstThreshold:'BUY',edgeVariants:settled};
const r=goldVariantReport([row,row],target+303000);assert.equal(r.groups.find(x=>x.name==='FLOW_ONLY').scored,1);assert.equal(r.groups.find(x=>x.name==='FLOW_ONLY').netR,-1.15);assert.equal(r.groups.find(x=>x.name==='CONTINUATION').missed,1);assert.ok(r.groups.every(x=>!x.eligibleForLive));
assert.equal(goldVariantReport([row],target).groups.find(x=>x.name==='FLOW_ONLY').scored,0);
console.log('PASS independent prospective variants, Bitget freshness, pre-break continuation, paired costs and no live promotion');

// The independent price hypothesis can fire without proxy flow but cannot
// be an entry directive. Closed M1 sweep with reclaim, no future data.
const reclaim=bars.map(x=>({...x}));reclaim[15]={...reclaim[15],open:99.2,high:100.3,low:98.5,close:100};
const price=get(captureGoldVariants({...a,bars:reclaim,mid:100,flow:{...flow,state:'CONFLICT',asOf:now-20000}}),'PRICE_RECLAIM');
assert.equal(price.side,'BUY');assert.equal(price.tradeAuthorized,false);
assert.equal(get(captureGoldVariants({...a,bars:reclaim,mid:100.8}),'PRICE_RECLAIM').side,'WAIT');
assert.equal(get(captureGoldVariants({...a,bars:reclaim,mid:100,now:target}),'PRICE_RECLAIM').side,'WAIT');
console.log('PASS independent closed local price reclaim, no live authorization or future entry');
