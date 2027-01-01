'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import AICommandCenter from '../components/AICommandCenter';
import ReferencePriceStrip from '../components/ReferencePriceStrip';
import {goldMarketSession} from '../lib/gold-market-session';
import {parseKrakenTradeUpdate,recordBtcReference,selectBtcReference,type BtcReferences,type ReferencePrice} from '../lib/reference-price';
import NewsCommandCenter from '../components/NewsCommandCenter';
import {acceptGoldStreamPacket,sourceTimestamp,validSourceTime} from '../lib/client-market-freshness';
import {reconcileBtcChartProvider,type BtcProviderGate} from '../lib/btc-chart-source-guard';
import {shouldApplyGoldQuote} from '../lib/gold-feed-order';
import {chartRefreshDelay} from '../lib/chart-refresh';
import {CHART_LAST_GOOD_KEY,prepareChartHistorySave,restoreChartHistory,retainChartDuringOutage} from '../lib/chart-last-good';
import {acceptBtcQuote,btcQuoteMatchesChart,type ObservedBtcQuote} from '../lib/btc-quote-coherence';

const fmt=(v:any,d=2)=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))
  ?Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})
  :'—';

export default function Home(){
  const [assetView,setAssetView]=useState<'ALL'|'GOLD'|'BTC'>('ALL');
  const [aiData,setAiData]=useState<any>(null);
  const [chartData,setChartData]=useState<any>(null);
  const [aiError,setAiError]=useState('');
  const [busy,setBusy]=useState(false);
  const [btc,setBtc]=useState<number|null>(null);
  const [btcSource,setBtcSource]=useState('Coinbase');
  const [btcAt,setBtcAt]=useState(0);
  const [btcReferences,setBtcReferences]=useState<BtcReferences>({});
  const btcReferencesRef=useRef<BtcReferences>({});
  const btcReferenceUiAt=useRef<Record<string,number>>({});
  const krakenWsAt=useRef(0);
  const [goldTick,setGoldTick]=useState<any>(null);
  const goldTickRef=useRef<any>(null);
  const [aiLastOkAt,setAiLastOkAt]=useState(0);
  const [now,setNow]=useState(Date.now());

  const aiInFlight=useRef(false);
  const aiReady=useRef(false);
  const aiFailureCount=useRef(0);
  const aiEtag=useRef('');
  const btcUiAt=useRef(0);
  const btcObserved=useRef<ObservedBtcQuote|null>(null);
  const goldUiAt=useRef(0);
  const chartDataRef=useRef<any>(null);
  const btcChartProviderGate=useRef<BtcProviderGate|null>(null);
  const registerReference=(q:ReferencePrice,receivedAt:number)=>{
    if(document.visibilityState!=='visible')return;
    const prev=btcReferencesRef.current,next=recordBtcReference(prev,q,receivedAt);
    if(next===prev)return;
    // Cap render updates to four per second per source. Never refresh an old
    // trade with its receipt clock, and keep price/time as one object.
    if(receivedAt-(btcReferenceUiAt.current[q.source]||0)<250)return;
    btcReferenceUiAt.current[q.source]=receivedAt;
    btcReferencesRef.current=next;setBtcReferences(next);
  };

  const loadAi=async(manual=false)=>{
    if(aiInFlight.current)return;
    aiInFlight.current=true;
    if(manual)setBusy(true);
    try{
      // Normal UI refreshes are read-only and never start the expensive analysis.
      // A manual refresh is the only browser action allowed to request a heavy cycle.
      const endpoint=manual
        ?'/api/ai-analysis?worker=1&manual=1&_='+Date.now()
        :'/api/ai-snapshot?_='+Date.now();
      const headers:Record<string,string>={};
      if(!manual)headers['X-Qannas-Viewer']='1';
      if(!manual&&aiEtag.current)headers['If-None-Match']=aiEtag.current;
      const r=await fetch(endpoint,{cache:'no-store',headers,signal:AbortSignal.timeout(manual?12000:4500)});
      // An unchanged generation is NOT a stalled AI or an error.
      // Skip decoding and rendering the same large JSON on every poll.
      if(!manual&&r.status===304){
        setAiLastOkAt(Date.now());
        aiFailureCount.current=0;
        return;
      }
      const j=await r.json().catch(()=>null);
      if(r.status===503&&j?.warming){
        aiFailureCount.current+=1;
        if(j.stale){
          // Keep the last chart as historical context, never as live advice.
          setAiLastOkAt(0);
          setAiError('التحليل الآلي متأخر عن السوق؛ جارٍ استعادة النواة. الأسعار الحية مستقلة.');
        }else if(!aiReady.current&&aiFailureCount.current>=10){
          setAiError('محرك التحليل لم ينتج قراءة حديثة بعد. جارٍ التحقق من المصادر.');
        }
        return;
      }
      if(!r.ok||!j?.ok)throw new Error(j?.message||'تعذر قراءة محرك AI');
      const responseEtag=r.headers.get('ETag');
      if(!manual&&responseEtag)aiEtag.current=responseEtag;
      setAiData(j);
      setAiLastOkAt(Date.now());
      aiReady.current=true;
      aiFailureCount.current=0;
      setAiError('');
      setNow(Date.now());
    }catch(e){
      aiFailureCount.current+=1;
      if(!aiReady.current&&aiFailureCount.current>=4)setAiError(e instanceof Error?e.message:'تعذر قراءة محرك AI');
    }finally{
      aiInFlight.current=false;
      if(manual)setBusy(false);
    }
  };

  // Restore only real, previously closed candles in historical REVIEW mode.
  // The restored cache does not grant a quote, BUY/SELL, or a new audit result.
  useEffect(()=>{
    try{
      const recovered=restoreChartHistory(window.localStorage.getItem(CHART_LAST_GOOD_KEY),Date.now());
      if(recovered&&!chartDataRef.current){
        chartDataRef.current=recovered;
        setChartData(recovered);
      }
    }catch{/* Private browsing/storage limits: fresh HTTP remains primary. */}
  },[]);

  useEffect(()=>{
    let closed=false,loading=false,timer:ReturnType<typeof setTimeout>|undefined;
    const refreshChart=async()=>{
      if(loading||document.visibilityState!=='visible')return;
      loading=true;
      try{
        const r=await fetch('/api/chart-history',{cache:'no-store',signal:AbortSignal.timeout(18000)});
        const j=await r.json().catch(()=>null);
        if(!closed){
          const checked=Date.now(),prior=chartDataRef.current;
          const guarded=r.ok&&j?.ok?reconcileBtcChartProvider(prior?.bitcoin??null,
            j.bitcoin??null,btcChartProviderGate.current,checked):null;
          if(guarded)btcChartProviderGate.current=guarded.gate;
          const source={gold:r.ok&&j?.ok?j.gold:null,
            bitcoin:guarded?.chart??null,ok:Boolean(r.ok&&j?.ok)};
          // An HTTP 200 for BTC can still carry GOLD with zero candles.
          // NEVER overwrite the last valid XAU bars with that empty payload.
          const recovered=retainChartDuringOutage(prior,source,checked);
          if(recovered){
            const anyFresh=Boolean((recovered.gold&&!recovered.gold.historicalOnly)||
              (recovered.bitcoin&&!recovered.bitcoin.historicalOnly));
            const next={...recovered,checkedAt:anyFresh?Number(j?.checkedAt||checked):
                Number(prior?.checkedAt||recovered.checkedAt),
              structuralAudit:recovered.gold&&!recovered.gold.historicalOnly&&
                recovered.bitcoin&&!recovered.bitcoin.historicalOnly?j?.structuralAudit:null};
            chartDataRef.current=next;
            setNow(checked);setChartData(next);
            if(anyFresh)try{
              const serialized=prepareChartHistorySave(next,checked);
              if(serialized)window.localStorage.setItem(CHART_LAST_GOOD_KEY,serialized);
            }catch{/* No persistence available; keep visible in-memory bars. */}
          }
        }
      }catch{/* Keep the last observed candles; never manufacture new ones. */}
      finally{
        loading=false;
        if(!closed&&document.visibilityState==='visible')
          timer=setTimeout(()=>{void refreshChart();},chartRefreshDelay(chartDataRef.current,Date.now()));
      }
    };
    const resume=()=>{
      clearTimeout(timer);
      if(document.visibilityState==='visible')void refreshChart();
    };
    document.addEventListener('visibilitychange',resume);
    void refreshChart();
    return()=>{closed=true;clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
  },[]);

  useEffect(()=>{
    void loadAi();
    // Efficient conditional GET: a 304 has no JSON body and no expensive AI
    // computation. Faster polling reduces the UI delay after a NEW server
    // generation, without starting heavy analysis cycles.
    const aiTimer=setInterval(()=>{if(document.visibilityState==='visible')void loadAi();},10000);
    const clock=setInterval(()=>setNow(Date.now()),1000);
    return()=>{clearInterval(aiTimer);clearInterval(clock);};
  },[]);

  useEffect(()=>{
    let closed=false,inFlight=false,ws:WebSocket|null=null,reconnect:ReturnType<typeof setTimeout>|undefined,lastWsTick=0;
    const loadBtc=async()=>{
      if(closed||inFlight)return;
      inFlight=true;
      try{
      const wanted=/kraken/i.test(String(chartDataRef.current?.bitcoin?.candleSource||''))?'kraken':'coinbase';
      if((wanted==='coinbase'&&Date.now()-lastWsTick<4000)||(wanted==='kraken'&&Date.now()-krakenWsAt.current<4000))return;
      const r=await fetch('/api/btc?source='+wanted+'&ts='+Date.now(),{cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(4500)});
      const j=await r.json(),p=Number(j?.price),at=sourceTimestamp(j?.sourceTime)||0;
      // A provider may return a numeric Spot or last-good price WITHOUT
      // a valid trade timestamp. Keep its price for context, not a LIVE flag.
      const currentProvider=/kraken/i.test(String(chartDataRef.current?.bitcoin?.candleSource||''))?'kraken':'coinbase';
      if(currentProvider!==wanted)return;
      const receivedAt=Date.now();
      const quoteSource=String(j?.source||'BTC provider');
      if(!closed&&j?.status==='live'&&r.ok&&j?.ok)registerReference({price:p,at,source:quoteSource},receivedAt);
      const observed=j?.status==='live'&&r.ok&&j?.ok&&
        Number.isFinite(p)&&p>0?
        acceptBtcQuote({chartSource:chartDataRef.current?.bitcoin?.candleSource,
          quoteSource,at,now:receivedAt,previous:btcObserved.current}):null;
      // A delayed REST reply is context, not a replacement for the last
      // actually observed newer exchange tick. Its age will expire naturally.
      if(!closed&&observed&&(wanted==='kraken'||receivedAt-lastWsTick>4000)){
        btcObserved.current=observed;
        setBtc(p);setBtcAt(observed.at);setBtcSource(quoteSource);
      }
    }catch{}finally{inFlight=false;}};
    const connect=()=>{
      if(closed)return;
      ws=new WebSocket('wss://ws-feed.exchange.coinbase.com');
      ws.onopen=()=>{try{ws?.send(JSON.stringify({type:'subscribe',product_ids:['BTC-USD'],channels:['ticker','heartbeat']}));}catch{}};
      ws.onmessage=e=>{try{
        const x=JSON.parse(e.data);
        if(x?.type!=='ticker'||x?.product_id!=='BTC-USD')return;
        const p=Number(x.price),at=sourceTimestamp(x.time),bid=Number(x.best_bid),ask=Number(x.best_ask);
        if(!Number.isFinite(p)||p<=0||!validSourceTime(at,Date.now()))return;
        registerReference({price:p,at,source:'Coinbase WebSocket'},Date.now());
        // Only render LIVE from the same exchange as the M1 candle history.
        if(/kraken/i.test(String(chartDataRef.current?.bitcoin?.candleSource||'')))return;
        lastWsTick=Date.now();

        const receivedAt=Date.now();
        const observed=acceptBtcQuote({
          chartSource:chartDataRef.current?.bitcoin?.candleSource,
          quoteSource:'Coinbase WebSocket',at,now:receivedAt,
          previous:btcObserved.current
        });
        if(!closed&&observed&&document.visibilityState==='visible'&&
          receivedAt-btcUiAt.current>=250){
          btcObserved.current=observed;
          btcUiAt.current=receivedAt;
          setBtc(p);setBtcAt(observed.at);setBtcSource('Coinbase WebSocket');
        }
      }catch{}};
      ws.onerror=()=>ws?.close();
      ws.onclose=()=>{if(!closed)reconnect=setTimeout(connect,1500);};
    };
    connect();void loadBtc();
    // The quote is stale after 10s: a 15s REST interval made Kraken-backed
    // charts lose their live status on every cycle, even with healthy data.
    const restTimer=setInterval(()=>{if(document.visibilityState==='visible')void loadBtc();},5000);
    return()=>{closed=true;clearInterval(restTimer);clearTimeout(reconnect);ws?.close();};
  },[]);

  // Kraken-backed history previously had only the site's REST fallback.
  // Stream genuine BTC/USD trades directly while that chart venue is active.
  // Keep Coinbase on its independent reference lane and never mix OHLC venues.
  const krakenChart=!chartData?.bitcoin?.candleSource||/kraken/i.test(String(chartData.bitcoin.candleSource));
  useEffect(()=>{
    if(!krakenChart)return;
    let stopped=false,socket:WebSocket|null=null,retry:ReturnType<typeof setTimeout>|undefined,wait=1500;
    const connect=()=>{
      if(stopped)return;
      try{
        socket=new WebSocket('wss://ws.kraken.com/v2');
        socket.onopen=()=>socket?.send(JSON.stringify({method:'subscribe',params:{channel:'trade',symbol:['BTC/USD'],snapshot:false}}));
        socket.onmessage=event=>{
          try{
            const receivedAt=Date.now(),q=parseKrakenTradeUpdate(JSON.parse(event.data),receivedAt);
            if(stopped||!q)return;
            krakenWsAt.current=receivedAt;wait=1500;
            registerReference(q,receivedAt);
            const chartSource=chartDataRef.current?.bitcoin?.candleSource;
            if(!/kraken/i.test(String(chartSource||'')))return;
            const observed=acceptBtcQuote({chartSource,quoteSource:q.source,at:q.at,now:receivedAt,previous:btcObserved.current});
            if(observed&&document.visibilityState==='visible'&&receivedAt-btcUiAt.current>=250){
              btcObserved.current=observed;btcUiAt.current=receivedAt;
              setBtc(q.price);setBtcAt(observed.at);setBtcSource(q.source);
            }
          }catch{}
        };
        socket.onerror=()=>socket?.close();
        socket.onclose=()=>{if(!stopped){retry=setTimeout(connect,wait);wait=Math.min(30000,wait*2);}};
      }catch{if(!stopped){retry=setTimeout(connect,wait);wait=Math.min(30000,wait*2);}}
    };
    connect();
    return()=>{stopped=true;krakenWsAt.current=0;clearTimeout(retry);socket?.close();};
  },[krakenChart]);

  useEffect(()=>{
    let closed=false,inFlight=false,timer:ReturnType<typeof setTimeout>|undefined,nextDelay=1800;
    let stream:WebSocket|null=null,reconnect:ReturnType<typeof setTimeout>|undefined,lastStreamTick=0,subscribed=false;
    const wantsDeriv=()=>chartDataRef.current?.gold?.candleSource==='Deriv · XAUUSD';
    const applyGold=(tick:any)=>{
      if(wantsDeriv())return;
      const fresh=acceptGoldStreamPacket(tick,Date.now());
      if(!fresh)return;
      const {price,at,bid,ask}=fresh;
      const receivedAt=Date.now();
      const nextGoldTick={ok:true,price,bid,ask,sourceTime:at,receivedAt,ageMs:Math.max(0,receivedAt-at),status:'live',mode:'stream',source:'Biquote · MT5 XAUUSD WebSocket',brokerSymbol:'XAUUSD',degraded:false};
      if(!shouldApplyGoldQuote(nextGoldTick,goldTickRef.current,receivedAt,lastStreamTick))return;
      lastStreamTick=receivedAt;
      goldTickRef.current=nextGoldTick;
      if(!closed&&document.visibilityState==='visible'&&receivedAt-goldUiAt.current>=250){
        goldUiAt.current=receivedAt;setGoldTick(nextGoldTick);
      }
    };
    const connectStream=async()=>{
      if(closed)return;
      try{
        const nr=await fetch('https://biquote.io/hubs/tick/negotiate?negotiateVersion=1',{method:'POST',cache:'no-store'});
        const nj=await nr.json(),token=String(nj?.connectionToken||nj?.connectionId||'');
        if(!nr.ok||!token)throw new Error('Biquote negotiate failed');
        stream=new WebSocket('wss://biquote.io/hubs/tick?id='+encodeURIComponent(token));
        stream.onopen=()=>{subscribed=false;try{stream?.send(JSON.stringify({protocol:'json',version:1})+'\x1e');}catch{}};
        stream.onmessage=(event)=>{try{
          const frames=String(event.data||'').split('\x1e').filter(Boolean);
          for(const raw of frames){
            const msg=JSON.parse(raw);
            if(!subscribed&&msg&&Object.keys(msg).length===0){
              subscribed=true;
              stream?.send(JSON.stringify({type:1,invocationId:'gold-sub',target:'Subscribe',arguments:[['XAUUSD']]})+'\x1e');
              continue;
            }
            if(msg?.type===1&&msg?.target==='ReceiveTick'&&Array.isArray(msg?.arguments)){
              const tick=msg.arguments[0];
              if(String(tick?.symbol||'').toUpperCase()==='XAUUSD')applyGold(tick);
            }
          }
        }catch{}};
        stream.onerror=()=>{try{stream?.close();}catch{}};
        stream.onclose=()=>{if(!closed)reconnect=setTimeout(()=>{void connectStream();},1200);};
      }catch{if(!closed)reconnect=setTimeout(()=>{void connectStream();},1800);}
    };
    const loadGold=async()=>{
      const deriv=wantsDeriv();
      if(deriv)lastStreamTick=0;
      if(closed||inFlight||(!deriv&&Date.now()-lastStreamTick<3500))return;
      inFlight=true;
      try{
        const r=await fetch('/api/gold-tick?'+(deriv?'venue=deriv&':'')+'ts='+Date.now(),{cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(6500)});
        const j=await r.json();
        if(!r.ok||!j?.ok){nextDelay=3000;return;}
        if(deriv!==wantsDeriv()||(!deriv&&Date.now()-lastStreamTick<3500))return;
        const price=Number(j.price),bid=Number(j.bid),ask=Number(j.ask),at=sourceTimestamp(j.sourceTime);
        if(!Number.isFinite(price)||price<=0||at===null||at>Date.now()+2000){nextDelay=3000;return;}
        const mode=String(j.mode||'external');
        nextDelay=mode==='broker'?2500:mode==='external'?3000:4000;

        const nextGoldTick={
          ok:true,price,
          bid:Number.isFinite(bid)?bid:null,
          ask:Number.isFinite(ask)?ask:null,
          sourceTime:at,
          receivedAt:Number(j.receivedAt)||Date.now(),
          ageMs:Number(j.ageMs)||0,
          status:String(j.status||'unknown'),
          mode,
          source:String(j.source||'Gold source'),
          brokerSymbol:j.brokerSymbol||null,
          degraded:Boolean(j.degraded)
        };
        // REST can complete AFTER a WebSocket update. Never roll the displayed
        // market timestamp backwards: that produced a false temporary pause.
        if(!shouldApplyGoldQuote(nextGoldTick,goldTickRef.current,Date.now(),lastStreamTick))return;
        goldTickRef.current=nextGoldTick;
        if(!closed)setGoldTick(nextGoldTick);
      }catch{nextDelay=3000;}finally{inFlight=false;}
    };
    const loop=async()=>{
      if(closed)return;
      if(document.visibilityState==='visible')await loadGold();
      if(!closed)timer=setTimeout(loop,nextDelay);
    };
    void connectStream();
    void loop();
    return()=>{closed=true;if(timer)clearTimeout(timer);clearTimeout(reconnect);try{stream?.close();}catch{}};
  },[]);

  const aiGold=aiData?.gold?.livePulse;
  const aiBtc=aiData?.bitcoin?.livePulse;
  const goldPrice=goldTick?.price??aiGold?.price??aiData?.gold?.price??null;
  const goldAt=Number(goldTick?.sourceTime||aiGold?.sourceTime||0);
  const goldFresh=Boolean(goldTick?.ok&&Number(goldTick?.receivedAt||goldAt)&&now-Number(goldTick?.receivedAt||goldAt)<10000);
  const goldSourceFresh=validSourceTime(goldAt||null,now);
  const goldBrokerLive=Boolean(goldFresh&&goldSourceFresh&&goldTick?.mode==='broker'&&goldTick?.status==='live'&&!goldTick?.degraded);
  const goldStreamLive=Boolean(goldFresh&&goldSourceFresh&&goldTick?.mode==='stream'&&goldTick?.status==='live');
  const goldPulse=Boolean(goldFresh&&goldSourceFresh&&goldTick?.mode==='external'&&goldTick?.status==='live');
  const goldDelayed=Boolean(goldFresh&&goldTick?.mode==='external'&&goldTick?.status!=='live');
  const goldFallback=Boolean(goldFresh&&goldTick?.mode==='analysis_proxy');
  const goldLive=goldBrokerLive||goldStreamLive||goldPulse;
  const goldUsable=goldLive||goldDelayed||goldFallback;
  const goldBadge=goldBrokerLive?'LIVE EXNESS':goldStreamLive?'LIVE':goldPulse?'PULSE':goldDelayed?'DELAYED':goldFallback?'FALLBACK':'WAIT';
  // Snapshot age is not frozen at FETCH time: age keeps growing every tick.
  // A 304 means unchanged analysis, not a new market forecast.
  const aiSnapshotAt=Number(aiData?.snapshot?.servedAt||0)-Number(aiData?.snapshot?.ageMs||0);
  const aiProducedAt=Number(aiData?.checkedAt)||aiSnapshotAt;
  const snapshotAge=aiProducedAt>0?Math.max(0,now-aiProducedAt):Infinity;
  const aiActive=Boolean(aiData?.ok&&aiLastOkAt&&now-aiLastOkAt<10000&&snapshotAge<20000);
  // A stale WS/REST value must not hide a *newer* genuine server quote.
  // Always pair a quote's price with the timestamp of THAT SAME source.
  const aiBtcAt=sourceTimestamp(aiBtc?.sourceTime)||0;
  const btcChartSource=chartData?.bitcoin?.candleSource;
  const btcDirectFresh=btc!=null&&Number.isFinite(btc)&&btc>0&&
    btcQuoteMatchesChart(btcChartSource,btcSource)&&
    validSourceTime(btcAt||null,now,10000);
  const btcAiPrice=Number(aiBtc?.price);
  const btcAiFresh=Number.isFinite(btcAiPrice)&&btcAiPrice>0&&
    btcQuoteMatchesChart(btcChartSource,aiData?.bitcoin?.candleSource)&&
    validSourceTime(aiBtcAt||null,now,10000);
  const shownBtc=btcDirectFresh?btc:btcAiFresh?btcAiPrice:
    btc??(Number.isFinite(btcAiPrice)&&btcAiPrice>0?btcAiPrice:null);
  const shownBtcAt=btcDirectFresh?btcAt:btcAiFresh?aiBtcAt:
    btcAt||aiBtcAt;
  const btcLive=Boolean(btcDirectFresh||btcAiFresh);

  const chartBtcSource=btcDirectFresh?btcSource:String(aiData?.bitcoin?.candleSource||'unverified');
  const chartBtcQuote=useMemo(()=>btcLive&&shownBtc!=null
    ?{asset:'BTC',ok:true,price:shownBtc,sourceTime:shownBtcAt,source:btcDirectFresh?btcSource:String(aiData?.bitcoin?.candleSource||'unverified')}:null,
    [btcLive,shownBtc,shownBtcAt,chartBtcSource]);

  const btcReference=selectBtcReference(btcReferences,btcChartSource,now);
  const observedGoldAt=sourceTimestamp(goldTick?.sourceTime);
  const goldReference:ReferencePrice|null=goldTick?.ok&&typeof goldTick.price==='number'&&Number.isFinite(goldTick.price)&&goldTick.price>0&&observedGoldAt!=null&&observedGoldAt<=now+2000?
    {price:goldTick.price,at:observedGoldAt,source:String(goldTick.source||'Gold reference')}:null;
  const newsGold=chartData?.gold?.chartCandles?.length?chartData.gold:aiData?.gold;
  const newsBtc=chartData?.bitcoin?.chartCandles?.length?chartData.bitcoin:aiData?.bitcoin;
  return <main className="shell modern-workspace compact-sniper qannas-terminal">
    <a className="skip-link" href="#market-forecast">انتقل إلى خريطة الحركة</a>
    <header className="sniper-home-head">
      <div className="sniper-home-brand">
        <span className="sniper-home-emblem" aria-hidden="true">◎</span>
        <div><strong>القناص <span>QANNAS</span></strong>
          <small>MARKET INTELLIGENCE</small></div>
      </div>
      <nav className="sniper-solo-nav" aria-label="التنقل في القناص">
        <a href="/spot" className="workspace-scalp-link">Spot</a>
        <a href="/scalp" className="workspace-scalp-link">سكالب الثواني</a>
        <a href="/cross-research" className="workspace-scalp-link">فرق الحركة</a>
        <a href="/news-calendar" className="workspace-scalp-link">الأخبار</a>
        <a href="/system-health" className="workspace-scalp-link">حالة العقول</a>
        <a href="/brain-evidence" className="workspace-scalp-link">مختبر العقول</a>
      </nav>
      <div className="qannas-terminal-status">
        <span className="qannas-readonly-badge"><i aria-hidden="true"/> مراقبة فقط</span>
        <time suppressHydrationWarning dateTime={new Date(now).toISOString()}>
          <span dir="ltr" suppressHydrationWarning>{new Date(now).toLocaleTimeString('en-GB',{timeZone:'Asia/Dubai',hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span>
          <small>الإمارات</small>
        </time>
      </div>
    </header>
    <ReferencePriceStrip btc={btcReference} gold={goldReference} now={now} goldOpen={goldMarketSession(now).open} goldVerified={goldLive}/>
    <section className="content lite-content" aria-label="القناص الذكي">
      {/* Visible one-line news ticker with independently expandable details.
          A major scheduled US release must not hide behind nested drawers. */}
      <section id="market-news" className="sniper-home-news" aria-label="أخبار السوق">
        <NewsCommandCenter now={now}
           goldCandles={newsGold?.chartCandles??[]}
           goldM5={newsGold?.chartHigherFrames?.m5??[]}
           goldSource={String(newsGold?.candleSource??'')}
           goldProviderTransition={Boolean(newsGold?.providerTransition)}
           btcCandles={newsBtc?.chartCandles??[]}
           btcSource={String(newsBtc?.candleSource??'')}
           btcProviderTransition={Boolean(newsBtc?.providerTransition)}/>
      </section>
      <AICommandCenter assetView="ALL" data={aiData} chartData={chartData} error={aiError} now={now} goldLive={(chartData?.gold?.candleSource==='Deriv · XAUUSD')===(goldTick?.source==='Deriv · XAUUSD')?goldTick:null}
        btcLive={chartBtcQuote}/>
    </section>
  </main>;
}
