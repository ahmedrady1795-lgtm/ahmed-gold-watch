import {aiRetryAt} from './ai-service-backoff';
import {healthProbe} from './ai-readiness';
/** Cold-start health recovery outside inference. Never hammer a throttled
 * Render service: one attempt per 2 minutes, at least 5 minutes after 429.
 * Health checks do not certify model quality or produce trading signals. */
let running:Promise<void>|null=null;
const nextAllowedAt=new Map<string,number>();
export function warmAiServices():Promise<void>{
 if(running)return running;
 const configured=[process.env.ML_ENGINE_URL,
  process.env.NEURAL_ENABLED==='0'?null:process.env.NEURAL_ENGINE_URL]
  .filter((v):v is string=>Boolean(v?.trim())).map(v=>v.trim().replace(/\/$/,''));
 const urls=[...new Set(configured)].filter(base=>{
   try{
     const url=new URL(base);
     return ['http:','https:'].includes(url.protocol)&&Date.now()>=(nextAllowedAt.get(url.origin)||0)&&Date.now()>=aiRetryAt(base);
   }catch{return false;}
 });
 if(!urls.length)return Promise.resolve();
 running=Promise.allSettled(urls.map(async base=>{
  const url=new URL(base);
  if(Date.now()<(nextAllowedAt.get(url.origin)||0)||Date.now()<aiRetryAt(base))return;
  nextAllowedAt.set(url.origin,Date.now()+120000);
  url.pathname=url.pathname.replace(/\/$/,'')+'/health';
  const status=await healthProbe(base.trim(),45000);
  if(status?.status==='RATE_LIMITED'){
    nextAllowedAt.set(url.origin,Math.max(nextAllowedAt.get(url.origin)||0,Date.now()+300000,aiRetryAt(base)));
  }
  if(status?.ok===true){
    const role=base===process.env.ML_ENGINE_URL?.trim().replace(/\/$/,'')?'ML':'NEURAL';
    const qualified=role==='ML'?
      Boolean(status.readiness?.m1||status.readiness?.m5):
      Boolean(status.prediction?.ready);
    console.info('[AI-HEALTH-RECOVERY]',JSON.stringify({
      role,transport:'HTTP_200',modelQualified:qualified,
      status:String(status.status||status.prediction?.status||'UNKNOWN').slice(0,50),
      snapshots:role==='NEURAL'?Number(status.storedSnapshots||0):null,
      note:'HTTP health is not statistical certification'
    }));
  }
  if(!status?.ok)console.warn('[AI-HEALTH]',String(status?.status||'UNAVAILABLE'),url.hostname);
 })).then(()=>{}).finally(()=>{running=null;});
 return running;
}
