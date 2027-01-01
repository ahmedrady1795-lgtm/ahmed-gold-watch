/** Reference gold/COMEX session, not broker execution permission.
 * 17:00–18:00 New York maintenance follows US DST automatically.
 * Broker-specific minutes, close-only periods and holidays may differ.
 * Known dated Exness standard XAU holiday restrictions override the weekly
 * reference for this XAUUSD(m) research dashboard, not XAUUSD247.
 * Hours remain subject to broker changes; this is never execution permission.
 * https://www.cmegroup.com/markets/metals/precious/gold.html
 */
const clock=new Intl.DateTimeFormat('en-US',{
 timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
export const EXNESS_HOLIDAY_SOURCE='https://get.exness.help/hc/en-us/articles/17923046759836-Holiday-trading-hours';
// Source updated 2026-12-31. Explicit UTC timestamps only: do not
// extrapolate these dates to other years or to Exness XAUUSD247.
const datedGoldClosures=[
 {close:Date.parse('2026-12-24T18:45:00Z'),closeOnly:Date.parse('2026-12-27T23:01:30Z'),full:Date.parse('2026-12-27T23:05:00Z')},
 {close:Date.parse('2026-12-31T21:58:00Z'),closeOnly:Date.parse('2027-01-03T23:01:30Z'),full:Date.parse('2027-01-03T23:05:00Z')}
] as const;
type GoldSession={open:boolean;reason:'UNKNOWN'|'WEEKEND'|'MAINTENANCE'|'OPEN'|'HOLIDAY_CLOSED'|'HOLIDAY_CLOSE_ONLY';source:'WEEKLY_REFERENCE'|'EXNESS_DATED_XAU';nextFullAt?:number;sourceUrl?:string};
export function goldMarketSession(now:number):GoldSession{
 if(!Number.isFinite(now))return {open:false,reason:'UNKNOWN',source:'WEEKLY_REFERENCE'};
 const holiday=datedGoldClosures.find(x=>now>=x.close&&now<x.full);
 if(holiday)return {open:false,reason:now>=holiday.closeOnly?'HOLIDAY_CLOSE_ONLY':'HOLIDAY_CLOSED',
   source:'EXNESS_DATED_XAU',nextFullAt:holiday.full,sourceUrl:EXNESS_HOLIDAY_SOURCE};
 const parts=clock.formatToParts(new Date(now));
 const field=(name:string)=>parts.find(p=>p.type===name)?.value;
 const day=field('weekday'),minute=Number(field('hour'))*60+Number(field('minute'));
 const weekend=day==='Sat'||(day==='Sun'&&minute<1080)||(day==='Fri'&&minute>=1020);
 const maintenance=['Mon','Tue','Wed','Thu'].includes(day||'')&&minute>=1020&&minute<1080;
 return {open:!weekend&&!maintenance,
   reason:weekend?'WEEKEND':maintenance?'MAINTENANCE':'OPEN',source:'WEEKLY_REFERENCE'};
}
/** Classify missing slots only; never fill candles or certify a forecast.
 * Any missing OPEN-market slot keeps the source-gap warning. */
export function goldM15SessionBreakOnly(rows:readonly {time:number}[]):boolean{
 const period=900000;
 let missing=0;
 for(let i=1;i<rows.length;i++){
   const a=rows[i-1].time,b=rows[i].time,span=b-a;
   if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a%period||b%period||
     span<period||span>4*86400000)return false;
   for(let at=a+period;at<b;at+=period){
     missing++;
     if(goldMarketSession(at).open||goldMarketSession(at+period-1).open)return false;
   }
 }
 return missing>0;
}
