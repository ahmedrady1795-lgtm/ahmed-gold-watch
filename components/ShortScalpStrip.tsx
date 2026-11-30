'use client';
import type {shortScalpDisplay,liveQuoteStatus} from '../lib/short-scalp-display';
const n=(v:number|null|undefined)=>v!=null&&Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
export function LivePriceStrip({quote}:{quote:ReturnType<typeof liveQuoteStatus>}){
 return <div className="qannas-live-price" data-live={quote.ready}>
   <div><small>السعر {quote.ready?'اللحظي':'المرجعي'}</small><strong dir="ltr">{n(quote.price)}</strong></div>
   <div><b className="qannas-live-badge">{quote.ready?'LIVE':'غير حي'}</b><small>{quote.ageMs!=null&&quote.ageMs>=0?Math.floor(quote.ageMs/1000)+' ث':'—'}</small></div>
   <small className="qannas-price-source" title={quote.reason}>{quote.source||'المصدر غير متاح'} · {quote.reason}</small>
 </div>;
}
export default function ShortScalpStrip({plan}:{plan:ReturnType<typeof shortScalpDisplay>}){
 return <section className="qannas-short-scalp" aria-label="فرص السكالب القصيرة" dir="rtl">
  <header><b>فرص السكالب القصيرة</b><small>M1 / M5 · مشروطة</small></header>
  {plan.ready?<><div className="qannas-scalp-direction" data-side={plan.side}><b>{plan.side==='BUY'?'شراء BUY':'بيع SELL'} · M{plan.horizon}</b><small>تفعيل لم يُرصد بعد</small></div>
   <div className="qannas-scalp-levels"><div><small>دخول عند التفعيل</small><b dir="ltr">{n(plan.entry)}</b></div>{plan.targets.map((p,i)=><div key={p} data-kind="target"><small>TP{i+1}</small><b dir="ltr">{n(p)}</b></div>)}<div data-kind="stop"><small>SL</small><b dir="ltr">{n(plan.stop)}</b></div></div>
   <small>عائد/مخاطرة سعري {plan.rr.toFixed(2)}R · {plan.spread==null?'السبريد غير متاح؛ الربح الصافي غير مؤكد':'سبريد مرصود '+n(plan.spread)} · ليس تنفيذًا أو توصية مؤكدة</small></>:<small className="qannas-scalp-empty">{plan.reason}</small>}
 </section>;
}
