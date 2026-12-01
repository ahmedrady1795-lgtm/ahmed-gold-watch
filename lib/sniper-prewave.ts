/** Prospective GOLD research: timestamped spot quotes and normalized proxy
 * executions. Never broker orders, hidden liquidity or trade authorization. */
type Side='BUY'|'SELL'|'WAIT';
type Bar={time:number;open:number;high:number;low:number;close:number};
type Tick={at:number;price:number};
export type PrewaveFlow={asOf:number|null;sources:readonly string[];state:string;delta:number|null;fastBuyPct?:number;historyReady?:boolean;persistentBuyPct?:number;persistentSourceIds?:readonly string[];strongSide:Side};
type News={checkedAt?:number;newsReady?:boolean;sourceStatus?:string;events?:unknown};
type Profile={profileReady:boolean;confirmed:boolean;profileBasis:string;asOf:number|null;observedAt:number|null;poc:number|null;vah:number|null;val:number|null;side:Side};
export type PrewaveDecision={version:'PREWAVE_V1';issuedAt:number;side:Side;stage:'NO_CONTEXT'|'NO_SETUP'|'PREBREAK'|'ABSORPTION_WATCH'|'WAVE_END'|'FLOW_CONFLICT'|'LATE';trigger:number|null;invalidation:number|null;flowMode:'NONE'|'PERSISTENT_PROXY';newsRisk:'UNKNOWN'|'CALM'|'HIGH';profileBasis:'NONE'|'QUOTE_UPDATES'|'EXECUTED_TRADES';profileSide:Side;reason:string;tradeAuthorized:false};
const directional=(s:unknown):s is 'BUY'|'SELL'=>s==='BUY'||s==='SELL';
const fresh=(t:unknown,now:number,ms:number):t is number=>typeof t==='number'&&Number.isFinite(t)&&t>0&&t<=now&&now-t<=ms;
const mean=(xs:number[])=>xs.reduce((s,x)=>s+x,0)/Math.max(1,xs.length);
function closed(raw:unknown,now:number){
 const m=new Map<number,Bar>(),bad=new Set<number>();
 if(!Array.isArray(raw))return [] as Bar[];
 for(const b of raw){
  if(!b||!Number.isSafeInteger(b.time)||b.time<=0||b.time%60000||b.time+60000>now-3000||bad.has(b.time)||
   ![b.open,b.high,b.low,b.close].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close))continue;
  const p=m.get(b.time);if(p&&[p.open,p.high,p.low,p.close].some((x,i)=>x!==[b.open,b.high,b.low,b.close][i])){m.delete(b.time);bad.add(b.time);continue;}m.set(b.time,b);
 }
 const rows=[...m.values()].sort((a,b)=>a.time-b.time).slice(-16);
 return rows.length===16&&rows.every((b,i)=>!i||b.time-rows[i-1].time===60000)&&now-rows[15].time-60000<=75000?rows:[];
}
// A newly connected thin venue must not erase the established history of
// two other venues. Only the exact qualified cohort may support persistence.
function historyCohort(f:PrewaveFlow|null|undefined):readonly string[]{
 if(!f)return [];
 if(f.persistentSourceIds!==undefined){
   const ids=[...new Set(f.persistentSourceIds)];
   return ids.length>=2&&ids.every(s=>f.sources.includes(s))&&ids.some(s=>s.includes('XAUUSDT perpetual'))&&
     typeof f.persistentBuyPct==='number'&&Number.isFinite(f.persistentBuyPct)&&f.persistentBuyPct>=0&&f.persistentBuyPct<=100?ids:[];
 }
 return f.historyReady===true?[...new Set(f.sources)]:[];
}
function flowSide(f:PrewaveFlow|null|undefined,now:number,age:number):Side{
 if(!f||!fresh(f.asOf,now,age)||f.state==='CONFLICT'||historyCohort(f).length<2||new Set(f.sources).size<2||
  !f.sources.some(s=>s.includes('XAUUSDT perpetual'))||!directional(f.strongSide)||typeof f.delta!=='number'||
  !Number.isFinite(f.delta)||Math.abs(f.delta)>100||typeof f.fastBuyPct!=='number'||!Number.isFinite(f.fastBuyPct)||f.fastBuyPct<0||f.fastBuyPct>100)return 'WAIT';
 const sign=f.strongSide==='BUY'?1:-1;
 return sign*f.delta>=30&&sign*(2*f.fastBuyPct-100)>=25&&
   (f.persistentSourceIds===undefined||sign*(2*f.persistentBuyPct!-100)>=30)?f.strongSide:'WAIT';
}
export function assessPrewave(a:{now:number;price:number|null;quoteAt:number|null;sourceReady:boolean;m1:unknown;quotes:readonly Tick[];flow?:PrewaveFlow|null;priorFlow?:PrewaveFlow|null;news?:News|null;profile?:Profile|null}):PrewaveDecision{
 const {now,price,quoteAt}=a;
 const newsFresh=a.news?.newsReady===true&&a.news.sourceStatus==='ready'&&fresh(a.news.checkedAt,now,180000)&&Array.isArray(a.news.events);
 const highNews=newsFresh&&(a.news!.events as any[]).some(e=>e?.exactTime===true&&Number.isFinite(e.time)&&Number(e.importance)>=3&&e.time>=now-5*60000&&e.time<=now+15*60000);
 const p=a.profile;
 const profileFresh=p?.profileReady&&fresh(p.asOf,now,12000)&&fresh(p.observedAt,now,12000)&&p.asOf!<=p.observedAt!&&
  [p.poc,p.vah,p.val].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)&&p.val!<=p.poc!&&p.poc!<=p.vah!;
 const profileBasis:PrewaveDecision['profileBasis']=profileFresh&&p?.profileBasis==='EXECUTED_TRADES'?'EXECUTED_TRADES':profileFresh&&p?.profileBasis==='QUOTE_UPDATES'?'QUOTE_UPDATES':'NONE';
 const base:PrewaveDecision={version:'PREWAVE_V1',issuedAt:now,side:'WAIT',stage:'NO_CONTEXT',trigger:null,invalidation:null,flowMode:'NONE',newsRisk:!newsFresh?'UNKNOWN':highNews?'HIGH':'CALM',profileBasis,profileSide:profileBasis==='EXECUTED_TRADES'&&p?.confirmed&&directional(p.side)?p.side:'WAIT',reason:'بيانات السعر غير حديثة أو غير متطابقة',tradeAuthorized:false};
 if(!a.sourceReady||!Number.isFinite(now)||price==null||!Number.isFinite(price)||price<=0||!fresh(quoteAt,now,10000))return base;
 const rows=closed(a.m1,now);if(!rows.length)return {...base,reason:'إغلاقات M1 ناقصة أو متأخرة'};
 const last=rows.at(-1)!;if(quoteAt<last.time+60000)return base;
 const f=a.flow,prev=a.priorFlow,fs=flowSide(f,now,10000),ps=flowSide(prev,now,20000);
 const stable=fs!=='WAIT'&&fs===ps&&f?.asOf!=null&&prev?.asOf!=null&&f.asOf-prev.asOf>=1000&&f.asOf-prev.asOf<=15000&&
  [...historyCohort(f)].sort().join('|')===[...historyCohort(prev)].sort().join('|');
 const ctx={...base,flowMode:stable?'PERSISTENT_PROXY' as const:'NONE' as const};
 if(f?.state==='CONFLICT'&&fresh(f.asOf,now,10000))return {...ctx,stage:'FLOW_CONFLICT',reason:'مصادر التنفيذ متعارضة'};
 const q=a.quotes.slice(-3);
 const ticks=q.length===3&&q.every((x,i)=>fresh(x.at,now,20000)&&Number.isFinite(x.price)&&x.price>0&&x.at>=last.time+60000&&(!i||x.at>q[i-1].at&&x.at-q[i-1].at<=10000))&&q[2].at===quoteAt&&q[2].price===price;
 const baseline=mean(rows.slice(0,8).map(b=>b.high-b.low));
 if(!(baseline>0)||baseline>price*.03)return base;
 const box=rows.slice(-6),hi=Math.max(...box.map(b=>b.high)),lo=Math.min(...box.map(b=>b.low));
 const move=ticks?q[2].price-q[0].price:0;
 const dir=move>=baseline*.04?'BUY':move<=-baseline*.04?'SELL':'WAIT';
 const coherent=dir!=='WAIT'&&ticks&&(dir==='BUY'?q[1].price>=q[0].price&&q[2].price>=q[1].price:q[1].price<=q[0].price&&q[2].price<=q[1].price);
 const suffix=ctx.newsRisk==='HIGH'?' · خبر قوي قريب':ctx.newsRisk==='UNKNOWN'?' · حالة الأخبار غير معروفة':'';
 const conflict=(side:Side)=>ctx.profileSide!=='WAIT'&&ctx.profileSide!==side;
 if(stable&&coherent&&fs===dir){
  const trigger=fs==='BUY'?hi+baseline*.06:lo-baseline*.06,stop=fs==='BUY'?lo-baseline*.06:hi+baseline*.06;
  const ahead=fs==='BUY'?trigger-price:price-trigger;
  const compressed=mean(box.map(b=>b.high-b.low))<=baseline*.78&&hi-lo<=baseline*2.5;
  const notCrossed=q.every(x=>fs==='BUY'?x.price<trigger&&x.price>=lo:x.price>trigger&&x.price<=hi);
  if(compressed&&ahead>baseline*.025&&ahead<=baseline*.65&&notCrossed&&!conflict(fs))
   return {...ctx,stage:'PREBREAK',side:fs,trigger,invalidation:stop,reason:'انضغاط + ضغط تنفيذي بديل ثابت + اقتراب قبل الكسر'+suffix};
  if(compressed&&ahead<=0)return {...ctx,stage:'LATE',reason:'تم تجاوز مستوى التفعيل بالفعل'};
 }
 const leg=rows.slice(-9,-1),legHigh=Math.max(...leg.map(b=>b.high)),legLow=Math.min(...leg.map(b=>b.low)),travel=leg.at(-1)!.close-leg[0].open;
 const lower=travel<=-baseline*1.5&&last.low<legLow-baseline*.04&&last.close>legLow&&last.close>last.open;
 const upper=travel>=baseline*1.5&&last.high>legHigh+baseline*.04&&last.close<legHigh&&last.close<last.open;
 const reversal:Side=lower&&!upper?'BUY':upper&&!lower?'SELL':'WAIT';
 const near=lower?price>=last.close-baseline*.12&&price<=last.close+baseline*.5:upper?price<=last.close+baseline*.12&&price>=last.close-baseline*.5:false;
 if(directional(reversal)&&near&&coherent&&dir===reversal&&stable&&!conflict(reversal)){
  const stop=reversal==='BUY'?last.low:last.high;
  if(fs===reversal)return {...ctx,stage:'WAVE_END',side:reversal,invalidation:stop,reason:'سحب سيولة بعد موجة + استرداد وتوافق التنفيذ البديل؛ انعكاس محتمل'+suffix};
  return {...ctx,stage:'ABSORPTION_WATCH',invalidation:stop,reason:'السعر يسترد المستوى عكس ضغط التنفيذ المستمر؛ امتصاص محتمل لا اتجاه مؤكد'+suffix};
 }
 return {...ctx,stage:'NO_SETUP',reason:'لا يوجد اتفاق مستقل قبل الحركة'+suffix};
}
