'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Activity,RefreshCw,ShieldCheck,ShieldX,MinusCircle} from 'lucide-react';
import {readModelHealth,safeCheckedAt} from '../lib/health-view';

type HealthState='ok'|'bad'|'neutral';
type HealthItem={label:string;state:HealthState;text:string};
const time=(v:number)=>new Date(v).toLocaleString('en-GB',{timeZone:'Asia/Dubai',dateStyle:'medium',timeStyle:'medium'});
const pct=(x:number)=>x.toFixed(2)+'%';

export default function HealthCenter(){
 const [h,setH]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const active=useRef<AbortController|null>(null);
 const load=useCallback(async()=>{
  if(active.current||document.visibilityState!=='visible')return;
  const controller=new AbortController();active.current=controller;setBusy(true);
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const r=await fetch('/api/health',{cache:'no-store',signal:controller.signal});
   if(!r.ok)throw new Error('HTTP '+r.status);
   const value=await r.json();
   const checked=safeCheckedAt(value?.checkedAt,Date.now());
   if(!value?.services||checked==null)throw new Error('Invalid health response');
   if(active.current===controller){setH(value);setError('');}
  }catch{
   if(active.current===controller)setError('تعذّر تحديث الفحص. آخر قراءة إن وجدت ليست تأكيدًا للحالة الآن.');
  }finally{
   clearTimeout(timer);
   if(active.current===controller){active.current=null;setBusy(false);}
  }
 },[]);
 // No interval or background wake: this page checks once when opened and
 // thereafter only on the user's visible Refresh button.
 useEffect(()=>{void load();return()=>{const c=active.current;active.current=null;c?.abort();};},[load]);

 const goldClosed=h?.session?.goldOpen===false;
 const mt5=h?.services?.mt5Bridge,quote=h?.services?.quote,market=h?.services?.market,bg=h?.services?.background;
 const safety=h?.services?.adminSafety,ref=h?.session?.reference;
 const models=(['mlM1','mlM5','neural'] as const).map(key=>({
  name:key==='mlM1'?'ML M1':key==='mlM5'?'ML M5':'Neural AI',
  ...readModelHealth(h?.services?.ai?.models?.[key])
 }));
 const readyCount=models.filter(m=>m.ready).length,configuredCount=models.filter(m=>m.configured).length;
 const items:HealthItem[]=[
  {label:'السعر المرجعي',state:quote?.ok===true&&quote?.marketStatus==='live'&&!goldClosed?'ok':'neutral',text:quote?.ok===true?(goldClosed?'آخر سعر · السوق مغلق':quote?.marketStatus==='live'?'سعر حديث':'مصدر متصل · الحداثة غير مؤكدة'):'غير متحقق'},
  {label:'الشموع',state:market?.pricesReady===true?'ok':'neutral',text:market?.pricesReady===true?'بيانات متاحة':'لا بيانات مؤكدة'},
  {label:'MT5 Tick',state:mt5?.fresh===true?'ok':'neutral',text:mt5?.fresh===true?'حديث':'غير متصل أو قديم'},
  {label:'MT5 Candles',state:mt5?.candlesFresh===true?'ok':'neutral',text:mt5?.candlesFresh===true?'حديثة':'غير متصلة أو قديمة'},
  {label:'DXY / العوائد',state:bg?.configured===true&&bg?.state==='ready'?'ok':'neutral',text:bg?.configured===true?(bg?.state==='ready'?'متاح':'غير مؤكد'):'لا يوجد مصدر مربوط'},
  {label:'Backtest · Binance',state:'neutral',text:h?.services?.backtest?.configured===true?'مرجع بديل، ليس Exness':'غير مربوط'},
  {label:'Kill Switch',state:safety?.killSwitch===true?'ok':'neutral',text:safety?.killSwitch===true?'الحماية مفعّلة':safety?.killSwitch===false?'غير مفعّلة':'غير مؤكدة'},
  {label:'تنفيذ MT5',state:mt5?.executionEnabled===false?'ok':'neutral',text:mt5?.executionEnabled===false?'مغلق':mt5?.executionEnabled===true?'مفعّل في الإعدادات':'غير مؤكد'}
 ];
 const banner=error?'تعذّر الفحص الحالي':!h?'جارٍ فحص النظام':h?.status==='healthy'
  ?(goldClosed?'الخدمة متاحة · الذهب مغلق':'الخدمة متاحة')
  :h?.status==='degraded'?'الخدمة متاحة · بعض النماذج أو المصادر غير مؤهلة':'الحالة تحتاج مراجعة';
 return <section className="panel" dir="rtl">
  <div className="panelhead">
   <div><span className="eyebrow">SYSTEM HEALTH</span><h2>حالة العقول ومصادر البيانات</h2></div>
   <button className="iconbutton" onClick={load} disabled={busy}><RefreshCw size={16}/>{busy?'فحص…':'فحص الآن'}</button>
  </div>
  <div className={'healthbanner '+(error?'degraded':h?.status==='healthy'?'healthy':h?.status==='degraded'?'degraded':'halted')}><Activity/><strong>{banner}</strong></div>
  {error&&<div role="alert" className="rule compact">{error}</div>}
  {h?.checkedAt&&<p style={{fontSize:13,color:'#b5c9d8'}}>آخر قراءة: {time(h.checkedAt)} بتوقيت الإمارات {error?'· غير محدثة':''}</p>}
  <p style={{fontSize:14,color:'#f2d38a',lineHeight:1.8}}>النماذج المؤهلة حسب الفحص: {h?readyCount:'—'} من {h?configuredCount:'—'} مكوّنة. اتصال HTTP وحده لا يعني نجاح النموذج أو صلاحية الدخول.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(230px,1fr))',gap:10,margin:'16px 0'}}>
   {models.map(m=><article key={m.name} style={{border:'1px solid #254251',borderRadius:12,padding:12,background:'#0e202c',minWidth:0}}>
    <strong style={{fontSize:17}}>{m.name}</strong>
    <p style={{color:m.ready&&!error?'#70dfbb':'#f2d38a',fontSize:14}}>{m.ready?'مؤهل حسب التقييم':m.serviceOk?'متصل · غير مؤهل':m.configured?'المصدر غير متاح':'غير مربوط / غير مؤكد'} · {m.status}</p>
    {m.evidence&&<div style={{fontSize:13,lineHeight:1.7,color:'#bbcad9'}}>
     <p>{m.evidence.scope==='BTC_ONLY'?'اختبار البيتكوين فقط، ليس الذهب':'نطاق الاختبار غير مؤكد'}<br/>محسوم {m.evidence.evaluated} · مختار {m.evidence.selected}</p>
     <p>دقة {pct(m.evidence.accuracy)} مقابل مرجع الحالات نفسها {pct(m.evidence.baseline)}<br/>فرق الدقة {m.evidence.liftPctPoints>0?'+':''}{m.evidence.liftPctPoints.toFixed(2)} نقطة</p>
    </div>}
    {m.collectingSamples!=null&&<p style={{fontSize:13,color:'#bbcad9'}}>عينات تجميع {m.collectingSamples}؛ لا تقييم مؤهل بعد.</p>}
    <small style={{overflowWrap:'anywhere',color:'#bbcad9'}}>{m.reason}</small>
   </article>)}
  </div>
  {goldClosed&&<p className="rule compact">الذهب مغلق وفق مرجع مواعيد السوق{typeof ref?.nextFullAt==='number'&&Number.isFinite(ref.nextFullAt)?' · الفتح المرجعي '+time(ref.nextFullAt)+' الإمارات':''}. لا يُعد غياب Tick في الإغلاق عطلًا.</p>}
  {typeof ref?.sourceUrl==='string'&&ref.sourceUrl.startsWith('https://get.exness.help/')&&<p><a href={ref.sourceUrl} target="_blank" rel="noopener noreferrer">المصدر الرسمي لمواعيد Exness ↗</a></p>}
  <div className="healthgrid" style={{margin:'14px 0'}}>
   {items.map(item=>{const Icon=item.state==='ok'&&!error?ShieldCheck:item.state==='bad'&&!error?ShieldX:MinusCircle;
    return <div key={item.label} className={item.state==='ok'&&!error?'healthok':'healthneutral'}><Icon/><span>{item.label}</span><b style={{overflowWrap:'anywhere'}}>{item.text}</b></div>;
   })}
  </div>
  <p style={{fontSize:13,color:'#bbcad9',lineHeight:1.8}}>مصدر السعر: {quote?.source||'—'} · مصدر الشموع: {market?.source||'—'}. لا يغير هذا الفحص إعدادات التداول أو يرسل أوامر. التحديث عند الطلب، دون إبقاء الخدمة نشطة في الخلفية.</p>
 </section>;
}
