/** Display-only pre/post event review. No trade authorization. */
import {classifyMacroNews,expectedMacroBackdrop} from './news-impact-outlook';
export type NewsReviewEvent={id?:string;name:string;time:number;actual?:string;forecast?:string;previous?:string;source?:string;exactTime?:boolean;scheduleSnapshot?:string};
type Capture={at:number;forecast:string;previous:string;source:string};
export type NewsEventObservation={eventTime:number;name:string;pre:Capture|null;actual:{at:number;value:string;source:string}|null};
export const eventReviewKey=(e:NewsReviewEvent)=>JSON.stringify([String(e.id||e.name),Number(e.time)]);
const txt=(v:unknown)=>String(v??'').trim();
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const M=60000;
function parse(v:unknown){
 const m=txt(v).replace(/,/g,'').match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([KMB%]?)$/i);
 if(!m)return null;const u=m[2].toUpperCase(),n=Number(m[1])*(u==='K'?1e3:u==='M'?1e6:u==='B'?1e9:1);
 return finite(n)?{n,percent:u==='%'}:null;
}
const numeric=(a:unknown,b:unknown)=>{const x=parse(a),y=parse(b);return x&&y&&x.percent===y.percent?{diff:x.n-y.n,unit:x.percent?'نقطة مئوية':'وحدة الرقم الاقتصادي'}:null;};
export function captureNewsObservation(e:NewsReviewEvent,previous:NewsEventObservation|null,observedAt:number,now:number,sourceReady:boolean):NewsEventObservation|null{
 if(!sourceReady||e.scheduleSnapshot||e.exactTime!==true||!txt(e.source)||!finite(e.time)||
   !finite(observedAt)||observedAt>now||now-observedAt>60000)return previous;
 if(previous&&(previous.eventTime!==e.time||previous.name!==e.name))return previous;
 const state=previous??{eventTime:e.time,name:e.name,pre:null,actual:null};
 if(observedAt<e.time){
  if(!txt(e.forecast)||txt(e.actual)||state.actual||state.pre&&observedAt<=state.pre.at)return state;
  return {...state,pre:{at:observedAt,forecast:txt(e.forecast),previous:txt(e.previous),source:txt(e.source)}};
 }
 if(!txt(e.actual)||!parse(e.actual)||state.actual)return state;
 return {...state,actual:{at:observedAt,value:txt(e.actual),source:txt(e.source)}};
}
export function reviewNewsEvent(e:NewsReviewEvent,observation:NewsEventObservation|null,now:number){
 const released=finite(e.time)&&now>=e.time,source=txt(e.source);
 const saved=observation?.eventTime===e.time&&observation.name===e.name?observation:null;
 const frozen=saved?.pre&&saved.pre.at<e.time&&saved.pre.at<=now?saved.pre:null;
 const actual=saved?.actual&&saved.actual.at>=e.time&&saved.actual.at<=now?saved.actual:null;
 const first=Boolean(released&&actual);
 const liveValue=released&&!e.scheduleSnapshot&&e.exactTime===true&&source&&parse(e.actual)?txt(e.actual):null;
 const actualValue=released?(actual?.value??liveValue):null;
 const forecast=frozen?.forecast??(e.scheduleSnapshot?'':txt(e.forecast));
 const previous=frozen?.previous??(e.scheduleSnapshot?'':txt(e.previous));
 const sameSource=!frozen||frozen.source===(actual?.source??source);
 const surprise=actualValue&&forecast&&sameSource?numeric(actualValue,forecast):null;
 const macro=classifyMacroNews(e.name);
 let backdrop=expectedMacroBackdrop({...e,forecast,previous});
 const rateContext=/rate decision|interest rate|fed funds/i.test(e.name)&&!/minutes|speech|speaks|press conference|statement/i.test(e.name);
 const rateChange=rateContext?numeric(forecast,previous):null;
 if(rateChange&&rateChange.diff!==0)backdrop={side:rateChange.diff>0?'DOWN':'UP',
  label:rateChange.diff>0?'السوق يتوقع رفع الفائدة · ضغط اقتصادي محتمل على الذهب':'السوق يتوقع خفض الفائدة · دعم اقتصادي محتمل للذهب',
  reason:'التوقع المنشور مقابل مستوى الفائدة السابق؛ التغيير قد يكون مسعّرًا مسبقًا.'};
 const state=!released?'BEFORE':!actualValue?'WAIT_ACTUAL':'RELEASED';
 let usd='غير محسوم',gold='غير محسوم';
 const numericRate=macro.kind==='CENTRAL_BANK'&&/rate decision|interest rate|fed funds/i.test(e.name)&&!/minutes|speech|speaks|press conference|statement/i.test(e.name);
 if(surprise&&surprise.diff!==0&&(['DATA','LABOR_INVERSE'].includes(macro.kind)||numericRate)){
  const positive=macro.kind==='LABOR_INVERSE'?surprise.diff<0:surprise.diff>0;
  usd=positive?'دعم محتمل ↑':'ضغط محتمل ↓';gold=positive?'ضغط محتمل ↓':'دعم محتمل ↑';
 }
 return {state,released,forecast,previous,actual:actualValue,latestActual:liveValue,actualCapturedAt:first?actual!.at:null,actualSource:actual?.source??source,
  consensusAt:frozen?.at??null,consensusVerified:Boolean(frozen&&sameSource),consensusSource:frozen?.source??source,
  surprise,macro,backdrop,usd,gold,btc:'غير محسوم اقتصاديًا؛ يلزم رصد السعر',tradeAuthorized:false,
  note:!released?'توقع السوق مقابل السابق ليس توقعًا مؤكدًا للنتيجة.':!sameSource?'مصدر التوقع مختلف عن مصدر الفعلي؛ لا مقارنة.':frozen?'مقارنة مع آخر توقع رُصد قبل الموعد.':'التوقع المعروض حاليًا من المزود؛ لم يُثبت حفظه قبل الموعد.'};
}
export type NewsAsset='GOLD'|'BTC'|'DXY';
type Bar={time:number;open:number;high:number;low:number;close:number};
export type Reaction={minutes:number;state:'PENDING'|'OBSERVED'|'UNAVAILABLE';change:number|null;percent:number|null;source:string};
function clean(raw:unknown,from:number,end:number){
 const bars=new Map<number,Bar>();
 if(!Array.isArray(raw))return null;
 for(const b of raw){
  if(!b||![b.time,b.open,b.high,b.low,b.close].every(finite)||b.time%M||b.time<from||b.time+M>end||
   b.low<=0||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close))continue;
  const row={time:b.time,open:b.open,high:b.high,low:b.low,close:b.close},prev=bars.get(b.time);
  if(prev&&JSON.stringify(prev)!==JSON.stringify(row))return null;
  bars.set(b.time,row);
 }
 return bars.size===(end-from)/M?bars:null;
}
function trustworthy(asset:NewsAsset,source:string,transition:boolean){
 if(transition||!source||/proxy|GC=F|COMEX|simulat/i.test(source))return false;
 return asset!=='DXY'||/\bDXY\b|US Dollar Index/i.test(source);
}
export function observeEventReactions(input:{asset:NewsAsset;eventTime:number;now:number;source:string;candles:unknown;transition?:boolean}):Reaction[]{
 const {asset,eventTime,now,source}=input;
 return [1,5,15].map(minutes=>{
  const end=eventTime+minutes*M;
  const none=(state:Reaction['state']):Reaction=>({minutes,state,change:null,percent:null,source});
  if(!finite(eventTime)||eventTime%M||!finite(now)||!trustworthy(asset,source,Boolean(input.transition)))return none('UNAVAILABLE');
  if(now<end)return none('PENDING');
  const b=clean(input.candles,eventTime,end);if(!b)return none('UNAVAILABLE');
  const entry=b.get(eventTime)?.open,exit=b.get(end-M)?.close;
  if(!entry||!exit)return none('UNAVAILABLE');
  return {minutes,state:'OBSERVED',change:exit-entry,percent:(exit-entry)/entry*100,source};
 });
}
export function preEventPrice(input:{asset:NewsAsset;eventTime:number;now:number;source:string;candles:unknown;transition?:boolean}){
 const end=Math.floor(input.now/M)*M;
 if(input.now>=input.eventTime||input.eventTime-input.now>30*M||!trustworthy(input.asset,input.source,Boolean(input.transition)))return null;
 const from=end-5*M,b=clean(input.candles,from,end),first=b?.get(from)?.open,last=b?.get(end-M)?.close;
 return first&&last?{percent:(last-first)/first*100,closedAt:end,source:input.source}:null;
}

