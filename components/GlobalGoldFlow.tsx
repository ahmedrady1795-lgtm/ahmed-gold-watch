'use client';
import {useEffect,useState} from 'react';
import type {globalGoldContext} from '../lib/global-gold-flow';
type Packet=ReturnType<typeof globalGoldContext>;
const n=(v:number|null|undefined,d=0)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
export default function GlobalGoldFlow({now}:{now:number}){
 const [expanded,setExpanded]=useState(false),[packet,setPacket]=useState<Packet|null>(null);
 useEffect(()=>{
   if(!expanded)return;
   const controller=new AbortController();
   let busy=false;
   async function read(){
     if(busy||document.hidden)return;
     busy=true;try{const r=await fetch('/api/global-gold-flow',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
       if(r.ok){const j=await r.json();if(!controller.signal.aborted)setPacket(j);}
     }catch{}finally{busy=false;}
   }
   void read();const id=setInterval(read,15*60000);
   return()=>{clearInterval(id);controller.abort();};
 },[expanded]);
 const p=packet?.cot?.latest;
 const fresh=packet?.cotStatus==='PERIODIC'&&p&&now-p.at<=14*86400000&&packet.fetchedAt!=null&&now-packet.fetchedAt<=36*3600000;
 return <details className="qannas-global-flow" onToggle={e=>setExpanded(e.currentTarget.open)}>
   <summary>السيولة العالمية · COT</summary>
   {p?<><small>مراكز مديري الأموال · أسبوعي · {p.date} · {fresh?'دوري':'قديم'}</small>
    <div className="qannas-flow-numbers"><b>شراء {n(p.longPct,1)}%</b><b>بيع {n(p.longPct==null?null:100-p.longPct,1)}%</b></div>
    <small>صافي العقود {n(p.net)} · التغير الأسبوعي {n(packet?.cot?.netChange)} · المراكز المفتوحة {n(p.openInterest)}</small></>:<small>{packet?'غير متاح':'تحميل التقرير عند فتح التفاصيل'}</small>}
   <small>مراكز عقود، ليست تدفقًا لحظيًا. لا تدخل في نسبة السيولة الحية.</small>
   <small>COMEX مباشر · ETF · LBMA · SGE: غير موصولة بعد.</small>
 </details>;
}
