import {derivGoldQuote} from '../../../lib/deriv-gold';
import {getMarketData,getMt5BridgeStatus,getMt5FastSignal,getMt5GoldDomReading,getMt5GoldQuoteProfile,getQuoteData} from '../../../lib/market-hub';

export const dynamic='force-dynamic';

export async function GET(request:Request){
  if(new URL(request.url).searchParams.get('venue')==='deriv'){
    try{
      const quote=await derivGoldQuote();
      return Response.json({...quote,receivedAt:quote.fetchedAt,mode:'external',
        ageMs:Date.now()-Number(quote.sourceTime)},{headers:{'Cache-Control':'no-store'}});
    }catch{return Response.json({ok:false,status:'offline'},{status:503,headers:{'Cache-Control':'no-store'}});}
  }
  const now=Date.now(),bridge=getMt5BridgeStatus(now),fast=getMt5FastSignal(now),s=bridge.status;

  if(bridge.fresh&&s){
    const price=s.last&&s.last>0?s.last:(s.bid+s.ask)/2;
    return Response.json({
      ok:true,
      symbol:'XAU/USD',
      price,
      bid:s.bid,
      ask:s.ask,
      spread:s.ask-s.bid,
      sourceTime:s.tickTimeMs,
      receivedAt:s.receivedAt,
      ageMs:Math.max(0,now-s.receivedAt),
      status:'live',
      mode:'broker',
      source:'Exness/MT5',
      brokerSymbol:s.symbol,
      brokerDepth:getMt5GoldDomReading(now),
      quoteProfile:getMt5GoldQuoteProfile(now),
      fast
    },{headers:{
      'Cache-Control':'no-store, no-cache, must-revalidate',
      'X-Gold-Tick':'mt5'
    }});
  }

  try{
    const q=await getQuoteData({forceExternal:true});
    const observedAt=Date.now();
    const rawSourceTime=Number(q.sourceTime);
    const sourceTime=Number.isFinite(rawSourceTime)&&rawSourceTime>0?rawSourceTime:null;
    const ageMs=sourceTime===null?null:observedAt-sourceTime;
    const verified=ageMs!==null&&ageMs>=0&&ageMs<=10000&&q.status==='live';
    return Response.json({
      ok:true,
      symbol:'XAU/USD',
      price:q.price,
      bid:q.bid,
      ask:q.ask,
      spread:q.spread,
      sourceTime,
      providerSourceTime:q.sourceTime,
      receivedAt:q.fetchedAt,
      ageMs,
      status:verified?'live':q.status==='live'?'delayed':q.status,
      degraded:!verified,
      mode:'external',
      source:q.source,
      brokerSymbol:null,
      fast
    },{headers:{
      'Cache-Control':'no-store, no-cache, must-revalidate',
      'X-Gold-Tick':'external'
    }});
  }catch(e){
    try{
      const market=await getMarketData();
      const rows=Array.isArray(market?.c1)?market.c1:[];
      const last=rows.at(-1);
      const price=Number(last?.close),sourceTime=Number(last?.time);
      if(Number.isFinite(price)&&price>0&&Number.isFinite(sourceTime)&&sourceTime>0){
        const ageMs=Math.max(0,now-sourceTime);
        return Response.json({
          ok:true,
          symbol:'XAU/USD',
          price,
          bid:null,
          ask:null,
          spread:null,
          sourceTime,
          providerSourceTime:sourceTime,
          receivedAt:now,
          ageMs,
          status:ageMs<=120000?'delayed':'closed_or_stale',
          mode:'analysis_proxy',
          source:String(market?.priceSource||'Gold market history')+' · latest M1 close fallback',
          brokerSymbol:null,
          fast,
          degraded:true,
          message:'Broker/external spot quote unavailable; using latest analytical candle fallback.'
        },{headers:{
          'Cache-Control':'no-store, no-cache, must-revalidate',
          'X-Gold-Tick':'analysis-fallback'
        }});
      }
    }catch{}
    return Response.json({
      ok:false,
      status:'offline',
      checkedAt:now,
      message:e instanceof Error?e.message:'gold source unavailable'
    },{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
