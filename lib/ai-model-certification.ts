/**
 * Additional server-side certification for optional BTC predictors.
 *
 * Provider flags alone cannot authorize a model as production-qualified:
 * independently held-out selective samples and coverage must be auditable.
 * This does not retrain the model, inflate its confidence, or validate GOLD.
 */
type Verdict={ready:boolean;status:'QUALIFIED'|'SHADOW';reason:string;
  oosSamples:number;selectiveSamples:number;selectiveAccuracy:number;
  selectiveCoverage:number;wilsonLower:number};

const positive=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:0;
const rate=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1?x:null;
export function wilsonLowerBound(successes:number,total:number,z=1.96){
  if(!Number.isFinite(successes)||!Number.isFinite(total)||total<=0||successes<0||successes>total)return 0;
  const p=successes/total,z2=z*z,denom=1+z2/total;
  return Math.max(0,(p+z2/(2*total)-z*Math.sqrt((p*(1-p)+z2/(4*total))/total))/denom);
}
export function certifyHoldout(metrics:any,providerReady:boolean):Verdict{
  const n=Math.floor(positive(metrics?.n)),selected=Math.floor(positive(metrics?.selectiveN));
  const accuracy=rate(metrics?.selectiveAccuracy),coverage=rate(metrics?.selectiveCoverage);
  const lower=accuracy!=null&&selected>0?wilsonLowerBound(accuracy*selected,selected):0;
  const baseline=rate(metrics?.pairedBaselineAccuracy);
  const coverageConsistent=coverage!=null&&n>0&&Math.abs(coverage-selected/n)<=.025;
  let reason='';
  if(providerReady!==true)reason='Provider has not qualified independent model validation';
  else if(n<120||selected<80||selected>n)reason='Not enough independent out-of-sample directional decisions';
  else if(accuracy==null||coverage==null||coverage<.10)reason='Holdout accuracy or trade coverage is unavailable/too low';
  else if(!coverageConsistent)reason='Holdout selective coverage and sample counts disagree';
  else if(baseline==null)reason='Paired baseline results are missing; no independent edge can be certified';
  else if(lower<=Math.max(.50,baseline??.50))reason='95% Wilson bound has not demonstrated a directional edge over the paired baseline';
  return {ready:reason==='',status:reason?'SHADOW':'QUALIFIED',reason:reason||'Independently sampled and statistically qualified; not a profit guarantee',
    oosSamples:n,selectiveSamples:selected,selectiveAccuracy:accuracy??0,
    selectiveCoverage:coverage??0,wilsonLower:Number(lower.toFixed(4))};
}
export function certifyMlResponse(input:any){
  if(!input||typeof input!=='object'||Array.isArray(input)||input.ok!==true)return {ok:false,status:'SHADOW',shadow:true,ready:false,side:'WAIT',reason:typeof input?.reason==='string'?input.reason:'Invalid or unavailable provider response',consensus:{side:'WAIT',ready:false,aligned:false,confidence:0}};
  let anyBlocked=false;
  const result={...input};
  for(const key of ['oneMinute','fiveMinute'] as const){
    const horizon=input[key];
    if(!horizon||typeof horizon!=='object')continue;
    const verdict=certifyHoldout(horizon.metrics?.ensemble,horizon.ready===true);
    if(horizon.ready===true&&!verdict.ready)anyBlocked=true;
    result[key]={...horizon,ready:verdict.ready,
      side:verdict.ready&&(horizon.side==='BUY'||horizon.side==='SELL')?horizon.side:'WAIT',
      certification:verdict,reason:verdict.ready?horizon.reason:verdict.reason};
  }
  // Aggregate recommendations are advisory, not a loophole around individual
  // horizon certification or an unavailable/abstaining direction.
  const m1=result.oneMinute,m5=result.fiveMinute;
  const pair=Boolean(m1?.ready&&m5?.ready&&m1.side!=='WAIT'&&m1.side===m5.side);
  result.consensus={...input.consensus,ready:pair,
    side:pair?m1.side:'WAIT',aligned:pair,
    confidence:pair?Math.min(89,Number(input.consensus?.confidence||0)):0};
  // Keep directional ML in SHADOW unless its individual M1/M5 horizon qualifies.
  if(anyBlocked||!pair){result.status='SHADOW';result.shadow=true;}
  return result;
}
export function certifyNeuralResponse(input:any){
  if(!input||typeof input!=='object'||Array.isArray(input)||input.ok!==true)return {ok:false,status:'SHADOW',shadow:true,ready:false,side:'WAIT',reason:typeof input?.reason==='string'?input.reason:'Invalid or unavailable provider response',consensus:{side:'WAIT',ready:false,aligned:false,confidence:0}};
  const age=input.snapshotAgeMs;
  const fresh=typeof age==='number'&&Number.isFinite(age)&&age>=0&&age<=45000;
  const verdict=certifyHoldout(input.metrics?.holdout,input.ready===true&&fresh);
  const reason=!fresh?'Neural inference snapshot age missing, invalid, or older than 45 seconds':verdict.reason;
  return {...input,ready:verdict.ready&&fresh,
    side:verdict.ready&&fresh&&(input.side==='BUY'||input.side==='SELL')?input.side:'WAIT',
    pricePath:verdict.ready&&fresh?input.pricePath:
      input.pricePath?{...input.pricePath,ready:false,side:'WAIT',status:'SHADOW'}:input.pricePath,
    status:verdict.ready&&fresh?input.status:'SHADOW',
    certification:{...verdict,ready:verdict.ready&&fresh,reason},reason:verdict.ready&&fresh?input.reason:reason};
}
