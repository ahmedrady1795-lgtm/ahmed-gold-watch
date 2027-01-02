'use client';

import {useEffect,useState,type ReactNode} from 'react';
import {Activity,ArrowDownLeft,ArrowUpRight,ChartNoAxesColumn,Clock3,Gauge} from 'lucide-react';
import type {SentimentReading} from '../lib/sniper-market-context';
import type {GoldLiquidityDisplay} from '../lib/gold-liquidity-meter';
import type {BtcCrossFlow} from '../lib/btc-orderflow';

type Asset='GOLD'|'BTC';
const moodText:Record<string,string>={
 'Extreme Fear':'خوف شديد',Fear:'خوف',Neutral:'حياد',Greed:'طمع','Extreme Greed':'طمع شديد'
};
const dateLabel=(t:number)=>new Date(t).toLocaleDateString('ar-EG-u-nu-latn',{day:'numeric',month:'short',timeZone:'UTC'});
const dubai=(t:number)=>new Date(t).toLocaleTimeString('en-GB',{hour12:false,timeZone:'Asia/Dubai'});
const point=(t:number,r:number)=>{
 const a=Math.PI*(1+t);
 return [120+r*Math.cos(a),112+r*Math.sin(a)];
};
function Dial({vix,value,caption}:{vix:boolean;value:number|null;caption:string}){
 const ratio=value==null?null:Math.min(1,value/(vix?50:100));
 const tones=vix?['#49d8ca','#6cdabe','#d9d581','#ffae60','#fa7181']:['#ff6378','#ff995b','#ffda7e','#93d6a8','#35e2be'];
 const ink=ratio==null?'#90a7ba':tones[Math.min(4,Math.floor(ratio*5))];
 const p=point(ratio??0,91);
 return <div className="mi-dial" role="img" aria-label={caption+' '+(value??'')}>
   <svg viewBox="0 0 240 128" aria-hidden="true">
     {tones.map((c,i)=>{
       const a=point(i/5+.008,91),b=point((i+1)/5-.008,91);
       return <path key={c} d={'M'+a.join(' ')+' A91 91 0 0 1 '+b.join(' ')}
         stroke={ratio==null?'#304759':c} strokeWidth="11" fill="none"/>;
     })}
     {Array.from({length:41},(_,i)=>{
       const a=point(i/40,79),b=point(i/40,i%5?76:72);
       return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={i%5?'#3e586a':'#90a7b7'} strokeWidth="1.2"/>;
     })}
     {ratio!=null&&<g><circle cx={p[0]} cy={p[1]} r="11" fill={ink} opacity=".24"/>
       <circle cx={p[0]} cy={p[1]} r="7.5" fill="#0c1b27" stroke="#fff" strokeWidth="3"/>
       <circle cx={p[0]} cy={p[1]} r="3.7" fill={ink}/></g>}
   </svg>
   <div className="mi-figure"><strong dir="ltr">{value==null?'—':vix?value.toFixed(2):value}</strong>
     <b style={{color:ink}}>{caption}</b></div>
   <span className="mi-left">{vix?'0':'خوف'}</span><span className="mi-right">{vix?'50+':'طمع'}</span>
 </div>;
}
function History({rows,vix}:{rows:NonNullable<SentimentReading['history']>;vix:boolean}){
 const [inspect,setInspect]=useState<number|null>(null);
 const last=rows.at(-1)!;
 const item=rows.find(x=>x.at===inspect)??last;
 const vs=rows.map(x=>x.value),low=Math.min(...vs),high=Math.max(...vs);
 const ys=vs.map(x=>high===low?14:24-20*(x-low)/(high-low));
 const dx=110/(rows.length-1);
 const delta=+(last.value-rows[rows.length-2].value).toFixed(2);
 return <div className="mi-history" onMouseLeave={()=>setInspect(null)} onBlur={()=>setInspect(null)}>
   <div dir="ltr" className="mi-spark" aria-label="آخر القراءات اليومية">
     <svg viewBox="0 0 120 28" aria-hidden="true">
       <polyline points={ys.map((y,i)=>(5+i*dx)+','+y).join(' ')} stroke="#7bbde9" strokeWidth="1.8" fill="none" strokeLinejoin="round"/>
       {ys.map((y,i)=><circle key={i} cx={5+i*dx} cy={y} r={rows[i].at===item.at?3.6:1.9} fill={rows[i].at===item.at?'#ffdc8e':'#89c0de'}/>)}
     </svg>
     {rows.map(x=><button type="button" key={x.at} aria-label={dateLabel(x.at)+' · '+x.value}
       onMouseEnter={()=>setInspect(x.at)} onFocus={()=>setInspect(x.at)} onClick={()=>setInspect(x.at)}/>)}
   </div>
   <span>{inspect==null?'عن السابق':dateLabel(item.at)} <b dir="ltr">{inspect==null?(delta>0?'+':'')+delta:vix?item.value.toFixed(2):item.value}</b></span>
 </div>;
}
function valid(s:SentimentReading|null|undefined,asset:Asset,now:number){
 return s?.available&&s.asset===asset&&s.kind===(asset==='GOLD'?'VIX_DAILY':'CRYPTO_FEAR_GREED')&&
   s.asOf!=null&&s.asOf>0&&s.asOf<=now&&now-s.asOf<=(asset==='GOLD'?96:36)*3600000&&
   s.value!=null&&Number.isFinite(s.value)&&s.value>=0&&s.value<=100?s:null;
}
export function MarketMood({asset,current,now}:{asset:Asset;current?:SentimentReading|null;now:number}){
 const [selected,select]=useState<Asset>('BTC');
 const [extra,setExtra]=useState<SentimentReading|null>();
 const other=asset==='GOLD'?'BTC':'GOLD';
 useEffect(()=>{
   const ac=new AbortController();
   let timer:ReturnType<typeof setTimeout>;
   const poll=async()=>{
     let value:SentimentReading|null=null;
     if(!document.hidden){
       try{
         const r=await fetch('/api/market-sentiment?asset='+other,{cache:'no-store',signal:AbortSignal.any([ac.signal,AbortSignal.timeout(8000)])});
         if(r.ok)value=await r.json();
       }catch{}
       if(!ac.signal.aborted)setExtra(value);
     }
     if(!ac.signal.aborted)timer=setTimeout(poll,value?.available?900000:60000);
   };
   setExtra(undefined);void poll();
   return ()=>{ac.abort();clearTimeout(timer);};
 },[other]);
 const read=(a:Asset)=>valid(a===asset?current:extra,a,now);
 const s=read(selected),vix=selected==='GOLD',value=s?.value??null;
 const loading=(selected===asset?current:extra)===undefined;
 const caption=value==null?loading?'جارٍ التحديث':'غير متاح':vix?
   (value>=25?'تقلب مرتفع':'تقلب السوق'):moodText[s?.classification??'']??'من 100';
 return <section className="mi-card mi-mood" aria-label="مزاج السوق" data-mood={selected}>
   <div className="mi-head"><b><Gauge size={16}/>{vix?'تقلب السوق':'الخوف والطمع'}</b><small>{vix?'الأسهم الأمريكية':'الكريبتو'}</small></div>
   <Dial value={value} vix={vix} caption={caption}/>
   {s?.history&&s.history.length>1&&<History key={selected} rows={s.history} vix={vix}/>}
   <div className="mi-foot">
     <a dir="ltr" href={vix?'https://www.cboe.com/tradable_products/vix/':'https://alternative.me/crypto/fear-and-greed-index/'} target="_blank" rel="noopener noreferrer">{vix?'Cboe · VIX':'Alternative.me'} ↗</a>
     <span>{s?.asOf?(vix?'إغلاق ':'يومي · ')+dateLabel(s.asOf):'لا قراءة حديثة'}</span>
   </div>
   <div className="mi-tabs" role="group" aria-label="اختيار مؤشر المزاج">
     {(['BTC','GOLD'] as const).map(a=><button key={a} type="button" aria-pressed={selected===a} onClick={()=>select(a)}>
       {a==='GOLD'?'VIX':'خوف وطمع'} <b dir="ltr">{read(a)?.value??'—'}</b></button>)}
   </div>
 </section>;
}
function Split({buy,muted=false}:{buy:number;muted?:boolean}){
 return <div className="mi-split" data-muted={muted} dir="ltr">
   <div><b><ArrowDownLeft size={15}/>{100-buy}%</b><span>بيع</span></div>
   <div><b>{buy}%<ArrowUpRight size={15}/></b><span>شراء</span></div>
   <div className="mi-stripe"><i style={{width:buy+'%'}}/></div>
 </div>;
}
function FlowHead({state,name}:{state:string;name:string}){
 return <div className="mi-head"><b><Activity size={16}/>{name}</b><small>{state}</small></div>;
}
export function GoldPulse({data,open,count,children}:{data:GoldLiquidityDisplay;open:boolean;count:number;children:ReactNode}){
 const [seconds,setSeconds]=useState(0);
 const last=data.displayStatus==='LAST';
 const live=open&&!last&&data.liveSources>0;
 const sample=live?data.pressureWindows?.find(w=>w.seconds===seconds):null;
 const selected=live&&seconds!==0;
 const buy=selected?sample?.buyPct:data.buyPct;
 const stamp=selected?sample?.asOf:data.asOf;
 const status=!open?'السوق مغلق':last?'آخر عيّنة':data.state==='CONFLICT'?'تعارض المصادر':
   data.displayStatus==='PARTIAL'?'جزئية':live?'مباشرة':'بانتظار البيانات';
 return <>
   <FlowHead name="سيولة الذهب" state={status}/>
   {live&&<div className="mi-tabs mi-periods" role="group" aria-label="نافذة قياس السيولة">
    {[0,5,15,30,60].map(n=><button type="button" key={n} onClick={()=>setSeconds(n)} aria-pressed={seconds===n}>{n?n+'ث':'الكل'}</button>)}
   </div>}
   {buy!=null?<Split buy={buy} muted={last}/>:<div className="mi-empty"><Clock3 size={18}/>{selected?'لا عيّنة كافية لهذه المدّة':open?'لا توجد تنفيذات حديثة':'تتجدد القراءة عند فتح السوق'}</div>}
   <div className="mi-foot"><span>{last?'محفوظة':<><bdi dir="ltr">{selected?sample?.sources.length??0:data.liveSources}/{count}</bdi> مصادر</>}</span>
    <span>{stamp!=null?<>{last?dateLabel(stamp+14400000)+' · ':''}<bdi dir="ltr">{dubai(stamp)}</bdi> الإمارات</>:'عقود الذهب وPAXG'}</span></div>
   {live&&<small className="mi-note">عيّنة تنفيذ من عقود الذهب وPAXG</small>}
   {children}
 </>;
}
export function BitcoinPulse({flow}:{flow:BtcCrossFlow|null}){
 const rows=(flow?.venues??[]).filter(v=>v.trades>=8&&Number.isFinite(v.deltaPct)&&Math.abs(v.deltaPct)<=100);
 return <section className="mi-card mi-flow" aria-label="سيولة البيتكوين">
   <FlowHead name="سيولة البيتكوين" state={flow?.consensus==='CONFLICT'?'تعارض المنصات':rows.length===2?'منصّتان':rows.length?'جزئية':'بانتظار البيانات'}/>
   {rows.length===0&&<div className="mi-empty"><ChartNoAxesColumn size={18}/>لا توجد عيّنة حديثة كافية</div>}
   {rows.map(v=><div key={v.source}>
     <div className="mi-foot"><b dir="ltr">{v.source.split(' ')[0]}</b><span>{v.trades} تنفيذ · <bdi>{dubai(v.asOf)}</bdi></span></div>
     <Split buy={Math.round((100+v.deltaPct)/2)}/>
   </div>)}
   <details className="qannas-flow-venues"><summary>طريقة حساب السيولة</summary>
     <small>حصة الشراء والبيع من حجم الصفقات المنفذة في عيّنة ١٠ ثوانٍ لكل منصة. التوقيت بتوقيت الإمارات. هذه النسب لا تقيس عمق دفتر الأوامر.</small>
   </details>
 </section>;
}
