export type QualityBar={time:number;open:number;high:number;low:number;close:number};
export type QualityFrame='M1'|'M5'|'M15';
type State='CLOSED'|'HISTORICAL'|'NO_DATA'|'GAP'|'STALE'|'CURRENT';
export type FrameQuality={frame:QualityFrame;state:State;closedAt:number|null;count:number;
 efficiency:number|null;rangeRatio:number|null;medianRange:number|null;regime:'SQUEEZE'|'TREND'|'RANGE'|'MIXED'|'LOW_ACTIVITY'|null};
const periods={M1:60000,M5:300000,M15:900000};
const median=(a:number[])=>{const s=a.slice().sort((x,y)=>x-y),i=Math.floor(s.length/2);return s.length%2?s[i]:(s[i-1]+s[i])/2;};
/**
 * Read-only market quality brain. Measures actual consecutive completed bars;
 * rejects bad timestamps, duplicates, missing data and invalid OHLC.
 * A market that is closed or whose history is recovered is never CURRENT.
 * No trade classification, target, position, model qualification or fill.
 */
export function inspectFrameQuality(frame:QualityFrame,raw:unknown,now:number,marketOpen:boolean,historical:boolean):FrameQuality{
 const period=periods[frame];
 const empty=(state:State,count=0,closedAt:number|null=null):FrameQuality=>({frame,state,count,closedAt,efficiency:null,rangeRatio:null,medianRange:null,regime:null});
 if(!Array.isArray(raw)||!Number.isSafeInteger(now)||now<=0)return empty('NO_DATA');
 // Inspect only a bounded trailing window; no sorting, no silently filling gaps.
 const items:QualityBar[]=raw.slice(-34);
 // At most one currently forming candle at the end is expected. It must not
 // affect ANY measurement, and a later/future or duplicate candle is rejected.
 const last=items.at(-1), currentOpen=Math.floor(now/period)*period;
 if(last&&Number.isSafeInteger(last.time)&&last.time===currentOpen)items.pop();
 const rows=items.slice(-32);
 const lastClosed=rows.at(-1);
 if(rows.length<32)return empty('NO_DATA',rows.length);
 for(let i=0;i<rows.length;i++){
   const b=rows[i];
   if(!b||!Number.isSafeInteger(b.time)||b.time%period!==0||b.time+period>now||
     [b.open,b.high,b.low,b.close].some(v=>typeof v!=='number'||!Number.isFinite(v)||v<=0)||
     b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)||
     i>0&&b.time-rows[i-1].time!==period)return empty('GAP',rows.length);
 }
 const closedAt=lastClosed!.time+period;
 const state:State=!marketOpen?'CLOSED':historical?'HISTORICAL':now-closedAt>=2*period?'STALE':'CURRENT';
 const recent=rows.slice(-8),prior=rows.slice(0,-8);
 const currentRange=median(recent.map(b=>b.high-b.low)),previousRange=median(prior.map(b=>b.high-b.low));
 const path=recent.slice(1).reduce((n,b,i)=>n+Math.abs(b.close-recent[i].close),0);
 const efficiency=path>0?Math.abs(recent.at(-1)!.close-recent[0].close)/path:0;
 const ratio=previousRange>0?currentRange/previousRange:null;
 const regime:FrameQuality['regime']=currentRange<=0||recent.filter(b=>b.close===b.open).length>=5?'LOW_ACTIVITY':
   ratio!=null&&ratio<=.65?'SQUEEZE':efficiency>=.65?'TREND':efficiency<=.26?'RANGE':'MIXED';
 return {frame,state,count:32,closedAt,efficiency,rangeRatio:ratio,medianRange:currentRange,regime};
}
export function marketQualityBrain(input:{now:number;marketOpen:boolean;historical:boolean;m1?:unknown;m5?:unknown;m15?:unknown}){
 const {now,marketOpen,historical}=input;
 const frames=[inspectFrameQuality('M1',input.m1,now,marketOpen,historical),inspectFrameQuality('M5',input.m5,now,marketOpen,historical),inspectFrameQuality('M15',input.m15,now,marketOpen,historical)];
 return {frames,currentCount:frames.filter(f=>f.state==='CURRENT').length,tradeAuthorized:false as const,scope:'READ_ONLY' as const};
}
