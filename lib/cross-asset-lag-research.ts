/** Frozen, historical direction-only study of a leading asset and a quiet
 * follower. Never use it as an execution signal, a seconds-lag claim, or
 * a profitability estimate. M15 candle closes are not broker Bid/Ask. */
export const LAG_BAR_MS=15*60000;
const LOOKBACK=31,LEAD_Z=2,FOLLOW_Z=.5,HORIZONS=[1,2,4] as const;
type Bar={time:number;close:number};
type Feed={source:string;bars:readonly Bar[]};
type Sign=-1|0|1;
const sign=(v:number):Sign=>v>0?1:v<0?-1:0;
const pct=(n:number,d:number)=>d?Number((100*n/d).toFixed(2)):null;
function normalized(feed:Feed,asOf:number){
 const rows=new Map<number,number>(),conflicts=new Set<number>();
 let excluded=0;
 for(const r of feed.bars){
  if(!Number.isSafeInteger(asOf)||!r||!Number.isSafeInteger(r.time)||r.time<=0||r.time%LAG_BAR_MS!==0||
   r.time+LAG_BAR_MS>asOf||!Number.isFinite(r.close)||r.close<=0){excluded++;continue;}
  if(conflicts.has(r.time)){excluded++;continue;}
  const prior=rows.get(r.time);
  if(prior!=null&&prior!==r.close){rows.delete(r.time);conflicts.add(r.time);excluded++;continue;}
  if(prior!=null){excluded++;continue;}
  rows.set(r.time,r.close);
 }
 return {rows,excluded,conflicts:conflicts.size};
}
const sd=(xs:number[])=>{
 const mean=xs.reduce((a,b)=>a+b,0)/xs.length;
 return Math.sqrt(xs.reduce((a,b)=>a+(b-mean)**2,0)/(xs.length-1));
};
function returnAt(rows:Map<number,number>,at:number){
 const here=rows.get(at),before=rows.get(at-LAG_BAR_MS);
 return here!=null&&before!=null?Math.log(here/before):null;
}
export function auditCrossAssetLag(gold:Feed,btc:Feed,asOf=Date.now()){
 const g=normalized(gold,asOf),b=normalized(btc,asOf);
 const times=[...g.rows.keys()].filter(t=>b.rows.has(t)).sort((a,b)=>a-b);
 const coveredDays=new Set(times.map(t=>Math.floor((t+LAG_BAR_MS)/86400000))).size;
 const research=(name:'BTC_TO_GOLD'|'GOLD_TO_BTC',lead:Map<number,number>,follow:Map<number,number>)=>{
  const signals:{at:number;side:Sign;baseline:Sign}[]=[];
  let eligible=0;
  for(const t of times){
   // All signal features must be from closed bars at or before t. No future
   // follower observation influences the signal, and no gaps are filled.
   const prevLead:number[]=[],prevFollow:number[]=[];
   for(let i=1;i<=LOOKBACK;i++){
    const l=returnAt(lead,t-i*LAG_BAR_MS),f=returnAt(follow,t-i*LAG_BAR_MS);
    if(l==null||f==null)break;
    prevLead.push(l);prevFollow.push(f);
   }
   if(prevLead.length!==LOOKBACK)continue;
   const L=returnAt(lead,t),F=returnAt(follow,t),sl=sd(prevLead),sf=sd(prevFollow);
   if(L==null||F==null||sl<=0||sf<=0)continue;
   eligible++;
   if(Math.abs(L)/sl<LEAD_Z||Math.abs(F)/sf>FOLLOW_Z)continue;
   signals.push({at:t,side:sign(L),baseline:sign(F)});
  }
  return HORIZONS.map(h=>{
   let observed=0,missing=0,flat=0,hits=0,paired=0,pairedHits=0,baselineHits=0,firstHits=0,firstN=0,lastHits=0,lastN=0;
   const days=new Set<number>();
   for(const [i,s] of signals.entries()){
    let complete=true;
    for(let n=1;n<=h;n++)if(!follow.has(s.at+n*LAG_BAR_MS)){complete=false;break;}
    if(!complete){missing++;continue;}
    const actual=sign(Math.log(follow.get(s.at+h*LAG_BAR_MS)!/follow.get(s.at)!));
    if(actual===0){flat++;continue;}
    observed++;hits+=Number(s.side===actual);days.add(Math.floor((s.at+LAG_BAR_MS)/86400000));
    if(s.baseline!==0){paired++;pairedHits+=Number(s.side===actual);baselineHits+=Number(s.baseline===actual);}
    if(i<signals.length/2){firstN++;firstHits+=Number(s.side===actual);}else{lastN++;lastHits+=Number(s.side===actual);}
   }
   return {direction:name,horizonMinutes:h*15,eligible,issued:signals.length,observed,missing,flat,hits,accuracyPct:pct(hits,observed),
    paired,pairedHits,baselineHits,pairedLiftPctPoints:pct(pairedHits-baselineHits,paired),
    firstHalf:{n:firstN,hits:firstHits},lastHalf:{n:lastN,hits:lastHits},observedDays:days.size,
    status:observed<100||days.size<10?'COLLECTING' as const:'HISTORICAL_RESEARCH_ONLY' as const,tradeAuthorized:false as const};
  });
 };
 return {scope:'HISTORICAL_M15_DIRECTION_ONLY' as const,tradeAuthorized:false as const,
  sources:{gold:gold.source,bitcoin:btc.source,dollar:null},
  coverage:{gold:g.rows.size,bitcoin:b.rows.size,common:times.length,coveredDays,
   firstBarOpenAt:times[0]??null,lastBarCloseAt:times.length?times.at(-1)!+LAG_BAR_MS:null,
   invalidOrDuplicate:{gold:g.excluded,bitcoin:b.excluded},conflicts:{gold:g.conflicts,bitcoin:b.conflicts}},
  policy:{lookbackBars:LOOKBACK,leaderMinZ:LEAD_Z,followerMaxZ:FOLLOW_Z,horizonsMinutes:HORIZONS.map(x=>x*15)},
  results:[...research('BTC_TO_GOLD',b.rows,g.rows),...research('GOLD_TO_BTC',g.rows,b.rows)],
  notes:'Exact M15 alignment, preceding 31 returns only, no inferred missing candles. Follower prior direction is a paired benchmark. No DXY, no seconds, no bid/ask costs, no independent prospective validation.'};
}
