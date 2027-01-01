'use client';
import {useMemo} from 'react';
import {marketQualityBrain} from '../lib/qannas-market-quality';

const states={CLOSED:'السوق مغلق',HISTORICAL:'سجل سابق',NO_DATA:'عينة غير كافية',GAP:'فجوة / بيانات غير صالحة',STALE:'بيانات قديمة',CURRENT:'إغلاق حديث'};
const regimes={SQUEEZE:'انضغاط',TREND:'اتجاه',RANGE:'تذبذب',MIXED:'مختلط',LOW_ACTIVITY:'نشاط ضعيف'};
export default function MarketQualityBrain({now,marketOpen,historical,m1,m5,m15}:{now:number;marketOpen:boolean;historical:boolean;m1?:unknown;m5?:unknown;m15?:unknown}){
 const report=useMemo(()=>marketQualityBrain({now,marketOpen,historical,m1,m5,m15}),[now,marketOpen,historical,m1,m5,m15]);
 return <section className="qannas-quality-brain" aria-label="عقل جودة السوق" data-scope={report.scope}>
   <header><b>عقل جودة السوق</b><small>{report.currentCount}/3 حديثة</small></header>
   <div className="qannas-quality-frames">
     {report.frames.map(f=><div key={f.frame} data-quality={f.state}>
       <strong dir="ltr">{f.frame}</strong>
       <span>{states[f.state]}</span>
       <small>{f.regime?((f.state==='CURRENT'?'':'سابق: ')+regimes[f.regime]):'—'}</small>
     </div>)}
   </div>
   <details><summary>جودة الحركة والبيانات</summary>
     {report.frames.map(f=><p key={f.frame}><b dir="ltr">{f.frame}</b>{' · '+f.count+' شمعة'}
       {f.efficiency!=null?' · كفاءة الاتجاه '+Math.round(f.efficiency*100)+'%':''}
       {f.rangeRatio!=null?' · نطاق آخر 8 / السابق '+(f.rangeRatio*100).toFixed(0)+'%':''}
       {f.medianRange!=null?' · وسيط النطاق '+f.medianRange.toFixed(2):''}
     </p>)}
     <small>32 شمعة مغلقة متصلة لكل فريم. قياس ضوضاء وانضغاط من حركة سابقة فقط؛ ليس احتمال نجاح أو إذن دخول. لا نعتبر البيانات المفقودة تجميعًا.</small>
   </details>
 </section>;
}
