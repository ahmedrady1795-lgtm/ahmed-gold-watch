'use client';
import {useEffect,useState} from 'react';
import {Clock3,Newspaper} from 'lucide-react';
import {economicNewsTimeline} from '../lib/news-alert-window';
import {classifyMacroNews,expectedMacroBackdrop,observedNewsGoldReaction} from '../lib/news-impact-outlook';
import {FORECAST_SOURCES,NFP_JAN08_REFERENCE,compareInflationEstimate,type InflationEstimate} from '../lib/news-forecast-sources';
import {buildPreNewsMultiFrame} from '../lib/pre-news-gold-lean';
import {captureNewsObservation,eventReviewKey,reviewNewsEvent,observeEventReactions,preEventPrice,type NewsEventObservation,type NewsReviewEvent,type NewsAsset,preReleaseHypothesis,capturePreCheckpoint,type PreCheckpoint} from '../lib/news-event-review';

function timeLeft(ts:number,now:number){
  const minutes=Math.max(0,Math.ceil((ts-now)/60000));
  if(minutes===0)return 'يصدر الآن';
  const hours=Math.floor(minutes/60),mins=minutes%60;
  return hours?hours+'س '+mins+'د':minutes+'د';
}
const dateLabel=(ts:number)=>new Date(ts).toLocaleString('ar-AE',{
  timeZone:'Asia/Dubai',weekday:'short',day:'2-digit',month:'2-digit',
  hour:'2-digit',minute:'2-digit'
});
const captureLabel=(ts:number)=>new Date(ts).toLocaleString('ar-AE',{timeZone:'Asia/Dubai',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const impactStrength=(e:any)=>Number(e?.importance)>=3?'تأثير قوي':Number(e?.importance)===2?'تأثير متوسط':'تأثير منخفض';
function conditionalImpact(e:any){
  const name=String(e?.name||'');
  if(/claims|unemployment rate|jobless|continuing claims/i.test(name))
    return 'أعلى من المتوقع: احتمال دعم الذهب بسبب ضعف التوظيف؛ أقل من المتوقع: احتمال ضغط على الذهب.';
  if(/CPI|PCE|PPI|inflation|average hourly|earnings|payroll|employment change|GDP|PMI|ISM|retail|consumer confidence|JOLTS|job openings/i.test(name))
    return 'قراءة أعلى من المتوقع قد تدعم الدولار والعوائد وتضغط على الذهب؛ الأقل قد تدعم الذهب.';
  if(/FOMC|Powell|Fed Chair|minutes|interest rate|rate decision/i.test(name))
    return 'لغة فدرالية متشددة قد تضغط على الذهب؛ تيسيرية قد تدعمه. اتّجاه BTC قد يختلف.';
  return 'النتيجة واتجاه الدولار والعوائد والسعر هي التي تحدد الاستجابة، وليس اسم الحدث وحده.';
}
function NewsEventCard({event,now}:any){
  const importance=Number(event.importance)||1;
  return <article className={'news-eight-hour-item '+(importance>=3?'news-high-impact':'')}
    key={event.id||event.name+event.time}>
    <div className="news-eight-hour-top">
      <span>{importance>=3?'تأثير قوي':importance===2?'تأثير متوسط':'تأثير منخفض'}</span>
      <strong><Clock3 size={14}/> {timeLeft(Number(event.time),now)}</strong>
    </div>
    <b>{event.name}</b>
    <small>{dateLabel(Number(event.time))} · الإمارات {event.scheduleSnapshot?'· موعد رسمي محفوظ، قابل للتغيير':''}</small>
    <p>توقع السوق: <strong>{event.forecast||'غير متوفر'}</strong> · السابق: {event.previous||'غير متوفر'}</p>
    <p>{expectedMacroBackdrop(event).label} · {conditionalImpact(event)}</p>
    {/^https:\/\//.test(String(event.source||''))&&<a href={event.source} target="_blank" rel="noopener noreferrer">مصدر الخبر ↗</a>}
  </article>;
}
export default function NewsCommandCenter({events=[],now=Date.now(),featuredEvent=null,
  goldCandles=[],goldM5=[],goldSource='',goldProviderTransition=false,btcCandles=[],btcSource='',btcProviderTransition=false}:any){
  const [feed,setFeed]=useState<any>(null);
  const [error,setError]=useState(false);
  const [forecasts,setForecasts]=useState<{status:string;fetchedAt:number|null;estimates:InflationEstimate[]}|null>(null);
  useEffect(()=>{
   let closed=false;
   const fetchForecasts=async()=>{if(document.visibilityState!=='visible')return;try{
    const r=await fetch('/api/news-forecasts',{cache:'no-store',signal:AbortSignal.timeout(9000)}),v=await r.json();
    if(!closed&&r.ok&&Array.isArray(v.estimates))setForecasts(v);
   }catch{if(!closed)setForecasts(v=>v?{...v,status:'stale'}:null);}};
   const first=setTimeout(()=>void fetchForecasts(),2500),timer=setInterval(()=>void fetchForecasts(),5*60000);
   return()=>{closed=true;clearTimeout(first);clearInterval(timer);};
  },[]);
  const [observations,setObservations]=useState<Record<string,NewsEventObservation>>({});
  useEffect(()=>{try{const stored=JSON.parse(localStorage.getItem('qannas-news-observations-v1')||'{}');if(stored&&typeof stored==='object'&&!Array.isArray(stored))setObservations(stored);}catch{}},[]);
  useEffect(()=>{
    if(!feed||error||feed.sourceStatus!=='ready'||!Array.isArray(feed.events))return;
    const at=Number(feed.checkedAt),received=Date.now();
    setObservations(old=>{
      let changed=false;const updated={...old};
      for(const e of feed.events as NewsReviewEvent[]){
       const key=eventReviewKey(e),saved=old[key]??null,next=captureNewsObservation(e,saved,at,received,true);
       if(next&&next!==saved){updated[key]=next;changed=true;}
      }
      if(!changed)return old;
      const bounded=Object.fromEntries(Object.entries(updated).sort((a,b)=>b[1].eventTime-a[1].eventTime).slice(0,300));
      try{localStorage.setItem('qannas-news-observations-v1',JSON.stringify(bounded));}catch{}
      return bounded;
    });
  },[feed,error]);
  useEffect(()=>{
    let closed=false,inFlight=false;let initial:ReturnType<typeof setTimeout>|undefined;
    const load=async()=>{
      if(closed||inFlight||document.visibilityState!=='visible')return;
      inFlight=true;
      try{
        const response=await fetch('/api/news?ts='+Date.now(),
          {cache:'no-store',signal:AbortSignal.timeout(8500)});
        const value=await response.json();
        if(!response.ok||!value?.ok||!value.newsReady||!Array.isArray(value.events))
          throw new Error('news feed unavailable');
        if(!closed){setFeed(value);setError(!['ready','schedule_only'].includes(value.sourceStatus));}
      }catch{if(!closed)setError(true);}
      finally{inFlight=false;}
    };
    // Give the independent real M5 chart and quote feed startup priority.
    initial=setTimeout(()=>{void load();},1800);
    const interval=setInterval(()=>{void load();},15000);
    const visibility=()=>{if(document.visibilityState==='visible')void load();};
    document.addEventListener('visibilitychange',visibility);
    return()=>{closed=true;clearTimeout(initial);clearInterval(interval);document.removeEventListener('visibilitychange',visibility);};
  },[]);
  const {upcoming,alerts,recent}=economicNewsTimeline(feed?.events??events,feed?null:featuredEvent,now);
  const ranked=(xs:typeof alerts)=>[...xs].sort((a,b)=>
    Number(b.importance||1)-Number(a.importance||1)||Number(a.time)-Number(b.time));
  const next=upcoming[0];
  // Keep a just-due release visible while waiting for Actual, independently of the next event.
  const newlyReleased=recent.filter(e=>now-Number(e.time)<=30*60000);
  const highlighted=ranked(newlyReleased)[0]??next??ranked(recent)[0];
  const reviewing:NewsReviewEvent|null=highlighted?{id:String(highlighted.id??''),name:highlighted.name,time:Number(highlighted.time),
    actual:String(highlighted.actual??''),forecast:String(highlighted.forecast??''),previous:String(highlighted.previous??''),
    source:String(highlighted.source??''),exactTime:highlighted.exactTime===true,scheduleSnapshot:typeof highlighted.scheduleSnapshot==='string'?highlighted.scheduleSnapshot:undefined}:null;
  const review=reviewing?reviewNewsEvent(reviewing,observations[eventReviewKey(reviewing)]??null,now):null;
  const released=Boolean(review?.released);
  const actualReady=Boolean(review?.actual);
  const eventState=released?(actualReady?'النتيجة صدرت':'نتيجة الخبر قيد التحديث'):
    highlighted?'بعد '+timeLeft(Number(highlighted.time),now):'';
  // The featured release is already prominent above; do not repeat it below.
  const remainingAlerts=alerts.filter(e=>e!==highlighted);
  const outlook=classifyMacroNews(highlighted?.name);
  const macroBackdrop=!released&&review?review.backdrop:null;
  const actualImpact=actualReady&&review?('ذهب: '+review.gold+' · USD: '+review.usd+
    (review.consensusVerified?'':' · التوقع قبل الخبر غير مثبت')):
    released?'النتيجة قيد التحديث · لا اتجاه مؤكد':null;
  const feedStale=Boolean(error||feed&&now-Number(feed.checkedAt)>60000);
  const impactLabel=actualImpact??(macroBackdrop?.side!=='WAIT'?macroBackdrop?.label:null);
  const preLean=highlighted&&Number(highlighted.time)>now
    ?buildPreNewsMultiFrame({eventTime:Number(highlighted.time),now,
      candles:goldCandles,m5:goldM5,source:String(goldSource),
      providerTransition:Boolean(goldProviderTransition)}):null;
  const preLabel=preLean?.side==='UP'?'↑ ميل صعود':preLean?.side==='DOWN'?'↓ ميل هبوط':'↔ غير محسوم';
  const disagreement=Boolean(preLean?.visible&&preLean.side!=='WAIT'&&macroBackdrop&&macroBackdrop.side!=='WAIT'&&preLean.side!==macroBackdrop.side);
  const reaction=released&&highlighted?observedNewsGoldReaction({eventTime:Number(highlighted.time),now,candles:goldCandles,source:String(goldSource),providerTransition:Boolean(goldProviderTransition)}):null;
  const nextBackdrop=next?expectedMacroBackdrop(next):null;
  const nextOutlook=next?classifyMacroNews(next.name):null;
  const markets=[
   {asset:'GOLD' as NewsAsset,candles:goldCandles,source:String(goldSource),transition:Boolean(goldProviderTransition)},
   {asset:'BTC' as NewsAsset,candles:btcCandles,source:String(btcSource),transition:Boolean(btcProviderTransition)},
   {asset:'DXY' as NewsAsset,candles:[],source:'',transition:false}
  ];
  const priorBtc=highlighted?preEventPrice({...markets[1],eventTime:Number(highlighted.time),now}):null;
  const independent=reviewing&&forecasts?.status==='available'?compareInflationEstimate(reviewing,forecasts.estimates,now):null;
  const preHypothesis=highlighted&&review&&!review.released?preReleaseHypothesis({eventTime:Number(highlighted.time),now,
    gold:preLean?.side??'WAIT',macro:review.backdrop.side,sourceReady:Boolean(feed?.sourceStatus==='ready'&&!feedStale&&review.forecast),
    btcMovePct:priorBtc?.percent??null,dxyMovePct:null,independent:independent?.side}):null;
  const [checkpoints,setCheckpoints]=useState<Record<string,PreCheckpoint[]>>({});
  useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem('qannas-pre-news-checkpoints-v1')||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))setCheckpoints(saved);}catch{}},[]);
  const preKey=reviewing?eventReviewKey(reviewing):'';
  useEffect(()=>{
    if(!preKey||!preHypothesis||!reviewing)return;
    setCheckpoints(old=>{
     const before=Array.isArray(old[preKey])?old[preKey]:[];
     const next=capturePreCheckpoint(before,reviewing.time,now,preHypothesis);
     if(next.length===before.length)return old;
     const updated=Object.fromEntries(Object.entries({...old,[preKey]:next}).sort((a,b)=>(b[1]?.at?.(-1)?.capturedAt??0)-(a[1]?.at?.(-1)?.capturedAt??0)).slice(0,100));
     try{localStorage.setItem('qannas-pre-news-checkpoints-v1',JSON.stringify(updated));}catch{}
     return updated;
    });
  },[preKey,now,preHypothesis?.side,reviewing?.time]);
  const nfpReferenceVisible=now<NFP_JAN08_REFERENCE.eventTime&&NFP_JAN08_REFERENCE.eventTime-now<=8*86400000;
  const simultaneous=highlighted&&(feed?.events??events).filter((e:any)=>e.time===highlighted.time&&e.id!==highlighted.id).length;
  return <details className="news-ticker-shell" aria-label="أهم أخبار اليوم وتأثيرها المحتمل على الذهب">
    <summary className="news-ticker-line" style={{flexWrap:'wrap',whiteSpace:'normal',overflow:'visible'}} title={highlighted?outlook.disclaimer:'متابعة أهم أخبار اليوم'}>
      <span className="news-ticker-tag">{released?'آخر إصدار':'أقرب خبر'}</span>
      <span className="news-ticker-countdown">{highlighted?eventState:error?'التحديث متأخر':!feed?'جاري تحديث الأخبار':'لا أخبار قادمة'}</span>
      <strong className="news-ticker-title" style={{whiteSpace:'normal',overflow:'visible',maxWidth:'none',flex:'1 1 160px'}}>{highlighted?.name||(!feed&&!error?'جاري فحص التقويم':'لا يوجد خبر مؤكد في المصدر')}</strong>
      {highlighted&&<span style={{whiteSpace:'normal',fontSize:11}}>{dateLabel(Number(highlighted.time))} · الإمارات · {impactStrength(highlighted)}</span>}
      {preHypothesis&&<b role="status" className={'news-ticker-prebias news-ticker-prebias-'+preHypothesis.side.toLowerCase()} title={preHypothesis.reason}>{preHypothesis.label}</b>}
      {!preHypothesis&&preLean?.visible&&<span className={'news-ticker-prebias news-ticker-prebias-'+preLean.side.toLowerCase()}
        title="حركة السعر قبل الخبر؛ لا تتنبأ بنتيجة الإعلان أو اتجاهه المؤكد بعد الصدور">
        {disagreement?'↔ تعارض التوقع والحركة':preLabel}</span>}
      {!preHypothesis&&macroBackdrop&&!preLean?.visible&&<span className={'news-ticker-prebias news-ticker-prebias-'+macroBackdrop.side.toLowerCase()} title={macroBackdrop.reason}>{macroBackdrop.label}</span>}
      {independent&&<span style={{fontSize:11}}>Cleveland {independent.estimate}% مقابل الإجماع {independent.consensus}%</span>}
      {highlighted&&<span className="news-ticker-forecast">{actualReady?'فعلي: '+String(review?.actual):
         'توقع: '+String(highlighted.forecast||'غير متوفر')}</span>}
      {highlighted&&<span style={{display:'inline',whiteSpace:'normal',flex:'1 1 160px',color:released&&review?.gold.includes('ضغط')?'#fa92a4':undefined}} className={'news-ticker-impact '+(outlook.kind==='UNCERTAIN'?'news-ticker-uncertain':'')}>
        {feedStale?'بيانات غير محدثة · ':''}{released?actualImpact:<>{outlook.higher} <span className="news-ticker-divider">/</span> {outlook.lower}</>}
      </span>}
      {reaction&&<span role="status" style={{fontSize:11,color:reaction.side==='UP'?'#62e6b0':reaction.side==='DOWN'?'#fa92a4':undefined}}>{reaction.label}</span>}
      {next&&next!==highlighted&&<span data-nearest-news="true" style={{display:'block',flex:'1 0 100%',whiteSpace:'normal',fontSize:12}}><b>أقرب خبر: {next.name}</b> · {dateLabel(Number(next.time))} الإمارات · بعد {timeLeft(Number(next.time),now)} · {impactStrength(next)} · {nextBackdrop?.side!=='WAIT'?nextBackdrop?.label:(nextOutlook?.higher+' / '+nextOutlook?.lower)}</span>}
      {nfpReferenceVisible&&<a href={NFP_JAN08_REFERENCE.url} target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()} data-nfp-dated-reference="true" style={{display:'block',flex:'1 0 100%',fontSize:12,color:'#f2d38a'}}>8 يناير · 17:30 الإمارات · NFP المتوقع +67 ألف مقابل −6 آلاف، البطالة 4.1% مقابل 4.0% · أثر الذهب مختلط ↔ · استطلاع LSEG منشور 31 ديسمبر (ليس تحديثًا لحظيًا)</a>}
      <span className="news-ticker-expand">التفاصيل ▾</span>
    </summary>
    <div className="panel newscommand standalone-news home-news-compact news-ticker-details">
    <header className="standalone-news-head">
      <div><span className="eyebrow">NEWS · TODAY · UAE</span>
        <h2><Newspaper size={16}/> رادار الأخبار</h2></div>
      <small>{feed?'آخر جلب: '+new Date(feed.checkedAt).toLocaleTimeString('ar-AE',{timeZone:'Asia/Dubai',hour:'2-digit',minute:'2-digit'}):'جارٍ قراءة التقويم'}</small>
    </header>
    {error&&<p role="status" className="news-eight-empty">تعذر تأكيد تحديث التقويم الآن؛ بيانات الأخبار قد تكون قديمة.</p>}
    {highlighted?<div className="news-headline">
      <span className="news-headline-meta">
        <strong>{Number(highlighted.importance)>=3?'تأثير قوي':Number(highlighted.importance)===2?'تأثير متوسط':'تأثير منخفض'}</strong>
        <small><Clock3 size={13}/> {eventState}</small>
      </span>
      <strong className="news-headline-title">{highlighted.name}</strong>
      <span className="news-headline-numbers">الفعلي {actualReady?String(review?.actual):'لم يتم تأكيده بعد'} · المتوقع {String(review?.forecast||'—')} · السابق {String(review?.previous||'—')}</span>
      <small>{dateLabel(Number(highlighted.time))} · الإمارات · السيناريو مرتبط بالنتيجة الفعلية، لا توجد نسبة اتجاه مؤكدة.</small>
      {impactLabel&&<strong role="status">{feedStale?'آخر قراءة · ':''}{impactLabel}</strong>}
      {macroBackdrop&&<small>{macroBackdrop.reason}</small>}
      {reaction&&<small>{reaction.label} · قياس أول خمس دقائق من السعر وليس إثباتًا أن الخبر سبب الحركة.</small>}
      {released&&review?.surprise!=null&&<small>الأثر الاقتصادي من الفعلي مقابل المتوقع، وليس اتجاه السعر المؤكد. BTC يحتاج تأكيد السعر والسيولة.</small>}
      {next&&next!==highlighted&&<small>أقرب خبر قادم: {next.name} · {dateLabel(Number(next.time))} · {timeLeft(Number(next.time),now)}</small>}
      {disagreement&&<small>التوقع الاقتصادي وحركة الذهب متعارضان؛ لا يُفرض اتجاه.</small>}
    </div>:<p className="news-eight-empty">{error?'لم نتمكن من تأكيد الأحداث القادمة.':'لا يوجد خبر اقتصادي مؤكد اليوم في المصدر.'}</p>}
    {highlighted&&review&&<section className="news-prebias-detail" aria-label="تحليل الخبر قبل وبعد الإصدار" style={{margin:'12px 0',padding:13,border:'1px solid #34505a',borderRadius:10}}>
      <h3 style={{fontSize:15,margin:'0 0 8px'}}>عقل الخبر قبل وبعد الإصدار</h3>
      <p style={{lineHeight:1.7}}>موعد الإعلان: {dateLabel(Number(highlighted.time))} الإمارات · المصدر: {String(highlighted.source||'غير موثق')}</p>
      <p>المتوقع: <b>{review.forecast||'غير متاح'}</b> · السابق: <b>{review.previous||'غير متاح'}</b> · الفعلي: <b>{review.actual??(review.released?'في انتظار المصدر':'لم يصدر بعد')}</b></p>
      {review.latestActual&&review.latestActual!==review.actual&&<p>الرقم الحالي لدى المصدر: {review.latestActual} · تغير عن أول رصد؛ الأصل محفوظ.</p>}
      <small>{review.consensusAt!=null?'رُصد التوقع قبل الموعد في '+captureLabel(review.consensusAt):'لم يُحفظ توقع موثوق قبل الموعد'} · {review.actualCapturedAt!=null?'أول رصد للنتيجة بهذا المتصفح: '+captureLabel(review.actualCapturedAt):'وقت استلام نتيجة موثق غير متاح'}</small>
      {preHypothesis&&<div style={{padding:9,border:'1px solid #8f7531',borderRadius:8,margin:'8px 0'}}>
       <b>{preHypothesis.label}</b><p>{preHypothesis.reason}</p><small>ترجيح اقتصادي بحثي غير مؤهل تاريخيًا؛ السعر سياق ثانوي وليس تصويتًا أو شرطًا. لا نعرض احتمال نجاح غير مقاس.</small>
      </div>}
      <section style={{border:'1px solid #34505a',borderRadius:8,padding:9,margin:'10px 0'}}>
       <b>مصادر التوقعات المستقلة قبل الخبر</b>
       <p><a href={FORECAST_SOURCES.inflation.url} target="_blank" rel="noopener noreferrer">{FORECAST_SOURCES.inflation.name}</a> · {forecasts?.status==='available'?'جلب مؤكد':forecasts?.status==='stale'?'آخر نسخة قديمة':forecasts?.status==='saved_snapshot'?'لقطة رسمية محفوظة؛ تعذر الجلب المباشر':'غير متصل بعد'}</p>
       {forecasts?.estimates.map(r=><p key={r.period+r.basis} style={{fontSize:12}}>الفترة {r.period} · {r.basis} · CPI {r.cpi??'—'}% · Core CPI {r.coreCpi??'—'}% · PCE {r.pce??'—'}% · Core PCE {r.corePce??'—'}% · تاريخ تحديث المصدر {r.updatedDate} · جلب {captureLabel(r.fetchedAt)}</p>)}
       {independent?<p>تقدير مطابق لنفس الفترة والوحدة مقابل الإجماع: {independent.diff.toFixed(3)} نقطة مئوية · فرضية مفاجأة وليست نتيجة فعلية.</p>:<small>لا نقارن الأرقام تلقائيًا ما لم يذكر التقويم فترة المؤشر ووحدته بوضوح.</small>}
       {([FORECAST_SOURCES.rates,FORECAST_SOURCES.jobs,FORECAST_SOURCES.growth]).map(s=><p key={s.url} style={{fontSize:12}}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> · {s.note}</p>)}
      </section>
      {preKey&&Array.isArray(checkpoints[preKey])&&checkpoints[preKey].length>0&&<p style={{fontSize:12}}>قراءات فعلية قبل الخبر (محليًا): {checkpoints[preKey].map(c=>c.minutes+'د: '+c.hypothesis.side+' · '+captureLabel(c.capturedAt)).join(' / ')}. تُحفظ أول قراءة في نافذة كل توقيت، ولا يتم اختلاق التوقيتات الفائتة.</p>}
      {!review.released?<div style={{lineHeight:1.7}}>
        <p>{review.backdrop.label} · {review.backdrop.reason}</p>
        <p>{review.macro.higher} / {review.macro.lower}</p>
        <small>إذا طابق الفعلي المتوقع، لا نفترض حركة محددة. اتجاه BTC قد يختلف، والمعلومة قد تكون مسعّرة بالفعل.</small>
      </div>:<div style={{lineHeight:1.7}}>
        <p>{review.surprise?('الفعلي ناقص المتوقع: '+(review.surprise.diff>=0?'+':'')+Number(review.surprise.diff.toFixed(6))+' '+review.surprise.unit):'مفاجأة الخبر غير قابلة للقياس'} · {review.consensusVerified?'توقع محفوظ قبل النشر':'مقارنة غير مثبتة وقت الإصدار'}</p>
        <p>أثر اقتصادي محتمل: USD {review.usd} · XAU {review.gold} · BTC {review.btc}</p>
        <small>{review.note}{simultaneous?' · إصدارات متزامنة؛ لا يمكن عزل سبب الحركة.':''}{feedStale?' · تغذية الأخبار متأخرة؛ لا نعتبر القيم تحديثًا جديدًا.':''}</small>
      </div>}
      <div style={{overflowX:'auto'}}>
       <table style={{minWidth:450,width:'100%',textAlign:'right',fontSize:12,borderCollapse:'collapse'}}>
       <thead><tr>{(review.released?['السوق / المصدر','1د','5د','15د']:['السوق / المصدر','حركة آخر 5د مغلقة قبل الإصدار']).map(v=><th key={v} style={{padding:6,borderBottom:'1px solid #34505a'}}>{v}</th>)}</tr></thead>
       <tbody>{markets.map(m=>{
        const pre=preEventPrice({...m,eventTime:Number(highlighted.time),now});
        const rows=observeEventReactions({...m,eventTime:Number(highlighted.time),now});
        const percent=(v:number)=>((v>=0?'+':'')+v.toFixed(3)+'%');
        return <tr key={m.asset}><td style={{padding:6}}>{m.asset} · {m.source||'لا مصدر M1 مؤكد'}</td>
         {review.released?rows.map(r=><td key={r.minutes} style={{padding:6}}>{r.state==='OBSERVED'&&r.percent!=null?percent(r.percent):r.state==='PENDING'?'لم تكتمل':'غير متاح'}</td>):<td style={{padding:6}}>{pre?percent(pre.percent):'غير متاح'}</td>}
        </tr>;
       })}</tbody>
       </table>
      </div>
      <small style={{display:'block',marginTop:7,color:'#f2d38a',lineHeight:1.7}}>الرصد من فتح دقيقة الموعد إلى إغلاق الأفق المكتمل؛ بيانات مرجعية ليست تنفيذًا، ولا تعني أن الخبر وحده سبب الحركة. لا نستبدل DXY بزوج عملات آخر. حفظ أول نتيجة وآخر توقع قبل الموعد محلي في هذا المتصفح فقط؛ لا يُعاد اختلاق تاريخ لم يُرصد. قد تتأخر التغذية، ولا وعد أو أمر تداول.</small>
    </section>}
    {preLean?.visible&&<div className={'news-prebias-detail news-prebias-'+preLean.side.toLowerCase()} role="status">
      <div className="news-prebias-top">
        <strong>ترجيح الذهب قبل الخبر بـ{preLean.minutesLeft} دقيقة: {preLabel}</strong>
        <small>{preLean.quality==='STRONG'?'توافق حركة مرتفع':preLean.quality==='MEDIUM'?'توافق حركة متوسط':'بيانات غير كافية'}</small>
      </div>
      <p>{preLean.reason} · {preLean.evidence}</p>
      <small>ترجيح من حركة XAUUSD قبل الإصدار، وليس توقعًا لرقم الخبر أو ضمانًا لحركة الذهب بعده. لا يستخدم Actual المستقبلي ولا يفعّل صفقة.</small>
    </div>}
    {remainingAlerts.length>0&&<details className="news-all-details">
      <summary>باقي أخبار الـ24 ساعة ({remainingAlerts.length}) {next&&highlighted!==next?'· أقرب خبر بعد '+timeLeft(Number(next.time),now):''}</summary>
      <div className="news-eight-hour">
        {remainingAlerts.map((e:any)=><NewsEventCard key={e.id||e.name+e.time} event={e} now={now}/>)}
      </div>
    </details>}
    {recent.filter(e=>e!==highlighted).length>0&&<details className="news-all-details">
       <summary>أخبار اليوم بعد موعد صدورها ({recent.filter(e=>e!==highlighted).length})</summary>
       <div className="news-post-release">{recent.filter(e=>e!==highlighted).map((e:any)=><span key={e.id||e.name+e.time}>
         {e.name}: الفعلي {e.actual||'قيد التحديث'} · المتوقع {e.forecast||'—'}
       </span>)}</div>
     </details>}
    {typeof highlighted?.scheduleSnapshot==='string'&&<p className="news-ticker-caveat">موعد رسمي محفوظ بتاريخ {highlighted.scheduleSnapshot}؛ قابل للمراجعة. لا توجد نتيجة فعلية متصلة لهذا الموعد.</p>}
    {feed?.sourceStatus==='schedule_only'&&<p className="news-ticker-caveat">{feed.warning}</p>}
    <a href="/news-calendar" className="workspace-scalp-link">تقويم 2027 الرسمي ↗</a>
    <p className="news-ticker-caveat">{outlook.disclaimer}</p>
    </div>
  </details>;
}
