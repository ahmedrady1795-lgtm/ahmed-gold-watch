import assert from 'node:assert/strict';
import {parseExtraGoldTape,extraGoldReading,extraGoldRetryMs,sampleExtraGoldVenues} from '../lib/gold-extra-venues.ts';
const base=1800000000000;
const row=(id,now)=>({id,contract:'XAU_USDT',create_time_ms:now-500*id,size:id===2?'-1':'2',price:'3500'});
const tape=now=>[row(1,now),row(2,now),row(3,now)];
const sample=parseExtraGoldTape('Gate XAU',tape(base),base);
assert.equal(sample.count,3);
assert.equal(sample.buyPct,80);
assert.equal(parseExtraGoldTape('Gate XAU',tape(base),base+11000),null);
assert.equal(extraGoldReading('Gate XAU',sample,null,base).status,'LIVE');
assert.equal(extraGoldReading('Gate XAU',sample,null,base+11000).status,'STALE');
assert.equal(extraGoldReading('Gate XAU',{...sample,at:base+100},null,base).status,'UNAVAILABLE');
assert.equal(extraGoldReading('Bitget XAU',sample,null,base).status,'UNAVAILABLE');
assert.equal(extraGoldReading('Gate XAU',sample,null,base).executionWeight,0);
assert.equal(extraGoldRetryMs('Gate XAU','EMPTY',1,null,base),5000);
assert.equal(extraGoldRetryMs('Gate XAU','EMPTY',12,null,base),15000);
assert.equal(extraGoldRetryMs('Bitget XAU','TRANSPORT',12,null,base),60000);
assert.equal(extraGoldRetryMs('Gate XAU','HTTP',1,'120',base),120000);
assert.equal(extraGoldRetryMs('Gate XAU','HTTP',1,new Date(base+180000).toUTCString(),base),180000);
const originalNow=Date.now,originalFetch=globalThis.fetch;
let now=base,gate=0,bitget=0;
Date.now=()=>now;
globalThis.fetch=async url=>{
 if(url.includes('gateio')){
  gate++;
  if(gate===1)return Response.json([]);
  if(gate===2)return Response.json(tape(now));
  if(gate===3)throw new DOMException('test timeout','TimeoutError');
  return Response.json(tape(now));
 }
 bitget++;
 return Response.json({code:'BAD',data:[]});
};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const read=async()=>{sampleExtraGoldVenues(now);await flush();return sampleExtraGoldVenues(now)};
try{
 let r=await read();
 assert.equal(r[0].error,'NO_FRESH_QUALIFIED_TRADES');assert.equal(r[0].retryInSeconds,5);
 assert.equal(r[1].error,'INVALID_RESPONSE');assert.equal(r[1].retryInSeconds,60);
 now+=4000;r=await read();assert.equal(gate,1);assert.equal(bitget,1);
 now+=1000;r=await read();assert.equal(gate,2);assert.equal(r[0].status,'LIVE');assert.equal(r[0].error,null);
 assert.equal(r[0].executionWeight,0);assert.equal(bitget,1);
 now+=5000;r=await read();assert.equal(gate,3);assert.equal(r[0].error,'TRANSPORT_TIMEOUT');
 now+=5000;r=await read();assert.equal(gate,4);assert.equal(r[0].status,'LIVE');assert.equal(r[0].error,null);
 assert.equal(r[1].status,'UNAVAILABLE');
 console.log('PASS: qualified tape, source/time validation, bounded retries, independent recovery, zero execution weight');
}finally{Date.now=originalNow;globalThis.fetch=originalFetch;}