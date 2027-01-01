/** Independently sourced economic estimates, strictly read-only. */
export const FORECAST_SOURCES={
 inflation:{name:'Cleveland Fed · Inflation Nowcasting',url:'https://www.clevelandfed.org/indicators-and-data/inflation-nowcasting',note:'نموذج يومي قبل نشر CPI/PCE؛ ليس إجماع السوق.'},
 rates:{name:'CME FedWatch',url:'https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool',note:'احتمالات الفائدة المستنبطة من العقود الآجلة؛ القيم المباشرة غير متصلة آليًا في هذه النسخة.'},
 jobs:{name:'ADP National Employment Report',url:'https://adpemploymentreport.com/about',note:'مؤشر توظيف القطاع الخاص، ليس توقع NFP الرسمي.'},
 growth:{name:'Atlanta Fed GDPNow',url:'https://www.atlantafed.org/research-and-data/data/gdpnow',note:'تقدير مستقل للنمو، ليس إجماعًا. رابط المصدر فقط حاليًا.'}
} as const;
export type InflationEstimate={period:string;basis:'MOM'|'YOY';updated:string;updatedDate:string;fetchedAt:number;
 cpi:number|null;coreCpi:number|null;pce:number|null;corePce:number|null};
const clean=(v:string)=>v.replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/g,' ').trim();
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
function sourceDate(raw:string,at:number){
 const [m,d]=raw.split('/').map(Number),clock=new Date(at);
 const year=clock.getUTCFullYear(),today=Date.UTC(year,clock.getUTCMonth(),clock.getUTCDate());
 let date=Date.UTC(year,m-1,d);if(date>today)date=Date.UTC(year-1,m-1,d);
 const dt=new Date(date);if(dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
 return dt.toISOString().slice(0,10);
}
const value=(s:string)=>/^[+-]?\d+(?:\.\d+)?$/.test(s)&&Math.abs(Number(s))<=100?Number(s):null;
export function parseClevelandInflation(html:string,at:number):InflationEstimate[]{
 if(!Number.isFinite(at)||at<=0||typeof html!=='string'||html.length>2000000)return [];
 const out:InflationEstimate[]=[];
 for(const table of html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)){
  const cap=clean(table[0].match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i)?.[1]??'');
  const basis=cap==='Inflation, month-over-month percent change'?'MOM':cap==='Inflation, year-over-year percent change'?'YOY':null;
  if(!basis)continue;
  const head=table[0].match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i)?.[1]??'';
  const labels=[...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(m=>clean(m[1]));
  if(labels.join('|')!=='Month|CPI|Core CPI|PCE|Core PCE|Updated')continue;
  const body=table[0].match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1]??'';
  for(const tr of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
   const cells=[...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>clean(m[1]));
   if(cells.length!==6)continue;
   const p=cells[0].match(/^([A-Za-z]+) (20\d{2})$/);if(!p||!months.includes(p[1]))continue;
   const updated=cells[5];if(!/^(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])$/.test(updated))continue;
   const updatedDate=sourceDate(updated,at);if(!updatedDate)continue;
   if(cells.slice(1,5).some(s=>s!==''&&value(s)==null))continue;
   out.push({period:p[2]+'-'+String(months.indexOf(p[1])+1).padStart(2,'0'),basis,updated,updatedDate,fetchedAt:at,
    cpi:value(cells[1]),coreCpi:value(cells[2]),pce:value(cells[3]),corePce:value(cells[4])});
  }
 }
 return out;
}
/** Only compare a matched named period, explicit MoM/YoY and published
 * consensus percent. Never infer the reference month from the release date. */
export function compareInflationEstimate(event:{name:string;time:number;forecast?:string;actual?:string},rows:readonly InflationEstimate[],now:number){
 if(now>=event.time||event.actual||!event.forecast||!/^[-+]?\d+(?:\.\d+)?\s*%$/.test(event.forecast.trim()))return null;
 const name=event.name,metric=/\bCPI\b/i.test(name)?'cpi':/\bPCE\b/i.test(name)?'pce':null;
 if(!metric)return null;
 const basis=/\bMoM\b|month.over.month/i.test(name)?'MOM':/\bYoY\b|year.over.year/i.test(name)?'YOY':null;
 if(!basis)return null;
 const period=name.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])\b/)?.slice(1).join('-')??null;
 if(!period)return null;
 const row=rows.find(x=>x.period===period&&x.basis===basis&&x.fetchedAt<=now&&now-x.fetchedAt<=24*3600000&&Number.isFinite(Date.parse(x.updatedDate))&&now-Date.parse(x.updatedDate)<=7*86400000);
 if(!row)return null;
 const key=/\bcore\b/i.test(name)?(metric==='cpi'?'coreCpi':'corePce'):metric;
 const estimate=row[key],consensus=Number(event.forecast.replace('%',''));
 if(estimate==null||!Number.isFinite(consensus))return null;
 const diff=Number((estimate-consensus).toFixed(6));
 return {estimate,consensus,diff,period,basis,side:diff>0?'DOWN' as const:diff<0?'UP' as const:'WAIT' as const,
  fetchedAt:row.fetchedAt,updated:row.updated,source:FORECAST_SOURCES.inflation.url};
}

/** Dated reference snapshots checked manually from the named public source.
 * Not a current consensus refresh and never used as a hidden numerical input. */
export const NFP_JAN08_REFERENCE={
 eventTime:Date.parse('2027-01-08T13:30:00Z'),source:'Reuters · LSEG economist poll',publication:'2026-12-31',
 url:'https://www.reuters.com/business/wall-st-week-ahead-jobs-data-could-provide-early-2027-jolt-us-stocks-2026-12-31/',
 payrolls:'67K',previousPayrolls:'-6K',unemployment:'4.1%',previousUnemployment:'4.0%'
} as const;
export const CLEVELAND_REFERENCE_FETCHED_AT=Date.parse('2027-01-01T12:56:00Z');
export const CLEVELAND_DATED_REFERENCE:InflationEstimate[]=[
 {period:'2026-12',basis:'MOM',updated:'12/31',updatedDate:'2026-12-31',fetchedAt:CLEVELAND_REFERENCE_FETCHED_AT,cpi:0,coreCpi:.24,pce:.14,corePce:.28},
 {period:'2026-12',basis:'YOY',updated:'12/31',updatedDate:'2026-12-31',fetchedAt:CLEVELAND_REFERENCE_FETCHED_AT,cpi:3.39,coreCpi:2.93,pce:3.56,corePce:3.38}
];
