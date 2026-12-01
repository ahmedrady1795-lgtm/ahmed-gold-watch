import {GOLD_COT_URL,GOLD_COT_CODE,parseGoldCot,globalGoldContext,type CotSnapshot} from '../../../lib/global-gold-flow';
export const dynamic='force-dynamic';
export const runtime='nodejs';
let last:CotSnapshot=null,received:number|null=null,attempt=0,pending:Promise<void>|null=null;
async function refresh(){
 const now=Date.now();
 if(pending)return pending;
 if(attempt&&now-attempt<(last?6*3600000:15*60000))return;
 attempt=now;
 const url=new URL(GOLD_COT_URL);
 url.searchParams.set('$where',"cftc_contract_market_code='"+GOLD_COT_CODE+"'");
 url.searchParams.set('$select','cftc_contract_market_code,market_and_exchange_names,report_date_as_yyyy_mm_dd,open_interest_all,m_money_positions_long_all,m_money_positions_short_all');
 url.searchParams.set('$order','report_date_as_yyyy_mm_dd DESC');
 url.searchParams.set('$limit','16');
 pending=(async()=>{
  try{
   const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
   if(!r.ok)throw Error('CFTC HTTP '+r.status);
   const raw=await r.json(),at=Date.now(),data=parseGoldCot(raw,at);
   if(!data)throw Error('CFTC invalid gold report');
   if(last&&data.latest.at<last.latest.at)throw Error('CFTC report rolled back');
   last=data;received=at;
   console.info('[GLOBAL-GOLD-COT]',JSON.stringify({date:data.latest.date,net:data.latest.net,netChange:data.netChange}));
  }catch(e){console.warn('[GLOBAL-GOLD-COT]',e instanceof Error?e.message:'unavailable');}
 })().finally(()=>{pending=null;});
 return pending;
}
export async function GET(){
 await refresh();
 return Response.json(globalGoldContext(last,Date.now(),received),{headers:{'Cache-Control':'no-store'}});
}
