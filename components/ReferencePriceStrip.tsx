'use client';
import {validSourceTime} from '../lib/client-market-freshness';
import type {ReferencePrice} from '../lib/reference-price';
const fmt=(price:number)=>price.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const timestamp=(at:number)=>new Date(at).toLocaleString('en-GB',{timeZone:'Asia/Dubai',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
export default function ReferencePriceStrip({btc,gold,now,goldOpen,goldVerified}:{btc:ReferencePrice|null;gold:ReferencePrice|null;now:number;goldOpen:boolean;goldVerified:boolean}){
 const items=[{asset:'XAU/USD',name:'الذهب',q:gold,marketOpen:goldOpen,verified:goldVerified},{asset:'BTC/USD',name:'البيتكوين',q:btc,marketOpen:true,verified:true}];
 return <section className="qannas-reference-prices" aria-label="أسعار السوق المرجعية مستقلة عن الرسم">
  {items.map(({asset,name,q,marketOpen,verified})=>{
   const live=marketOpen&&verified&&q!=null&&validSourceTime(q.at,now,asset==='BTC/USD'?5000:10000);
   const state=!marketOpen?'CLOSED':live?'LIVE':'STALE';
   return <article key={asset} data-reference-state={state}>
    <div className="qannas-reference-identity"><b dir="ltr">{asset}</b><small>{name} · سعر مرجعي</small></div>
    <strong dir="ltr">{q?fmt(q.price):'—'}</strong>
    <div className="qannas-reference-meta">
     <span className="qannas-reference-status">{!marketOpen?'السوق مغلق':live?'لحظي · '+Math.max(0,Math.floor((now-q!.at)/1000))+'ث':'غير لحظي'}</span>
     <small>{q?timestamp(q.at)+' الإمارات · '+q.source:'لا يوجد سعر موقّت مؤكد'}</small>
    </div>
   </article>;
  })}
  <small className="qannas-reference-disclaimer">سعر مرجعي مستقل عن التحليل والشموع؛ ليس سعر تنفيذ Exness.</small>
 </section>;
}
