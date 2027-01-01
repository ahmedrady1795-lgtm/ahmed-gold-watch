/** Independent GOLD perpetual candidates. Native quantity ratios only;
 * no order placement and no vote in the established gold meter until audited. */
export type ExtraGoldVenue='Gate XAU'|'Bitget XAU';
export type ExtraGoldSample={source:ExtraGoldVenue;at:number;count:number;buyPct:number;sellPct:number;spanSeconds:number};
export function parseExtraGoldTape(source:ExtraGoldVenue,raw:unknown,now:number):ExtraGoldSample|null{
 const p=raw as any,gate=source==='Gate XAU';
 const rows=gate?p:p?.code==='00000'?p.data:null;
 if(!Array.isArray(rows))return null;
 const seen=new Map<string,{at:number;qty:number;buy:boolean;price:number}>(),conflicts=new Set<string>();
 for(const r of rows){
   if(!r||(gate?r.contract!=='XAU_USDT'||r.is_internal===true:r.symbol!=='XAUUSDT'||r.isRPI==='yes'))continue;
   const rawId=gate?r.id:r.tradeId;
   if(!(typeof rawId==='string'&&/^\d+$/.test(rawId)||typeof rawId==='number'&&Number.isSafeInteger(rawId)&&rawId>0))continue;
   const id=String(rawId);
   const rawAt=gate?r.create_time_ms:r.ts;
   if(rawAt==null||rawAt==='')continue;
   const at=Math.floor(Number(rawAt)),size=Number(r.size),price=Number(r.price);
   if(!Number.isSafeInteger(at)||at<=0||at>now||now-at>30000||!Number.isFinite(size)||size===0||!Number.isFinite(price)||price<=0||
      (!gate&&(size<=0||(r.side!=='buy'&&r.side!=='sell')))||conflicts.has(id))continue;
   const next={at,qty:Math.abs(size),buy:gate?size>0:r.side==='buy',price},old=seen.get(id);
   if(old){if(old.at!==next.at||old.qty!==next.qty||old.buy!==next.buy||old.price!==next.price){seen.delete(id);conflicts.add(id);}continue;}
   seen.set(id,next);
 }
 const v=[...seen.values()];
 if(v.length<3)return null;
 const at=Math.max(...v.map(r=>r.at)),first=Math.min(...v.map(r=>r.at));
 if(now-at>10000)return null;
 const buy=v.reduce((s,r)=>s+(r.buy?r.qty:0),0),total=v.reduce((s,r)=>s+r.qty,0);
 if(!Number.isFinite(total)||total<=0)return null;
 const buyPct=Math.round(100*buy/total);
 return {source,at,count:v.length,buyPct,sellPct:100-buyPct,spanSeconds:(at-first)/1000};
}
export type ExtraGoldReading={source:ExtraGoldVenue;status:'LIVE'|'STALE'|'UNAVAILABLE';sample:ExtraGoldSample|null;error:string|null;executionWeight:0;retryInSeconds?:number};
type Slot={source:ExtraGoldVenue;url:string;sample:ExtraGoldSample|null;pending:boolean;next:number;error:string|null;failures:number;empty:number};
const slots:Slot[]=[
 {source:'Gate XAU',url:'https://api.gateio.ws/api/v4/futures/usdt/trades?contract=XAU_USDT&limit=100',sample:null,pending:false,next:0,error:null,failures:0,empty:0},
 {source:'Bitget XAU',url:'https://api.bitget.com/api/v2/mix/market/fills?symbol=XAUUSDT&productType=USDT-FUTURES&limit=100',sample:null,pending:false,next:0,error:null,failures:0,empty:0}
];
export function extraGoldReading(source:ExtraGoldVenue,sample:ExtraGoldSample|null,error:string|null,now:number,next=now):ExtraGoldReading{
 const valid=sample&&sample.source===source&&Number.isSafeInteger(sample.at)&&sample.at>0&&sample.at<=now?sample:null;
 const live=valid&&now-valid.at<=10000;
 return {source,status:live?'LIVE':valid?'STALE':'UNAVAILABLE',sample:valid,
   error:sample&&!valid?'INVALID_SAMPLE':error,executionWeight:0,retryInSeconds:Math.max(0,Math.ceil((next-now)/1000))};
}
// Separate an empty but valid tape from a transport failure. Both are
// research-only and never gain a trading vote. A valid empty tape recovers
// promptly on the next qualified sample, without hammering a quiet venue.
export function extraGoldRetryMs(source:ExtraGoldVenue,kind:'EMPTY'|'TRANSPORT'|'HTTP',count:number,retryAfter:string|null,now:number):number{
 const base=source==='Bitget XAU'?3000:5000;
 const step=Math.max(0,Math.min(5,Math.floor(count)-1));
 if(kind==='EMPTY')return Math.min(15000,base*2**step);
 if(kind==='TRANSPORT')return Math.min(60000,5000*2**step);
 const raw=(retryAfter??'').trim();
 const specified=/^\d+(?:\.\d+)?$/.test(raw)?Number(raw)*1000:Date.parse(raw)-now;
 return Math.max(60000,Number.isFinite(specified)?specified:0);
}
async function refresh(s:Slot,now:number){
 if(s.pending||now<s.next)return;
 s.pending=true;s.next=now+(s.source==='Bitget XAU'?3000:5000);
 try{
   const r=await fetch(s.url,{cache:'no-store',signal:AbortSignal.timeout(4500),headers:{Accept:'application/json','X-Gate-Size-Decimal':'1'}});
   if(!r.ok){
     s.failures++;s.empty=0;s.error='HTTP_'+r.status;
     const done=Date.now();
     s.next=done+extraGoldRetryMs(s.source,'HTTP',s.failures,r.headers.get('retry-after'),done);
     return;
   }
   const raw=await r.json(),done=Date.now();
   const validEnvelope=s.source==='Gate XAU'?Array.isArray(raw):raw?.code==='00000'&&Array.isArray(raw.data);
   if(!validEnvelope){s.failures++;s.empty=0;s.error='INVALID_RESPONSE';s.next=done+extraGoldRetryMs(s.source,'HTTP',s.failures,null,done);return;}
   const sample=parseExtraGoldTape(s.source,raw,done);
   if(sample&&(!s.sample||sample.at>=s.sample.at)){
     s.sample=sample;s.error=null;s.failures=0;s.empty=0;
     s.next=done+(s.source==='Bitget XAU'?3000:5000);
   }else{
     s.failures=0;s.empty++;s.error=sample?'OUT_OF_ORDER_SAMPLE':'NO_FRESH_QUALIFIED_TRADES';
     s.next=done+extraGoldRetryMs(s.source,'EMPTY',s.empty,null,done);
   }
 }catch(e){
   s.failures++;s.empty=0;s.error=e instanceof Error&&(e.name==='TimeoutError'||e.name==='AbortError')?'TRANSPORT_TIMEOUT':'TRANSPORT_FAILED';
   s.next=Date.now()+extraGoldRetryMs(s.source,'TRANSPORT',s.failures,null,Date.now());
 }finally{s.pending=false;}
}
// Candidate polling is independent: never block the working venue response.
let lastLog=0;
export function sampleExtraGoldVenues(now:number){
 for(const s of slots)void refresh(s,now);
 const rows=slots.map(s=>extraGoldReading(s.source,s.sample,s.error,now,s.next));
 if(now-lastLog>=30000){lastLog=now;console.info('[GOLD-EXTRA-VENUES]',JSON.stringify(rows));}
 return rows;
}