export type PreReleaseHypothesis={
 side:'UP'|'DOWN'|'WAIT';label:string;reason:string;at:number;
 evidence:{gold:'UP'|'DOWN'|'WAIT';macro:'UP'|'DOWN'|'WAIT';btcMovePct:number|null;dxyMovePct:number|null;independent?:'UP'|'DOWN'|'WAIT'};
 tradeAuthorized:false;historicallyValidated:false;
};
/** Not a prediction of an undisclosed release. A deliberately descriptive
 * hypothesis based on economic expectations; price stays secondary. */
export function preReleaseHypothesis(input:{eventTime:number;now:number;gold:'UP'|'DOWN'|'WAIT';macro:'UP'|'DOWN'|'WAIT';sourceReady:boolean;btcMovePct:number|null;dxyMovePct:number|null;independent?:'UP'|'DOWN'|'WAIT'}):PreReleaseHypothesis|null{
 if(input.eventTime<=input.now||input.eventTime-input.now>30*M)return null;
 const evidence={gold:input.gold,macro:input.macro,btcMovePct:input.btcMovePct,dxyMovePct:input.dxyMovePct,independent:input.independent};
 let side:PreReleaseHypothesis['side']='WAIT';
 let reason='لا توقع اقتصادي منشور قابل للمقارنة؛ لا نخمن اتجاه السعر.';
 if(input.sourceReady){
  if(input.independent&&input.independent!=='WAIT'){
   side=input.independent;reason='فرق تقدير اقتصادي مستقل عن توقع السوق لنفس المؤشر والفترة والوحدة؛ فرضية مفاجأة لا ضمان لحركة السعر.';
  }else if(input.macro!=='WAIT'){
   side=input.macro;reason='السياق الاقتصادي من توقع السوق المنشور مقابل السابق؛ قد يكون مسعّرًا، وليس توقعًا مؤكدًا لمفاجأة الخبر.';
  }
 }
 // Price is context ONLY, never a prerequisite or deciding vote.
 return {side,label:side==='UP'?'توقع اقتصادي: صعود محتمل ↑':side==='DOWN'?'توقع اقتصادي: هبوط محتمل ↓':'التوقع الاقتصادي غير محسوم',reason,at:input.now,evidence,tradeAuthorized:false,historicallyValidated:false};
}
export type PreCheckpoint={minutes:30|15|10|5|1;capturedAt:number;hypothesis:PreReleaseHypothesis};
/** Store only when actually observed inside each pre-release minute window.
 * No backdating and no replacing the first observation of a checkpoint. */
export function capturePreCheckpoint(old:readonly PreCheckpoint[],eventTime:number,now:number,h:PreReleaseHypothesis|null):PreCheckpoint[]{
 if(!h||h.at!==now||now>=eventTime)return [...old];
 const left=eventTime-now,minutes=([30,15,10,5,1] as const).find(m=>left<=m*M&&left>(m-1)*M);
 if(minutes==null||old.some(x=>x.minutes===minutes))return [...old];
 return [...old,{minutes,capturedAt:now,hypothesis:h}].sort((a,b)=>a.capturedAt-b.capturedAt);
}
