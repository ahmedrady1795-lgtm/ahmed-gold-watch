'use client';
import {useEffect,useState} from 'react';
import type {DecisionMarker,goldDecisionReview} from '../lib/gold-decision-review';
import type {unifiedGoldReport} from '../lib/gold-unified-decision';
import type {goldEntryTimingReport} from '../lib/gold-entry-timing';
type Packet={ok:true;scope:'PAPER_ONLY';tradeAuthorized:false;checkedAt:number;observed:number;settled:number;review:ReturnType<typeof goldDecisionReview>;unified:ReturnType<typeof unifiedGoldReport>;entryTiming?:ReturnType<typeof goldEntryTimingReport>;markers:DecisionMarker[]};
export function useGoldDecisionAudit(enabled:boolean){
 const [packet,setPacket]=useState<Packet|null>(null);
 useEffect(()=>{
  if(!enabled){setPacket(null);return;}
  const controller=new AbortController();let busy=false;
  async function poll(){if(busy||document.hidden||controller.signal.aborted)return;busy=true;
   try{const r=await fetch('/api/gold-decision-audit',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(7000)])});if(!r.ok)return;
    const p=await r.json();if(!controller.signal.aborted&&p?.ok===true&&p.scope==='PAPER_ONLY'&&p.tradeAuthorized===false&&Array.isArray(p.markers)&&Array.isArray(p.review?.sources)&&Array.isArray(p.unified?.groups))setPacket(p);
   }catch{}finally{busy=false;}
  }
  void poll();const id=setInterval(poll,15000);document.addEventListener('visibilitychange',poll);
  return()=>{controller.abort();clearInterval(id);document.removeEventListener('visibilitychange',poll);};
 },[enabled]);return enabled?packet:null;
}
const label:Record<string,string>={CONTINUATION:'استمرار الموجة',FLOW_ONLY:'السيولة',BITGET_CONFIRM:'تأكيد Bitget',PRESSURE_REVERSAL:'انعكاس الضغط',PRICE_RECLAIM:'استرداد السعر',UNIFIED:'القرار الموحد'};
export default function GoldDecisionAudit({packet,source,now}:{packet:Packet|null;source:string;now:number}){
 const r=packet?.review.sources.find(s=>s.source===source),g=packet?.unified.groups.filter(g=>g.key.startsWith(source+'|'))??[];
 const total=(k:'issued'|'firstHits'|'wrong'|'missed'|'scored')=>g.reduce((n,x)=>n+x[k],0);
 const timing=packet?.entryTiming?.groups.find(s=>s.source===source);
 const old=!!packet&&now-packet.checkedAt>45000;
 return <details dir="rtl" className="sniper-hunt-advanced">
  <summary><span>تقييم القناص · محاكاة</span><small>{packet?'صحيح '+total('firstHits')+' · خطأ '+total('wrong')+' · ضائعة '+total('missed'):'لا قراءة'}{old?' · آخر قراءة':''}</small></summary>
  <div className="qannas-audit-body">
  <small>قرارات ثابتة قبل افتتاح M5. لا صفقات حقيقية ولا إعادة حساب الإشارات القديمة.</small>
  {packet&&<><div className="qannas-audit-counts"><span>إشارات <b>{total('issued')}</b></span><span>صحيح <b>{total('firstHits')}</b></span><span>خطأ <b>{total('wrong')}</b></span><span>ضائعة <b>{total('missed')}</b></span></div>
   {r&&<div className="qannas-audit-table"><table><thead><tr><th>الاستراتيجية</th><th>العينة</th><th>ربح/خسارة R</th><th>المرجع R</th></tr></thead><tbody>{r.groups.map(x=><tr key={x.name}><td>{label[x.name]}</td><td>{x.all.n}</td><td>{x.all.n?x.all.netR.toFixed(2):'—'}</td><td>{x.all.n?x.all.baselineR.toFixed(2):'—'}</td></tr>)}</tbody></table>
   <small>المراجعة الزمنية: {r.observedDays} يوم مرصود · 10 أيام اختيار و10 أيام اختبار لاحق، 100 نتيجة على الأقل لكل فترة. {r.candidate?'مرشح بحثي: '+label[r.candidate]:'لا مرشح مثبت'}. لا ترقية تلقائية.</small></div>}
   {timing&&<small style={{display:'block'}}>اختبار توقيت السعر: {timing.paired}/{timing.observed} نافذة مزدوجة · فرق أكبر من نصف ATR قبل 30ث: {timing.earlyGap}، وقبل 10ث: {timing.lateGap}. قياس فرق السعر فقط، لا تنفيذ.</small>}
   <small>R وحدة المخاطرة؛ النتائج محاكاة بتكلفة تقديرية، وليست أرباحًا محققة.</small></>}
  </div>
 </details>;
}
