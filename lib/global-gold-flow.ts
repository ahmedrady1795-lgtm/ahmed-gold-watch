/** Weekly futures-only CFTC positions, not live flow or cash inflow. */
export const GOLD_COT_URL='https://publicreporting.cftc.gov/resource/72hh-3qpy.json';
export const GOLD_COT_CODE='088691';
const DAY=86400000;
const count=(x:unknown):number|null=>{
 if(typeof x!=='number'&&(typeof x!=='string'||!/^\d+$/.test(x)))return null;
 const n=Number(x);return Number.isSafeInteger(n)&&n>=0?n:null;
};
export type CotPosition={date:string;at:number;openInterest:number;long:number;short:number;net:number;longPct:number|null;netOiPct:number};
export function parseGoldCot(raw:unknown,now:number){
 const m=new Map<string,CotPosition>(),bad=new Set<string>();
 for(const r of Array.isArray(raw)?raw:[]){
   if(r?.cftc_contract_market_code!==GOLD_COT_CODE||String(r.market_and_exchange_names||'').trim().toUpperCase()!=='GOLD - COMMODITY EXCHANGE INC.')continue;
   const str=String(r.report_date_as_yyyy_mm_dd||'');
   if(!/^\d{4}-\d{2}-\d{2}(T00:00:00(?:\.\d{1,3})?)?$/.test(str))continue;
   const date=str.slice(0,10),at=Date.parse(date+'T00:00:00Z');
   if(!Number.isFinite(at)||new Date(at).toISOString().slice(0,10)!==date||at>now||bad.has(date))continue;
   const oi=count(r.open_interest_all),long=count(r.m_money_positions_long_all),short=count(r.m_money_positions_short_all);
   if(oi===null||oi===0||long===null||short===null||long>oi||short>oi)continue;
   const next={date,at,openInterest:oi,long,short,net:long-short,longPct:long+short?100*long/(long+short):null,netOiPct:100*(long-short)/oi};
   const old=m.get(date);
   if(old&&(old.openInterest!==oi||old.long!==long||old.short!==short)){bad.add(date);m.delete(date);continue;}
   m.set(date,next);
 }
 const rows=[...m.values()].sort((a,b)=>b.at-a.at),latest=rows[0]??null,previous=rows[1]??null;
 if(!latest)return null;
 const comparable=previous&&latest.at-previous.at>=5*DAY&&latest.at-previous.at<=10*DAY?previous:null;
 return {latest,previous:comparable,netChange:comparable?latest.net-comparable.net:null,openInterestChange:comparable?latest.openInterest-comparable.openInterest:null};
}
export type CotSnapshot=ReturnType<typeof parseGoldCot>;
export function globalGoldContext(cot:CotSnapshot,now:number,fetchedAt:number|null){
 const latest=cot?.latest??null;
 const validFetch=fetchedAt!==null&&Number.isFinite(fetchedAt)&&fetchedAt<=now;
 const status=!latest||!validFetch?'UNAVAILABLE':now-latest.at>14*DAY||now-fetchedAt!>36*3600000?'STALE':'PERIODIC';
 return {version:'GLOBAL_GOLD_CONTEXT_V1',checkedAt:now,fetchedAt:validFetch?fetchedAt:null,cot:status==='UNAVAILABLE'?null:cot,cotStatus:status,executionWeight:0,tradeAuthorized:false as const};
}
