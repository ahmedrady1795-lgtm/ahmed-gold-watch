import {aiRetryAt,recordAiResponse} from './ai-service-backoff';
import {certifyHoldout} from './ai-model-certification';
export type ModelHoldoutEvidence={scope:'BTC_ONLY';evaluated:number;selected:number;accuracyPct:number;pairedBaselinePct:number;liftPctPoints:number};
export type ModelReadiness={configured:boolean;serviceOk:boolean;ready:boolean;status:string;reason:string;version?:string;evidence:ModelHoldoutEvidence|null;collectingSamples?:number|null};
const percent=(value:number)=>Math.round(value*10000)/100;
export function summarizeModelEvidence(metrics:any):ModelHoldoutEvidence|null{
 const n=metrics?.n,selected=metrics?.selectiveN,a=metrics?.selectiveAccuracy,b=metrics?.pairedBaselineAccuracy;
 if(!Number.isSafeInteger(n)||n<=0||!Number.isSafeInteger(selected)||selected<=0||selected>n||
  typeof a!=='number'||!Number.isFinite(a)||a<0||a>1||typeof b!=='number'||!Number.isFinite(b)||b<0||b>1)return null;
 return {scope:'BTC_ONLY',evaluated:n,selected,accuracyPct:percent(a),pairedBaselinePct:percent(b),liftPctPoints:percent(a-b)};
}

// HTTP health, model qualification and a per-horizon decision are distinct. A string such as 'false' or a missing value cannot certify a model.
function unqualifiedStatus(value:any,configured:boolean){
  if(!configured)return 'DISABLED';
  const status=typeof value?.status==='string'?value.status.trim().toUpperCase():'';
  if(status==='READY')return value?.ok===true?'SHADOW':'UNAVAILABLE';
  return status||'UNAVAILABLE';
}
export function summarizeAiReadiness(ml:any,neural:any,mlConfigured=true,neuralConfigured=true){
  const horizon=(key:'oneMinute'|'fiveMinute'):ModelReadiness=>{
    const name=key==='oneMinute'?'ML M1':'ML M5';
    const ready=mlConfigured===true&&ml?.ok===true&&ml?.[key]?.ready===true;
    return {configured:mlConfigured,serviceOk:ml?.ok===true,ready,status:ready?'READY':unqualifiedStatus(ml,mlConfigured),
      reason:ready?'':!mlConfigured?`${name}: service not configured`:
        ml?.[key]?.reason||ml?.reason||
        (ml?.ok===true?`${name}: service HTTP 200 but model ${ml?.training?'TRAINING':'OOS_UNQUALIFIED'}; never a verified signal`:
          `${name}: independent validation not qualified`),version:ml?.version,evidence:mlConfigured&&ml?.ok===true?summarizeModelEvidence(
        ml?.[key]?.metrics?.ensemble??ml?.metrics?.[key==='oneMinute'?'m1':'m5']?.ensemble):null};
  };
  const neuralReady=neuralConfigured===true&&neural?.ok===true&&neural?.ready===true;
  const models={mlM1:horizon('oneMinute'),mlM5:horizon('fiveMinute'),neural:{
    configured:neuralConfigured,serviceOk:neural?.ok===true,ready:neuralReady,
    status:neuralReady?'READY':unqualifiedStatus(neural,neuralConfigured),
    reason:neuralReady?'':!neuralConfigured?'Neural: service not configured':
      neural?.reason||(neural?.ok===true?`Neural: collecting unqualified depth samples (${Number(neural.storedSnapshots)||0}); no trade validation`:
        'Neural: independent validation not qualified'),version:neural?.version,
    evidence:neuralConfigured&&neural?.ok===true?summarizeModelEvidence(neural?.metrics?.holdout??neural?.prediction?.metrics?.holdout):null,
    collectingSamples:neuralConfigured&&neural?.ok===true&&Number.isSafeInteger(neural?.storedSnapshots??neural?.samples)&&
      Number(neural?.storedSnapshots??neural?.samples)>=0?Number(neural?.storedSnapshots??neural?.samples):null
  } satisfies ModelReadiness};
  const reasons=Object.values(models).filter(m=>!m.ready).map(m=>m.reason);
  const configuredCount=Object.values(models).filter(m=>m.configured).length;
  const readyCount=Object.values(models).filter(m=>m.ready).length;
  const activeFailures=Object.values(models).filter(m=>m.configured&&!m.ready).map(m=>m.reason);
  return {ready:reasons.length===0,status:reasons.length?'degraded':'healthy',models,reasons,
    mode:configuredCount===0?'TECHNICAL_ONLY':readyCount===3?'FULL':'PARTIAL',
    configuredCount,readyCount,activeFailures,
    nextAction:configuredCount===0?'التحليل المحلي يعمل؛ خدمات ML وNeural المنفصلة غير مربوطة بهذه النسخة.':
      readyCount<configuredCount?'راجع اتصال النماذج وتقييمها المستقل قبل اعتماد إشاراتها.':
      readyCount<3?'بعض النماذج اختيارية وغير مربوطة.':'النماذج مؤهلة؛ تنفيذ الصفقة يظل مشروطًا بجودة السعر والتكلفة والتأكيد.'};
}

