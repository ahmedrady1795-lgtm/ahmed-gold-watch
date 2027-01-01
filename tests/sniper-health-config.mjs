import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../app/api/sniper-health/route.ts',import.meta.url),'utf8');
const stripped=stripTypeScriptTypes(src,{mode:'strip'})
 .replace(/^import\s+\{([^}]+)\}\s+from\s+['"][^'"]+['"];?\s*$/gm,'const {$1}=dependencies;')
 .replace(/^export\s+const\s+/gm,'const ')
 .replace(/^export\s+async\s+function\s+GET\s*\(/gm,'async function GET(');
const now=1800000000000;
let payload={ok:true,checkedAt:now-130000,autopilot:{aiReadiness:{readyCount:3,configuredCount:3,mode:'FULL',activeFailures:[]}}};
let audit={ok:true,updatedAt:now-130000,persistence:'NOT_DURABLE',current:{},watch:{},block:{}};
let viewer=false;
class Clock extends Date{static now(){return now;}}
const env={ML_ENGINE_URL:'https://ml.invalid',NEURAL_ENGINE_URL:'https://neural.invalid',NEURAL_ENABLED:'1'};
const dependencies={
 getAiSnapshot:()=>({payload,generation:7}),
 getSniperAudit:()=>audit,
 aiRateLimitState:url=>({configured:Boolean(url),limited:false,retryInSeconds:0,consecutive429:0}),
 readEveryM1Evidence:asset=>({asset,issued:0}),
 allowBackgroundWork:()=>viewer,
 renderFreeEcoEnabled:()=>true
};
const context=vm.createContext({Date:Clock,Response,Boolean,Number,process:{env},dependencies});
const GET=vm.runInContext(stripped+'\nGET;',context);
let h=await (await GET()).json();
assert.equal(h.healthState,'IDLE_ECO');
assert.equal(h.ai.configuredCount,3);assert.equal(h.ai.readyCount,0);
assert.equal(h.ai.modelsReady,false);
payload={...payload,checkedAt:now-1000};audit={...audit,updatedAt:now-1000};viewer=true;
h=await (await GET()).json();assert.equal(h.ai.modelsReady,true);
env.NEURAL_ENABLED='0';h=await (await GET()).json();assert.equal(h.ai.configuredCount,2);
assert.equal(h.ai.modelsReady,false,'stale configuration mismatch cannot certify models');
payload={...payload,autopilot:{aiReadiness:{readyCount:2,configuredCount:2,mode:'PARTIAL',activeFailures:[]}}};
h=await (await GET()).json();assert.equal(h.ai.modelsReady,true);
console.log('PASS: stale/idle configuration visibility, zero qualified models while stale, config mismatch fails closed');