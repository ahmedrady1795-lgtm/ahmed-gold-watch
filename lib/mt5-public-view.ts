/** Public website APIs may expose quote/reference freshness, NEVER the
 * private broker account object, untrusted diagnostics, or execution details.
 * Do not spread an internal MT5 status into a public response. */
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const age=(v:unknown)=>finite(v)&&v>=0?v:null;
const price=(v:unknown)=>finite(v)&&v>0?v:null;
const stamp=(v:unknown)=>finite(v)&&Number.isSafeInteger(v)&&v>0?v:null;
const candleCount=(v:unknown)=>Array.isArray(v)?Math.min(500,v.length):0;
export function publicMt5BridgeView(value:unknown){
 const s=record(value),status=record(s.status),candles=record(status.candles);
 const symbol=typeof status.symbol==='string'&&/^(?:XAUUSD|BTCUSD)[a-z0-9._-]{0,12}$/i.test(status.symbol)?status.symbol:null;
 const bid=price(status.bid),ask=price(status.ask),coherent=bid!=null&&ask!=null&&bid<=ask;
 return {connected:s.connected===true,fresh:s.fresh===true,candlesFresh:s.candlesFresh===true,
  tickAgeMs:age(s.tickAgeMs),bridgeAgeMs:age(s.bridgeAgeMs),candlesAgeMs:age(s.candlesAgeMs),
  status:s.status&&symbol?{symbol,tickTimeMs:stamp(status.tickTimeMs),bid:coherent?bid:null,ask:coherent?ask:null,
   mode:status.mode==='live'?'live':status.mode==='dry-run'?'dry-run':'unknown',
   bridgeLatencyMs:age(status.bridgeLatencyMs),candleCounts:status.candles?{
    m1:candleCount(candles.c1),m5:candleCount(candles.c5),m15:candleCount(candles.c15),h1:candleCount(candles.c60)}:null}:null};
}
