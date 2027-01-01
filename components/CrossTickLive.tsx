'use client';
import {useEffect,useState} from 'react';
import type {summarizeCrossTick} from '../lib/cross-asset-tick-shadow';
type Tick=ReturnType<typeof summarizeCrossTick>;
const time=(n:number|null)=>n==null?'—':new Date(n).toLocaleString('en-GB',{timeZone:'Asia/Dubai',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const percent=(v:number|null)=>v==null?'—':v.toFixed(2)+'%';
const signed=(v:number)=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(2):'—';
export default function CrossTickLive({initial}:{initial:Tick}){
 const [tick,setTick]=useState(initial),[error,setError]=useState(false);
 const [providerExpired,setProviderExpired]=useState(true);
 useEffect(()=>{
  let stopped=false,timer:ReturnType<typeof setTimeout>|null=null,controller:AbortController|null=null;
  const clear=()=>{if(timer!=null)clearTimeout(timer);timer=null};
  const schedule=()=>{clear();if(!stopped&&document.visibilityState==='visible')timer=setTimeout(()=>void load(),1500)};
  const load=async()=>{
   if(stopped||document.visibilityState!=='visible'||controller)return;
   const c=new AbortController();controller=c;
   const timeout=setTimeout(()=>c.abort(),5000);
   try{
    const response=await fetch('/api/cross-research',{cache:'no-store',signal:c.signal});
    if(!response.ok)throw Error('unavailable');
    const value=await response.json();
    if(value?.scope!=='PROSPECTIVE_REFERENCE_QUOTES_ONLY'||value.tradeAuthorized!==false||!Array.isArray(value.results)||
       !value.coverage?.rejected||typeof value.checkedAt!=='number'||!Number.isFinite(value.checkedAt)||
       value.checkedAt>Date.now()+5000||Date.now()-value.checkedAt>7000)throw Error('stale');
    if(!stopped&&controller===c){setTick(value);setError(false);}
   }catch{if(!stopped&&controller===c&&document.visibilityState==='visible')setError(true);}
   finally{clearTimeout(timeout);if(controller===c)controller=null;schedule();}
  };
  const visibility=()=>{clear();if(document.visibilityState==='visible')void load();else{controller?.abort();setError(true);}};
  document.addEventListener('visibilitychange',visibility);void load();
  return ()=>{stopped=true;clear();controller?.abort();document.removeEventListener('visibilitychange',visibility);};
 },[]);
 // A slow or hung browser request must not leave the previous alert alive.
 useEffect(()=>{
  const ttl=Math.max(0,Math.min(5000,5000-(Date.now()-tick.checkedAt)));
  const deadline=setTimeout(()=>setError(true),ttl);
  return ()=>clearTimeout(deadline);
 },[tick.checkedAt]);
 // The provider-clock deadline is independent from the HTTP receipt TTL.
 const freshUntil=tick.coverage.freshUntil;
 useEffect(()=>{
  setProviderExpired(freshUntil==null||Date.now()>freshUntil);
  if(freshUntil==null)return;
  const timer=setTimeout(()=>setProviderExpired(true),Math.max(0,freshUntil-Date.now()+1));
  return ()=>clearTimeout(timer);
 },[freshUntil,tick.checkedAt]);
 const current=!error&&!providerExpired&&freshUntil!=null&&Date.now()<=freshUntil&&
   tick.lastObservation?.current===true&&tick.status==='COLLECTING';
 const quoteCurrent=!error&&!providerExpired&&freshUntil!=null&&Date.now()<=freshUntil&&tick.status==='COLLECTING';
 return (
  <section style={{background:'#0e202c',padding:13,borderRadius:12,border:'1px solid #254251',marginBottom:22}}>
   <h2 style={{fontSize:19,marginTop:0}}>رصد بحثي مستقبلي للثواني</h2>
   <p style={{color:'#f2d38a'}}>{tick.status==='MARKET_CLOSED'?'سوق الذهب مغلق؛ لا نحتسب غياب السعر حركة بطيئة.':!quoteCurrent?'لا يوجد زوج أسعار متزامن حديث صالح للاختبار.':'يجمع ملاحظات مرجعية، وليس إشارات دخول.'}</p>
   {error&&<p role="status" style={{color:'#f2d38a'}}>تعذر التحديث؛ القراءة السابقة تاريخية الآن، لا نعرضها كرصد حالي.</p>}
   {tick.lastObservation&&<div aria-live="polite" style={{border:'1px solid '+(current?'#70dfbb':'#526678'),background:current?'#16352d':'#17232e',borderRadius:10,padding:12,margin:'12px 0',lineHeight:1.7}}>
    <strong style={{color:current?'#70dfbb':'#bbcad9'}}>{current?'رصد مبكر قيد الاختبار':'آخر رصد سابق · ليس حيًا'}</strong>
    <p style={{margin:'6px 0'}}>المتحرك أولاً: {tick.lastObservation.direction==='BTC_TO_GOLD'?'البيتكوين؛ نراقب الذهب':'الذهب؛ نراقب البيتكوين'} · {time(tick.lastObservation.issuedAt)} الإمارات</p>
    <small>ذهب: {tick.lastObservation.goldSource} · {time(tick.lastObservation.goldQuoteAt)}<br/>BTC: {tick.lastObservation.btcSource} · {time(tick.lastObservation.btcQuoteAt)}<br/>التغير المرصود في الأصل المتقدم {signed(tick.lastObservation.leaderChangeBps)} نقطة أساس، وفي الآخر {signed(tick.lastObservation.followerChangeBps)}. {current?'ننتظر نتائج الأفق القصير، لا اتجاه مؤكد ولا أمر دخول.':'هذه ملاحظة محفوظة من وقت سابق ولا تصلح كإشارة حالية.'}</small>
   </div>}
   <p style={{fontSize:13,lineHeight:1.8,color:'#bbcad9'}}>أزواج صالحة من نبضات الذهب المتاحة: {tick.coverage.acceptedPairs}/{tick.coverage.attempts} · آخر زوج: {time(tick.coverage.lastPairAt)}<br/>
    الذهب: {tick.coverage.goldSource??'—'} · BTC: {tick.coverage.btcSource??'—'} · DXY: لا تغذية متزامنة.<br/>
    عمر كل سعر ≤ 2ث، الفرق بين وقتيهما ≤ 1ث، ويتطلب Bid وAsk من نفس المورد لكل أصل. السعر الموصوف كمتأخر يُستبعد؛ ولا تُحسم النتيجة قبل مرور الأفق على ساعة المورد وساعة الرصد معًا.</p>
   <p style={{fontSize:13,color:'#bbcad9'}}>مرفوض: ناقص {tick.coverage.rejected.MISSING} · قديم {tick.coverage.rejected.STALE} · غير متزامن {tick.coverage.rejected.SKEW} · مكرر {tick.coverage.rejected.DUPLICATE}.</p>
   <div style={{overflowX:'auto'}}>
    <table style={{width:'100%',minWidth:600,borderCollapse:'collapse',textAlign:'right',fontSize:13}}>
     <thead><tr>{['المتحرك أولاً','الأفق','ملاحظات','محسومة','اتجاه صحيح','سعر قابل للمقارنة موجب','ناقص/معلق'].map(x=><th key={x} style={{padding:9,borderBottom:'1px solid #34505a'}}>{x}</th>)}</tr></thead>
     <tbody>{tick.results.map(x=><tr key={x.direction+x.seconds}><td style={{padding:8,borderBottom:'1px solid #203844'}}>{x.direction==='BTC_TO_GOLD'?'BTC':'الذهب'}</td><td>{x.seconds} ث</td><td>{x.issued}</td><td>{x.observed}</td><td>{x.hits}/{x.directional} · {percent(x.accuracyPct)}</td><td>{x.quotedPositive}/{x.observed}</td><td>{x.unknown}/{x.pending}</td></tr>)}</tbody>
    </table>
   </div>
   <p style={{fontSize:12,color:'#bbcad9',lineHeight:1.8}}>اختبار 5–120 ثانية مسبق القواعد، من دون طلب أسعار إضافي. مقارنة Bid/Ask مرجعية بعد السبريد الظاهر فقط، قبل عمولة/انزلاق/تأخير تنفيذ؛ لا تثبت صفقة أو ربحًا. السجل آخر 300 ملاحظة في ذاكرة مؤقتة تفقد عند إعادة التشغيل، لا ثبوت لميزة مستقلة، وتحتاج التغطية إلى سوق مفتوح. التحديث من الذاكرة كل 1.5 ثانية أثناء عرض الصفحة فقط؛ لا يطلب أسعارًا جديدة.</p>
  </section>
 );
}
