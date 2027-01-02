'use client';

import {useEffect,useRef,useState,type ReactNode,type PointerEvent,type KeyboardEvent} from 'react';
import {CandlestickChart,Maximize2,Minimize2,Pin,PinOff} from 'lucide-react';
import {chartWindows,findBar,type ChartBar,type ChartWindow} from '../lib/chart-explorer';
import type {qannasChartGeometry} from '../lib/qannas-chart-geometry';

type Props={
 children:ReactNode;asset:'GOLD'|'BTC';bars:ChartBar[];available:number;
 geometry:ReturnType<typeof qannasChartGeometry>;stride:number;lo:number;hi:number;
 windowSize:ChartWindow;setSize:(count:ChartWindow)=>void;
 showAverages:boolean;toggleAverages:()=>void;averagesReady:boolean;
};
const fmt=(p:number)=>p.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const clock=(t:number)=>new Date(t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dubai'});
const date=(t:number)=>new Date(t).toLocaleDateString('ar-EG-u-nu-latn',{timeZone:'Asia/Dubai',day:'numeric',month:'short'});

export default function ChartExplorer(p:Props){
 const [cursor,setCursor]=useState<number|null>(null);
 const [pinned,pin]=useState(false);
 const [wide,expand]=useState(false);
 const box=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const down=useRef<{x:number;y:number}|null>(null);
 const {W,H,left,plotTop,plotBottom,end}=p.geometry;
 const index=p.bars.findIndex(b=>b.time===cursor);
 const bar=index>=0?p.bars[index]:p.bars.at(-1);
 const active=index>=0&&!!bar;
 const change=bar?Number((100*(bar.close-bar.open)/bar.open).toFixed(2)):0;
 const priceY=bar?plotTop+(p.hi-bar.close)/(p.hi-p.lo)*(plotBottom-plotTop):0;
 const priceX=left+(index+.5)*p.stride;
 const clear=()=>{pin(false);setCursor(null)};
 useEffect(()=>{if(cursor!==null&&index<0)clear()},[cursor,index]);
 useEffect(()=>{clear()},[p.asset]);
 useEffect(()=>{
   if(!wide)return;
   const prev=document.body.style.overflow;
   document.body.style.overflow='hidden';
   const esc=(e:globalThis.KeyboardEvent)=>{
     if(e.key==='Escape'){expand(false);trigger.current?.focus();}
   };
   document.addEventListener('keydown',esc);
   return ()=>{document.removeEventListener('keydown',esc);document.body.style.overflow=prev};
 },[wide]);
 const locate=(e:PointerEvent<HTMLDivElement>)=>{
   const rect=e.currentTarget.querySelector('svg')?.getBoundingClientRect();
   if(!rect||!rect.width||!rect.height)return -1;
   const y=(e.clientY-rect.top)*H/rect.height;
   return y<plotTop||y>plotBottom?-1:findBar((e.clientX-rect.left)*W/rect.width,left,p.stride,p.bars.length);
 };
 const move=(e:PointerEvent<HTMLDivElement>)=>{
   if(pinned&&e.pointerType==='mouse')return;
   if(e.pointerType!=='mouse'&&!down.current)return;
   setCursor(p.bars[locate(e)]?.time??null);
 };
 const release=(e:PointerEvent<HTMLDivElement>)=>{
   const before=down.current;down.current=null;
   if(!before||!e.isPrimary)return;
   const selected=p.bars[locate(e)];
   if(!selected){clear();return;}
   if(pinned&&selected.time===cursor&&Math.hypot(e.clientX-before.x,e.clientY-before.y)<6){clear();return;}
   pin(true);setCursor(selected.time);
 };
 const key=(e:KeyboardEvent<HTMLDivElement>)=>{
   if(!p.bars.length)return;
   if(e.key==='Escape'){clear();return;}
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   const last=p.bars.length-1;
   const next=e.key==='Home'?0:e.key==='End'?last:(index<0?last:index)+(e.key==='ArrowLeft'?-1:1);
   setCursor(p.bars[Math.max(0,Math.min(last,next))].time);pin(true);
 };
 return <section className="cx" data-expanded={wide} aria-label="أدوات الشارت">
   <div className="cx-tools">
     <b className="cx-title" dir="ltr"><CandlestickChart size={18}/>{p.asset==='GOLD'?'XAU/USD':'BTC/USD'} <em>M5</em></b>
     <div className="cx-zoom" role="group" aria-label="عدد الشموع المعروضة" dir="ltr">
       {chartWindows.map((n,i)=><button type="button" key={n} aria-pressed={p.windowSize===n}
         onClick={()=>{clear();p.setSize(n)}} disabled={i>0&&p.available<=chartWindows[i-1]&&p.windowSize!==n}
         title={'آخر '+n+' شمعة مغلقة بحد أقصى'}>{n}</button>)}
     </div>
     <button type="button" className="cx-ema" aria-pressed={p.showAverages} dir="ltr"
       title="المتوسط المتحرك الأسي للإغلاق على ٩ و٢١ شمعة" onClick={p.toggleAverages}>
       EMA <i/>9 <i/>21
     </button>
     <button className="cx-full" ref={trigger} type="button" aria-pressed={wide} onClick={()=>expand(!wide)}
       aria-label={wide?'تصغير الشارت':'توسيع الشارت'} title={wide?'تصغير الشارت':'توسيع الشارت'}>
       {wide?<Minimize2 size={17}/>:<Maximize2 size={17}/>}
     </button>
   </div>
   <div className="cx-quote" data-active={active} data-up={change>=0}>
     <button type="button" className="cx-time" disabled={!bar} title={pinned?'إلغاء التثبيت':'تثبيت الشمعة'}
       aria-pressed={pinned} onClick={()=>{if(pinned)clear();else if(bar){pin(true);setCursor(bar.time);box.current?.focus({preventScroll:true});}}}>
       {pinned?<PinOff size={13}/>:<Pin size={13}/>}
       {bar?<>{date(bar.time)} <bdi>{clock(bar.time)}</bdi></>:'لا توجد شموع'}
     </button>
     {bar&&<>
       {([['فتح',bar.open],['أعلى',bar.high],['أدنى',bar.low],['إغلاق',bar.close]] as const).map(([label,value])=>
         <span key={label}>{label} <b dir="ltr">{fmt(value)}</b></span>)}
       <strong dir="ltr">{change>0?'+':''}{change.toFixed(2)}%</strong>
     </>}
   </div>
   <div className="cx-canvas" ref={box} tabIndex={0} onKeyDown={key}
     aria-label="فحص الشموع المغلقة بالسهمين الأيسر والأيمن، اضغط للتثبيت"
     onPointerDown={e=>{if(e.isPrimary&&e.button===0)down.current={x:e.clientX,y:e.clientY}}}
     onPointerLeave={e=>{if(e.pointerType==='mouse')down.current=null;if(!pinned&&!down.current)setCursor(null)}}
     onPointerMove={move} onPointerUp={release} onPointerCancel={()=>{down.current=null;clear()}}>
     {p.children}
     {active&&bar&&<div className="cx-reticle" aria-hidden="true">
       <div className="cx-vertical" style={{left:priceX/W*100+'%',top:plotTop/H*100+'%',height:(plotBottom-plotTop)/H*100+'%'}}/>
       <div className="cx-horizontal" style={{top:priceY/H*100+'%',left:left/W*100+'%',width:(end-left)/W*100+'%'}}/>
       <i style={{left:priceX/W*100+'%',top:priceY/H*100+'%'}}/>
       <b className="cx-flag" dir="ltr" style={{top:priceY/H*100+'%'}}>{fmt(bar.close)}</b>
       <b className="cx-stamp" dir="ltr" style={{left:Math.max(9,priceX/W*100)+'%'}}>{clock(bar.time)}</b>
     </div>}
   </div>
   <div className="cx-footer">
     <span>{pinned?'اضغط على الوقت لإلغاء التثبيت':active?'اضغط لتثبيت الشمعة':'حرّك المؤشر أو المس شمعة لفحصها'}</span>
     <span>{p.bars.length} شمعة مغلقة · توقيت الإمارات</span>
     {p.showAverages&&!p.averagesReady&&<span>يلزم ٢١ إغلاقًا متصلًا لاكتمال المتوسطين</span>}
   </div>
 </section>
}
