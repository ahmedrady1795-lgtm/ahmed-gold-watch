import {sourceTimestamp,validSourceTime} from './client-market-freshness.ts';
import {btcVenue,type BtcVenue} from './btc-quote-coherence.ts';

export type ReferencePrice={price:number;at:number;source:string};
export type BtcReferences=Partial<Record<BtcVenue,ReferencePrice>>;
export function parseKrakenTradeUpdate(message:unknown,now:number):ReferencePrice|null{
 const m=message as any;
 if(m?.channel!=='trade'||m?.type!=='update'||!Array.isArray(m.data))return null;
 let best:ReferencePrice|null=null;
 for(const t of m.data){
  if(t?.symbol!=='BTC/USD'||typeof t.price!=='number'||!Number.isFinite(t.price)||t.price<=0||
     typeof t.timestamp!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(t.timestamp))continue;
  const at=sourceTimestamp(t.timestamp);
  if(!validSourceTime(at,now))continue;
  if(!best||at>=best.at)best={price:t.price,at,source:'Kraken XBT/USD WebSocket'};
 }
 return best;
}
/** Independent display-only quotes. Do not mix these into foreign-source
 * candles or treat a live reference as a qualified trade. */
export function recordBtcReference(previous:BtcReferences,quote:ReferencePrice,now:number):BtcReferences{
 const venue=btcVenue(quote.source);
 if(!venue||!Number.isFinite(quote.price)||quote.price<=0||!validSourceTime(quote.at,now))return previous;
 const old=previous[venue];
 if(old&&quote.at<=old.at)return previous;
 return {...previous,[venue]:quote};
}
export function selectBtcReference(quotes:BtcReferences,chartSource:unknown,now:number):ReferencePrice|null{
 const preferred=btcVenue(chartSource);
 const q=preferred?quotes[preferred]:null;
 // Prefer the chart's venue only while it really is recent; otherwise
 // show the newer independent reference with its own source label.
 if(q&&validSourceTime(q.at,now,3000))return q;
 const all=Object.values(quotes).filter(v=>v&&Number.isFinite(v.price)&&v.price>0&&v.at<=now+2000);
 return all.sort((a,b)=>b.at-a.at)[0]??null;
}
