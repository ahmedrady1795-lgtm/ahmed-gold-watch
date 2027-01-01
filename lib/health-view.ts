/** UI-facing model evidence is a diagnostic, not a trade-ready flag. */
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const count=(n:unknown)=>finite(n)&&Number.isSafeInteger(n)&&n>=0?n:null;
const pct=(n:unknown)=>finite(n)&&n>=0&&n<=100?n:null;
export function readModelHealth(value:unknown){
 const m=value&&typeof value==='object'?value as Record<string,unknown>:{};
 const serviceOk=m.serviceOk===true,configured=m.configured===true;
 const evidence=m.evidence&&typeof m.evidence==='object'?m.evidence as Record<string,unknown>:{};
 const evaluated=count(evidence.evaluated),selected=count(evidence.selected);
 const accuracy=pct(evidence.accuracyPct),baseline=pct(evidence.pairedBaselinePct);
 const validEvidence=evaluated!=null&&selected!=null&&selected>0&&selected<=evaluated&&accuracy!=null&&baseline!=null;
 const ready=configured&&serviceOk&&m.ready===true&&validEvidence&&evidence.scope==='BTC_ONLY';
 const rawStatus=typeof m.status==='string'?m.status:'UNKNOWN';
 return {configured,serviceOk,ready,status:ready?'READY':rawStatus==='READY'?'SHADOW':rawStatus,
  reason:typeof m.reason==='string'?m.reason:'حالة النموذج غير مثبتة.',
  evidence:validEvidence?{scope:evidence.scope==='BTC_ONLY'?'BTC_ONLY':'UNKNOWN',evaluated,selected,accuracy,baseline,
   liftPctPoints:Number((accuracy-baseline).toFixed(2))}:null,
  collectingSamples:count(m.collectingSamples)};
}
export function safeCheckedAt(v:unknown,now:number){
 return finite(v)&&Number.isSafeInteger(v)&&v>0&&finite(now)&&v<=now+5000?v:null;
}
