/** Same-window paired quote audit. Never changes the early prediction or
 * simulates an executable fill. The second quote is frozen before opening. */
export type EntryTimingQuote={observedAt:number;quoteAt:number;mid:number;spread:number|null};
type Row={target:number;source:string;observedAt:number;quoteAt:number;mid:number;spread:number|null;atr:number;outcome:string;settledAt?:number;open?:number;lateEntryQuote?:EntryTimingQuote};
export function validLateEntry(r:Row,q:unknown):q is EntryTimingQuote{
 if(!q||typeof q!=='object')return false;
 const v=q as EntryTimingQuote;
 return Number.isSafeInteger(v.observedAt)&&r.target-v.observedAt>=1000&&r.target-v.observedAt<=10000&&
 r.target-r.observedAt>=15000&&v.observedAt-r.observedAt>=5000&&Number.isSafeInteger(v.quoteAt)&&v.quoteAt>r.quoteAt&&v.quoteAt<=v.observedAt&&v.observedAt-v.quoteAt<=3000&&
 Number.isFinite(v.mid)&&v.mid>0&&(v.spread===null||Number.isFinite(v.spread)&&v.spread>0);
}
export function attachLateEntry<T extends Row>(r:T,sample:Row):T{
 if(r.outcome!=='PENDING'||r.lateEntryQuote||sample.outcome!=='PENDING'||sample.target!==r.target||sample.source!==r.source)return r;
 const q={observedAt:sample.observedAt,quoteAt:sample.quoteAt,mid:sample.mid,spread:sample.spread};
 return validLateEntry(r,q)?{...r,lateEntryQuote:q}:r;
}
export function goldEntryTimingReport(rows:readonly Row[],now=Date.now()){
 const seen=new Set<string>(),groups=new Map<string,{observed:number;paired:number;earlyGap:number;lateGap:number;lateCloser:number;earlyGapSum:number;lateGapSum:number;earlyLeadSum:number;lateLeadSum:number}>();
 for(const r of rows){
  if(!Number.isSafeInteger(r.target)||r.target%300000!==0||!Number.isSafeInteger(r.observedAt)||r.observedAt>now||r.target-r.observedAt<1000||r.target-r.observedAt>30000||!Number.isFinite(r.atr)||r.atr<=0||!Number.isFinite(r.mid)||r.mid<=0)continue;
  const id=r.source+'|'+r.target;if(seen.has(id))continue;seen.add(id);
  const g=groups.get(r.source)??{observed:0,paired:0,earlyGap:0,lateGap:0,lateCloser:0,earlyGapSum:0,lateGapSum:0,earlyLeadSum:0,lateLeadSum:0};groups.set(r.source,g);
  if(r.outcome!=='SETTLED'||!Number.isSafeInteger(r.settledAt)||r.settledAt!<r.target+303000||r.settledAt!>now||typeof r.open!=='number'||!Number.isFinite(r.open)||r.open<=0)continue;
  g.observed++;
  const q=r.lateEntryQuote;if(!validLateEntry(r,q))continue;
  const early=Math.abs(r.open-r.mid)/r.atr,late=Math.abs(r.open-q.mid)/r.atr;
  g.paired++;g.earlyGap+=Number(early>.5);g.lateGap+=Number(late>.5);g.lateCloser+=Number(late<early);g.earlyGapSum+=early;g.lateGapSum+=late;
  g.earlyLeadSum+=(r.target-r.observedAt)/1000;g.lateLeadSum+=(r.target-q.observedAt)/1000;
 }
 return {version:'GOLD_ENTRY_TIMING_V1',scope:'QUOTE_DISTANCE_ONLY_NOT_TRADES',tradeAuthorized:false,groups:[...groups].map(([source,{earlyGapSum,lateGapSum,earlyLeadSum,lateLeadSum,...g}])=>({source,...g,meanEarlyGapAtr:g.paired?earlyGapSum/g.paired:null,meanLateGapAtr:g.paired?lateGapSum/g.paired:null,meanEarlyLeadSeconds:g.paired?earlyLeadSum/g.paired:null,meanLateLeadSeconds:g.paired?lateLeadSum/g.paired:null}))};
}
