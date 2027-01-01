import type {Event} from './engine';
/** Finite published schedule snapshot (verified 2027-01-01). No recurrence,
 * no published actual values, no direction or trading authorization. The
 * official agencies may revise dates; a fresher calendar wins. */
export const USD_2027_SCHEDULE_CHECKED='2027-01-01';
export const USD_2027_SOURCES={
 NFP:'https://www.bls.gov/schedule/news_release/empsit.htm',
 CPI:'https://www.bls.gov/schedule/news_release/cpi.htm',
 PPI:'https://www.bls.gov/schedule/news_release/ppi.htm',
 PCE:'https://www.bea.gov/news/schedule/',
 FOMC:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm',
 FOMC_TIME:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20250905a.htm'
} as const;
type Kind='NFP'|'CPI'|'PPI'|'PCE'|'FOMC';
const DAYS:Record<Kind,readonly string[]>={
 NFP:['01-08','02-05','03-05','04-02','05-07','06-04','07-02','08-06','09-03','10-08','11-05','12-03'],
 CPI:['01-13','02-11','03-10','04-13','05-12','06-10','07-14','08-11','09-14','10-14','11-10','12-10'],
 PPI:['01-14','02-12','03-12','04-14','05-13','06-11','07-15','08-10','09-10','10-15','11-12','12-15'],
 PCE:['01-28','02-25','03-31','04-29','05-27','06-25','07-29','08-25','09-30','10-28','11-24','12-22'],
 FOMC:['01-27','03-17','04-28','06-09','07-28','09-15','11-17']
};
const NAMES:Record<Kind,string>={NFP:'Employment Situation (NFP)',CPI:'Consumer Price Index (CPI)',PPI:'Producer Price Index (PPI)',PCE:'Personal Income and Outlays (PCE)',FOMC:'FOMC Rate Decision'};
export const USD_2027_STRATEGY_MEETING={start:'2027-10-26',end:'2027-10-27',rateDecision:false,source:USD_2027_SOURCES.FOMC} as const;
const HOUR=3600000,DAY=24*HOUR;
function easternToUtc(date:string,h:number,m:number){
 // All scheduled times are 08:30 or 14:00 local. 2027 US DST applies from
 // Mar 14 through Nov 6 inclusive; no ambiguous 02:00 transition times.
 const md=date.slice(5),offset=md>='03-14'&&md<'11-07'?4:5;
 const [y,month,day]=date.split('-').map(Number);
 return Date.UTC(y,month-1,day,h+offset,m);
}
export function officialUsd2027Schedule(){
 return (Object.keys(DAYS) as Kind[]).flatMap(kind=>DAYS[kind].map(md=>{
  const date='2027-'+md,time=easternToUtc(date,kind==='FOMC'?14:8,kind==='FOMC'?0:30);
  return {kind,date,source:USD_2027_SOURCES[kind],time,name:NAMES[kind],scheduledOnly:true as const};
 })).sort((a,b)=>a.time-b.time||a.kind.localeCompare(b.kind));
}
function eventKind(name:string):Kind|null{
 if(/minutes|press conference|speech|speaks/i.test(name))return null;
 if(/FOMC.*(?:statement|rate|decision)|federal funds rate|fed.*rate decision|interest rate decision/i.test(name))return 'FOMC';
 if(/\bADP\b|jobless|claims/i.test(name))return null;
 if(/nonfarm|non.farm|employment situation|payroll/i.test(name))return 'NFP';
 if(/\bCPI\b|consumer price index/i.test(name))return 'CPI';
 if(/\bPPI\b|producer price index/i.test(name))return 'PPI';
 if(/\bPCE\b|personal income and outlays/i.test(name))return 'PCE';
 return null;
}
export function appendOfficialUsd2027Schedule(events:Event[],now:number){
 if(!Number.isFinite(now))return 0;
 let added=0;
 for(const row of officialUsd2027Schedule()){
  if(row.time<now-DAY||row.time>now+30*DAY)continue;
  // A live exact-time record for the same release family within the nearby
  // monthly window takes priority, including a rescheduled event. Never
  // transfer a numeric result from an approximate or different timestamp.
  if(events.some(e=>e&&e.exactTime===true&&typeof e.name==='string'&&
     eventKind(e.name)===row.kind&&Number.isFinite(e.time)&&Math.abs(e.time-row.time)<=3*DAY&&
     typeof e.source==='string'&&e.source.trim()))continue;
  events.push({id:'usd2027-official-'+row.kind+'-'+row.date,name:row.name,time:row.time,
   importance:3,exactTime:true,actual:'',forecast:'',previous:'',source:row.source,scheduleSnapshot:USD_2027_SCHEDULE_CHECKED});
  added++;
 }
 return added;
}
