import {getQuoteData} from './market-hub';
import {goldMarketSession} from './gold-market-session';
import {emptyCrossTickShadow,observeCrossTick,summarizeCrossTick,type CrossTickShadowState} from './cross-asset-tick-shadow';
import {acceptGoldPulse,type GoldPulse} from './gold-tick-quality';
import {ingestLiveCandle,completedLiveCandles,type LiveBars} from './live-candles';
type Asset='BTC'|'GOLD';
type Side='BUY'|'SELL'|'WAIT';
type Tick={at:number;price:number;bid:number|null;ask:number|null;bidQty:number|null;askQty:number|null;source:string;live?:boolean};
type State={started:boolean;ticks:Record<Asset,Tick[]>;sockets:any[];btcBars?:LiveBars;crossResearch?:CrossTickShadowState};

declare global {
  // eslint-disable-next-line no-var
  var __predatorTickBrain: State | undefined;
}
const cap=(n:number,a=0,b=92)=>Math.max(a,Math.min(b,n));
function state():State{
  if(!globalThis.__predatorTickBrain)globalThis.__predatorTickBrain={started:false,ticks:{BTC:[],GOLD:[]},sockets:[]};
  return globalThis.__predatorTickBrain;
}
const MAX_TICK_AGE_MS=10000;
const MAX_RECONNECT_MS=60000,INITIAL_RECONNECT_MS=1800;
const positive=(v:unknown)=>{
  if(typeof v!=='number'&&typeof v!=='string')return null;
  const n=Number(v);return Number.isFinite(n)&&n>0?n:null;
};
// Exchange time is mandatory. HTTP/socket receipt cannot revive a stale
// market tick or create another independent market observation.
export function parseCoinbaseTicker(j:any,now:number):Tick|null{
  if(j?.type!=='ticker'||j?.product_id!=='BTC-USD'||!Number.isFinite(now)||
    typeof j.time!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(j.time))return null;
  const at=Date.parse(j.time),price=positive(j.price);
  if(price==null||!Number.isFinite(at)||at>now||now-at>MAX_TICK_AGE_MS)return null;
  const b=positive(j.best_bid),a=positive(j.best_ask),coherent=b!=null&&a!=null&&b<=a;
  return {at,price,bid:coherent?b:null,ask:coherent?a:null,bidQty:null,askQty:null,source:'Coinbase server WebSocket',live:true};
}
function push(asset:Asset,t:Tick,now=Date.now()){
  const s=state(),last=s.ticks[asset].at(-1);
  if(!Number.isFinite(now)||!Number.isFinite(t.at)||!Number.isFinite(t.price)||
    t.price<=0||t.at>now||now-t.at>MAX_TICK_AGE_MS||
    last&&t.at<=last.at)return false;
  // Never combine the price discontinuity of two different feeds into
  // one velocity. A fresh source requires its own warm-up.
  const prior=last&&last.source!==t.source?[]:s.ticks[asset];
  if(asset==='BTC'){
    const live=s.btcBars||={lastAt:0,bars:[]};
    ingestLiveCandle(live,t.at,t.price);
  }
  const cut=t.at-30000,arr=prior.filter(x=>x.at>=cut);arr.push(t);s.ticks[asset]=arr.slice(-240);
  return true;
}
function connect(url:string,onOpen:(ws:any)=>void,onData:(j:any)=>boolean){
  const WS=(globalThis as any).WebSocket;if(!WS)return;
  let current:any=null,retry:any=null,backoff=INITIAL_RECONNECT_MS;
  const schedule=()=>{
    if(retry!=null)return;
    retry=setTimeout(()=>{retry=null;open();},backoff);
    (retry as any).unref?.();backoff=Math.min(MAX_RECONNECT_MS,backoff*2);
  };
  const open=()=>{
    if(current)return;
    let ws:any;try{ws=new WS(url);}catch{schedule();return;}
    current=ws;state().sockets.push(ws);
    const failed=()=>{
      if(current!==ws)return;
      current=null;state().sockets=state().sockets.filter(x=>x!==ws);
      try{ws.close();}catch{}schedule();
    };
    ws.onopen=()=>{if(current===ws)try{onOpen(ws);}catch{failed();}};
    ws.onmessage=(e:any)=>{
      if(current!==ws)return;
      try{
        if(onData(JSON.parse(typeof e.data==='string'?e.data:String(e.data))))backoff=INITIAL_RECONNECT_MS;
      }catch{}
    };
    ws.onerror=failed;ws.onclose=failed;
  };
  open();
}
export function startServerTickBrain(){
  const s=state();if(s.started)return;s.started=true;
  connect('wss://ws-feed.exchange.coinbase.com',
    ws=>ws.send(JSON.stringify({type:'subscribe',product_ids:['BTC-USD'],channels:['ticker']})),
    j=>{const now=Date.now(),tick=parseCoinbaseTicker(j,now);return tick?push('BTC',tick,now):false;}
  );
  let goldBusy=false,lastGoldPulse:GoldPulse|null=null,goldWasOpen=false;
  const pollGold=async()=>{
    const at=Date.now(),open=goldMarketSession(at).open;
    if(!open){
      // Standard gold reference session is closed. Avoid needless polling
      // on the free tier; the ordinary quote/chart API can still show last
      // reference prices. Old live velocity is not valid after reopening.
      const s=state();s.ticks.GOLD=[];lastGoldPulse=null;
      if(goldWasOpen&&s.crossResearch)observeCrossTick(s.crossResearch,at,null,null,false);
      goldWasOpen=false;return;
    }
    goldWasOpen=true;
    if(goldBusy)return;goldBusy=true;
    try{
      const q=await getQuoteData({forceExternal:true}),observedAt=Date.now();
      if(!goldMarketSession(observedAt).open)return;
      const pulse=acceptGoldPulse(q,observedAt,lastGoldPulse);
      // A provider quote fetched now may describe an older market tick.
      // Never relabel delayed observations with HTTP receipt time or accept
      // a later-revised, same-timestamp quote as a second independent pulse.
      if(!pulse||lastGoldPulse&&pulse.sourceTime<=lastGoldPulse.sourceTime)return;
      const accepted=push('GOLD',{
        at:pulse.sourceTime,price:pulse.price,
        bid:pulse.bid,ask:pulse.ask,bidQty:null,askQty:null,
        source:String(q?.source||'Gold external quote')+' timestamp-verified server pulse',live:q?.status==='live'
      },observedAt);
      if(accepted){
        lastGoldPulse=pulse;
        // Use only the pair already received by this process. No new request,
        // polling timer, DXY proxy or trade decision originates here.
        const s=state(),research=s.crossResearch||=emptyCrossTickShadow();
        observeCrossTick(research,observedAt,s.ticks.GOLD.at(-1),
          s.ticks.BTC.at(-1),goldMarketSession(observedAt).open);
      }
    }catch{}finally{goldBusy=false;}
  };
  void pollGold();
  const goldTimer=setInterval(()=>{void pollGold();},1500);
  (goldTimer as any).unref?.();
}
function older(arr:Tick[],at:number,ms:number){
  const target=at-ms;
  for(let i=arr.length-1;i>=0;i--)if(arr[i].at<=target)
    return target-arr[i].at<=2500?arr[i]:null;
  return null;
}
function vel(latest:Tick,old:Tick|null){return old&&old.price>0?(latest.price-old.price)/old.price*10000:0;}
export function getCoinbaseServerQuote(now=Date.now()){
  const tick=state().ticks.BTC.at(-1);
  if(!tick||!Number.isFinite(now)||now-tick.at>MAX_TICK_AGE_MS||tick.at>now)return null;
  return {price:tick.price,at:tick.at,bid:tick.bid,ask:tick.ask,source:tick.source};
}
export function getCoinbaseClosedCandles(now=Date.now()){
  const live=state().btcBars;
  return live?completedLiveCandles(live,now):[];
}
export function getServerTickSignal(asset:Asset,now=Date.now()){
  if(!Number.isFinite(now)||asset==='GOLD'&&!goldMarketSession(now).open)return null;
  const arr=state().ticks[asset].filter(x=>x.at<=now&&now-x.at<=(asset==='GOLD'?24000:18000)),latest=arr.at(-1);
  const minSamples=asset==='GOLD'?3:5,maxAgeMs=asset==='GOLD'?6500:4500;
  if(!latest||arr.length<minSamples||now-latest.at>maxAgeMs)return null;
  // A missing time window is unknown, not the oldest available tick.
  // Compute elapsed market time from the latest event rather than receipt time.
  const o1=older(arr,latest.at,1000),o3=older(arr,latest.at,3000),o8=older(arr,latest.at,8000);
  if(!o1||!o3||!o8)return null;
  const v1=vel(latest,o1),v3=vel(latest,o3),v8=vel(latest,o8),acc=v1-v3/3;
  let up=0,down=0;for(let i=1;i<arr.length;i++){if(arr[i].price>arr[i-1].price)up++;else if(arr[i].price<arr[i-1].price)down++;}
  const persistence=Math.round(Math.max(up,down)/Math.max(1,up+down)*100);
  const q=latest.bidQty!=null&&latest.askQty!=null&&latest.bidQty+latest.askQty>0?(latest.bidQty-latest.askQty)/(latest.bidQty+latest.askQty)*100:0;
  const sign=v3>0?1:v3<0?-1:0,raw=cap(v3*8,-34,34)+cap(acc*10,-24,24)+sign*Math.max(0,persistence-50)*.45+cap(q*.18,-14,14);
  const side:Side=raw>=8?'BUY':raw<=-8?'SELL':'WAIT',score=Math.round(cap(43+Math.abs(raw),0,90)),confidence=Math.round(cap(28+Math.abs(raw)*.72+Math.min(20,arr.length*.8),0,86));
  let stage='WARMING';if(side!=='WAIT'&&Math.abs(v1)>=1.1&&Math.abs(acc)>=.3&&persistence>=62)stage='IGNITION';else if(side!=='WAIT'&&Math.abs(v3)>=1.25&&persistence>=60)stage='WAVE_FORMING';else if(side!=='WAIT'&&Math.abs(v3)<=1.05&&Math.abs(acc)>=.16&&persistence>=58)stage='PRE_TRIGGER';
  return {ok:true,side,stage,score,confidence,at:latest.at,velocity1s:Number(v1.toFixed(3)),velocity3s:Number(v3.toFixed(3)),velocity8s:Number(v8.toFixed(3)),acceleration:Number(acc.toFixed(3)),persistence,bboImbalance:Number(q.toFixed(1)),samples:arr.length,source:latest.source};
}

export function getCrossTickResearch(now=Date.now()){
  return summarizeCrossTick(state().crossResearch??emptyCrossTickShadow(),now,goldMarketSession(now).open);
}
