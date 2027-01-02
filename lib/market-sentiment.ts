import type {SentimentReading} from './sniper-market-context';
export function parseSentiment(asset:'GOLD'|'BTC',raw:unknown,now:number):SentimentReading{
 const result:SentimentReading={asset,kind:asset==='GOLD'?'VIX_DAILY':'CRYPTO_FEAR_GREED',
  value:null,asOf:null,source:asset==='GOLD'?'Cboe VIX daily close':'Alternative.me',available:false};
 const history=new Map<number,number>();
 if(asset==='GOLD'&&typeof raw==='string'){
  for(const row of raw.trim().split(/\r?\n/).slice(1)){
   const [date,,,,close]=row.split(',');
   if(!/^\d{2}\/\d{2}\/\d{4}$/.test(date||''))continue;
   const [m,d,y]=date.split('/').map(Number);
   // Conservative availability time; show the actual US session DATE.
   const at=Date.UTC(y,m-1,d,22),value=Number(close);
   if(now-at>21*86400000||at>now||!close?.trim()||!Number.isFinite(value)||value<=0||value>100)continue;
   const day=new Date(at);
   if(day.getUTCMonth()!==m-1||day.getUTCDate()!==d)continue;
   history.set(at,value);
   if(now-at<=4*86400000&&at>(result.asOf??0))Object.assign(result,{value,asOf:at,available:true});
  }
 }else if(asset==='BTC'){
  const items=(raw as any)?.data;
  if(Array.isArray(items))for(const [i,item] of items.slice(0,7).entries()){
   const value=Number(item?.value),at=Number(item?.timestamp)*1000;
   if(!['string','number'].includes(typeof item?.value)||!String(item.value).trim()||!Number.isFinite(value)||
      value<0||value>100||!Number.isSafeInteger(at)||at<=0||at>now||now-at>10*86400000)continue;
   // Only the provider's current record can qualify, never a fallback day.
   if(i===0&&now-at<=36*3600000){
    Object.assign(result,{value,asOf:at,available:true});
    if(typeof item.value_classification==='string')result.classification=item.value_classification;
   }
   if(!history.has(at))history.set(at,value);
  }
 }
 if(result.available)result.history=[...history].filter(([at])=>at<=result.asOf!)
  .sort(([a],[b])=>a-b).slice(-7).map(([at,value])=>({at,value}));
 return result;
}
const cache=new Map<string,{at:number;value:SentimentReading}>();
const pending=new Map<string,Promise<SentimentReading>>();
export async function getMarketSentiment(asset:'GOLD'|'BTC'):Promise<SentimentReading>{
 const now=Date.now(),old=cache.get(asset);
 if(old&&now-old.at<(old.value.available?15*60000:60000))return old.value;
 const existing=pending.get(asset);if(existing)return existing;
 const job=(async()=>{
  let value=parseSentiment(asset,null,now);
  try{
   const url=asset==='GOLD'?'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv':
    'https://api.alternative.me/fng/?limit=7';
   const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(4500)});
   if(r.ok)value=parseSentiment(asset,asset==='GOLD'?await r.text():await r.json(),Date.now());
  }catch{/* Unknown stays unknown. Price analysis remains available. */}
  cache.set(asset,{at:Date.now(),value});return value;
 })().finally(()=>pending.delete(asset));
 pending.set(asset,job);return job;
}