// Readiness and background warmup share the same network request/cache,
// including separate Next.js module copies in the same process.
const HEALTH_CACHE_MS=120_000;
const healthState=globalThis as typeof globalThis & {
  __qannasModelHealthCache?:Map<string,{at:number;value:any}>;
  __qannasModelHealthInflight?:Map<string,Promise<any>>;
};
const healthCache=healthState.__qannasModelHealthCache ||= new Map<string,{at:number;value:any}>();
const healthInflight=healthState.__qannasModelHealthInflight ||= new Map<string,Promise<any>>();

/** A successful supervised long warmup can publish service *health* into
 * the short readiness cache. It does not turn a collecting model READY.
 * In particular HTTP 200 != qualified machine-learning prediction.
 */
export function noteAiHealthyService(url:string,value:any,now=Date.now()){
 const key=url.trim().replace(/\/$/,'');
 if(!key||!value||typeof value!=='object'||value.ok!==true)return false;
 healthCache.set(key,{at:now,value});
 return true;
}

export async function healthProbe(url:string|undefined,timeoutMs=10000){
  if(!url?.trim())return {ok:false,status:'DISABLED',reason:'service not configured'};
  const key=url.trim().replace(/\/$/,'');
  if(Date.now()<aiRetryAt(key))return {ok:false,status:'RATE_LIMITED',reason:'service cooldown after HTTP 429'};
  const cached=healthCache.get(key);
  if(cached&&cached.value?.ok===true&&Date.now()>=cached.at&&Date.now()-cached.at<HEALTH_CACHE_MS)return cached.value;
  // A failed probe is not a healthy model. Briefly cache transport failures
  // to prevent readiness and recovery immediately retrying each other.
  if(cached&&cached.value?.ok!==true&&Date.now()>=cached.at&&Date.now()-cached.at<60000&&cached.value?.status!=='RATE_LIMITED')return cached.value;
  const pending=healthInflight.get(key);
  if(pending)return pending;
  const task=(async()=>{
  try{
    const r=await fetch(key+'/health',{cache:'no-store',signal:AbortSignal.timeout(Math.min(45000,Math.max(1000,timeoutMs)))});
    recordAiResponse(key,r.status,r.headers.get('retry-after'));
    if(!r.ok)return {ok:false,status:r.status===429?'RATE_LIMITED':'ERROR',reason:`service HTTP ${r.status}`};
    return await r.json();
  }catch(e){return {ok:false,status:'UNAVAILABLE',reason:e instanceof Error?e.message:'service unavailable'};}
  })();
  healthInflight.set(key,task);
  try{const value=await task;healthCache.set(key,{at:Date.now(),value});return value;}
  finally{healthInflight.delete(key);}
}

export async function getAiReadiness(){
  const neuralEnabled=process.env.NEURAL_ENABLED!=='0';
  const [ml,neural]=await Promise.all([healthProbe(process.env.ML_ENGINE_URL),
    neuralEnabled?healthProbe(process.env.NEURAL_ENGINE_URL):Promise.resolve({ok:false,status:'DISABLED',reason:'Neural suspended by operator'})]);
  const horizon=(key:'m1'|'m5')=>{
    const metrics=ml?.metrics?.[key],claimed=ml?.ok===true&&ml?.readiness?.[key]===true;
    const verdict=certifyHoldout(metrics?.ensemble,claimed);
    return {ready:verdict.ready,metrics,reason:claimed&&!verdict.ready?verdict.reason:undefined};
  };
  const p=neural?.prediction,age=p?.snapshotAgeMs;
  const claimed=neural?.ok===true&&p?.ready===true;
  const fresh=typeof age==='number'&&Number.isFinite(age)&&age>=0&&age<=45000;
  const verdict=certifyHoldout(p?.metrics?.holdout,claimed&&fresh);
  return summarizeAiReadiness({...ml,oneMinute:horizon('m1'),fiveMinute:horizon('m5')},
    {...neural,ready:verdict.ready,status:p?.status??neural?.status,
      reason:claimed&&!verdict.ready?(!fresh?'Neural inference age invalid':verdict.reason):p?.reason??neural?.reason},
    Boolean(process.env.ML_ENGINE_URL?.trim()),neuralEnabled&&Boolean(process.env.NEURAL_ENGINE_URL?.trim()));
}
