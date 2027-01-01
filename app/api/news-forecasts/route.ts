import {FORECAST_SOURCES,parseClevelandInflation,CLEVELAND_DATED_REFERENCE,CLEVELAND_REFERENCE_FETCHED_AT} from '../../../lib/news-forecast-sources';
export const dynamic='force-dynamic';
export const runtime='nodejs';
let cache:{fetchedAt:number;estimates:ReturnType<typeof parseClevelandInflation>}|null=null;
let pending:Promise<void>|null=null;
let retryAfter=0;
async function fetchEstimates(){
 const res=await fetch(FORECAST_SOURCES.inflation.url,{signal:AbortSignal.timeout(7000),cache:'no-store',headers:{'User-Agent':'Qannas-Economic-Research/1.0'}});
 if(!res.ok)throw Error('source unavailable');
 const html=await res.text(),fetchedAt=Date.now(),estimates=parseClevelandInflation(html,fetchedAt);
 if(!estimates.length)throw Error('unrecognized source table');
 cache={fetchedAt,estimates};
}
export async function GET(){
 const now=Date.now();
 let status='available';
 if((!cache||now-cache.fetchedAt>15*60000)&&now>=retryAfter){
  try{if(!pending)pending=fetchEstimates().finally(()=>{pending=null;});await pending;}catch{retryAfter=Date.now()+60000;status=cache?'stale':'saved_snapshot';}
 }
 if(!cache)status='saved_snapshot';else if(now-cache.fetchedAt>15*60000&&now<retryAfter)status='stale';
 return Response.json({status,checkedAt:Date.now(),fetchedAt:cache?.fetchedAt??CLEVELAND_REFERENCE_FETCHED_AT,estimates:cache?.estimates??CLEVELAND_DATED_REFERENCE,sources:FORECAST_SOURCES,tradeAuthorized:false},{headers:{'Cache-Control':'no-store'}});
}
