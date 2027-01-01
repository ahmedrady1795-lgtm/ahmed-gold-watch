import type {EveryM1Direction} from './sniper-m1-every-direction';

/**
 * Online direction correction. ALL evidence is a frozen prediction issued
 * before its future candle; never use an OHLC backtest result as forward proof.
 * This is a research-only model selector, never a broker/trading permission.
 */
export type OnlineM1Row={
  issuedAt:number;side:'BUY'|'SELL';originalSide?:'BUY'|'SELL';
  weak:boolean;pattern?:string;chartSource?:string;marketRegime?:string;
  directionObserved?:'BUY'|'SELL'|'FLAT'|'UNKNOWN'|null;
  directionEvaluatedAt?:number|null
};
export type OnlineM1Choice={
  side:'BUY'|'SELL';model:'BASELINE'|'ONLINE_INVERSION';version:'M1_ONLINE_SOURCE_V2';
  group:string;priorGraded:number;trainHits:number;trainTotal:number;
  checkedHits:number;checkedTotal:number;inverted:boolean;
  reason:string
};
export const M1_ONLINE_TRAIN=24;
export const M1_ONLINE_CHECK=12;
export function chooseOnlineM1(signal:EveryM1Direction,
  historical:readonly OnlineM1Row[],chartSource?:string):OnlineM1Choice{
  const group=(signal.pattern||'MOMENTUM')+':'+(signal.weak?'WEAK':'STRONG');
  // A changed candle provider or repeated archive row is not independent
  // evidence. Keep the 24+12 policy, but qualify only one matching-source,
  // matching-regime forecast per minute. Conflicting replays are unknown.
  const unique=new Map<number,OnlineM1Row>(),conflicts=new Set<number>();
  for(const t of historical){
    if(!chartSource||t.chartSource!==chartSource||
      (signal.marketRegime!=null&&t.marketRegime!==signal.marketRegime)||
      !Number.isSafeInteger(t.issuedAt)||t.issuedAt<=0||t.issuedAt>=signal.issuedAt||
      !Number.isSafeInteger(t.directionEvaluatedAt)||
      t.directionEvaluatedAt!<t.issuedAt+60000||t.directionEvaluatedAt!>signal.issuedAt||
      !(t.directionObserved==='BUY'||t.directionObserved==='SELL')||
      t.pattern!==signal.pattern||t.weak!==signal.weak||
      !((t.originalSide??t.side)==='BUY'||(t.originalSide??t.side)==='SELL'))continue;
    const m=Math.floor(t.issuedAt/60000);
    if(conflicts.has(m))continue;
    const prior=unique.get(m);
    if(prior){
      if((prior.originalSide??prior.side)!==(t.originalSide??t.side)||
        prior.directionObserved!==t.directionObserved){
        unique.delete(m);conflicts.add(m);
      }
      continue;
    }
    unique.set(m,t);
  }
  const prepared=[...unique.values()].sort((a,b)=>a.issuedAt-b.issuedAt);
  const sample=prepared.slice(-(M1_ONLINE_TRAIN+M1_ONLINE_CHECK));
  const fallback=(reason:string):OnlineM1Choice=>({
    side:signal.side,model:'BASELINE',version:'M1_ONLINE_SOURCE_V2',group,priorGraded:prepared.length,
    trainHits:0,trainTotal:Math.min(sample.length,M1_ONLINE_TRAIN),
    checkedHits:0,checkedTotal:Math.max(0,sample.length-M1_ONLINE_TRAIN),
    inverted:false,reason});
  if(!chartSource)return fallback('مصدر الشموع غير معروف؛ لا تغيير لاتجاه التوقع');
  if(sample.length<M1_ONLINE_TRAIN+M1_ONLINE_CHECK)return fallback(
    'تعلّم أمامي: العينة المكتملة لم تكفِ لتغيير اتجاه القناص');
  const hit=(t:OnlineM1Row)=>(t.originalSide??t.side)===t.directionObserved;
  const train=sample.slice(0,M1_ONLINE_TRAIN),check=sample.slice(M1_ONLINE_TRAIN);
  const trainHits=train.filter(hit).length,checkedHits=check.filter(hit).length;
  // 24 chronological examples are TRAIN only, following 12 are a later
  // confirmation window. Repeated selection on that check is not an
  // independent OOS success claim, and paid execution remains disabled.
  const invert=(M1_ONLINE_TRAIN-trainHits)>=17&&
    (M1_ONLINE_CHECK-checkedHits)>=9;
  return {
    side:invert?(signal.side==='BUY'?'SELL':'BUY'):signal.side,
    model:invert?'ONLINE_INVERSION':'BASELINE',version:'M1_ONLINE_SOURCE_V2',group,
    priorGraded:prepared.length,trainHits,trainTotal:train.length,
    checkedHits,checkedTotal:check.length,inverted:invert,
    reason:invert?'انقلاب اتجاه بحثي بعد 24 توقعًا سابقًا و12 تحققًا لاحقًا، دون ضمان نجاح':
      'التعلّم الأمامي لم يجد دليلاً كافيًا لتغيير اتجاه القناص'
  };
}
