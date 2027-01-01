import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {certifyHoldout,certifyMlResponse,certifyNeuralResponse} from '../lib/ai-model-certification.ts';
const metrics={n:400,selectiveN:250,selectiveAccuracy:.64,selectiveCoverage:250/400,pairedBaselineAccuracy:.5};
assert.equal(certifyHoldout(metrics,true).ready,true);
for(const flag of [false,'false','true',1,null,undefined]){
 assert.equal(certifyHoldout(metrics,flag).ready,false);
}
const ml={ok:true,status:'READY',oneMinute:{ready:true,side:'BUY',metrics:{ensemble:metrics}},fiveMinute:{ready:true,side:'BUY',metrics:{ensemble:metrics}},consensus:{confidence:80}};
assert.equal(certifyMlResponse(ml).consensus.ready,true);
for(const flag of ['false','true',1,null,undefined]){
 const result=certifyMlResponse({...ml,oneMinute:{...ml.oneMinute,ready:flag}});
 assert.equal(result.oneMinute.ready,false);
 assert.equal(result.oneMinute.side,'WAIT');
 assert.equal(result.consensus.ready,false);
 assert.equal(certifyMlResponse({...ml,ok:flag}).ok,false);
}
const neural={ok:true,ready:true,status:'READY',side:'BUY',snapshotAgeMs:1000,metrics:{holdout:metrics}};
assert.equal(certifyNeuralResponse(neural).ready,true);
for(const age of [null,'0','1000',undefined,NaN,-1,45001]){
 const result=certifyNeuralResponse({...neural,snapshotAgeMs:age});
 assert.equal(result.ready,false);assert.equal(result.side,'WAIT');
}
assert.equal(certifyNeuralResponse({...neural,ready:'false'}).ready,false);
assert.equal(certifyNeuralResponse({...neural,ok:'true'}).ready,false);
// Use native Node TypeScript stripping so this local check needs no package installation.
const url=new URL('../lib/ai-readiness.ts',import.meta.url);
const backoff=new URL('../lib/ai-service-backoff.ts',import.meta.url).href;
const certification=new URL('../lib/ai-model-certification.ts',import.meta.url).href;
const raw=fs.readFileSync(url,'utf8').replace("'./ai-service-backoff'","'"+backoff+"'")
 .replace("'./ai-model-certification'","'"+certification+"'");
const js=stripTypeScriptTypes(raw,{mode:'strip'});
const {summarizeAiReadiness,getAiReadiness,summarizeModelEvidence}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const status=summarizeAiReadiness({ok:true,status:'READY',oneMinute:{ready:'false'},fiveMinute:{ready:true}},{ok:true,status:'READY',ready:'true'});
assert.equal(status.readyCount,1);assert.equal(status.models.mlM1.status,'SHADOW');
assert.equal(status.models.mlM5.status,'READY');assert.equal(status.models.neural.status,'SHADOW');
assert.equal(summarizeAiReadiness({ok:'true',oneMinute:{ready:true}},{ok:'true',ready:true}).readyCount,0);
const savedFetch=globalThis.fetch,savedMl=process.env.ML_ENGINE_URL,savedNeural=process.env.NEURAL_ENGINE_URL,savedEnabled=process.env.NEURAL_ENABLED;
process.env.ML_ENGINE_URL='https://ml.invalid';process.env.NEURAL_ENGINE_URL='https://neural.invalid';process.env.NEURAL_ENABLED='1';
globalThis.fetch=async url=>Response.json(String(url).includes('ml.invalid')?
 {ok:true,status:'READY',readiness:{m1:'false',m5:true},metrics:{m5:{ensemble:metrics}}}:
 {ok:true,prediction:{status:'READY',ready:'true'}});
try {
 const checked=await getAiReadiness();
 assert.equal(checked.readyCount,1);assert.equal(checked.models.mlM1.ready,false);
 assert.equal(checked.models.neural.ready,false);
}finally {
 globalThis.fetch=savedFetch;
 for(const [key,val] of [['ML_ENGINE_URL',savedMl],['NEURAL_ENGINE_URL',savedNeural],['NEURAL_ENABLED',savedEnabled]])if(val==null)delete process.env[key];else process.env[key]=val;
}
console.log('PASS: strict provider flags, malformed responses, missing neural age, mixed model status and HTTP readiness');
assert.deepEqual(summarizeModelEvidence(metrics),{scope:'BTC_ONLY',evaluated:400,selected:250,accuracyPct:64,pairedBaselinePct:50,liftPctPoints:14});
assert.equal(summarizeModelEvidence({...metrics,selectiveN:401}),null);
assert.equal(summarizeModelEvidence({...metrics,pairedBaselineAccuracy:'0.5'}),null);
const observed=summarizeAiReadiness({ok:true,status:'SHADOW',oneMinute:{ready:false,metrics:{ensemble:metrics}}},{ok:true,status:'COLLECTING',storedSnapshots:519,ready:false});
assert.equal(observed.models.mlM1.ready,false);
assert.equal(observed.models.mlM1.evidence.selected,250);
assert.equal(observed.models.neural.collectingSamples,519);
assert.equal(observed.models.neural.evidence,null);
console.log('PASS: audited BTC-only holdout evidence and collecting counts are not model readiness');
