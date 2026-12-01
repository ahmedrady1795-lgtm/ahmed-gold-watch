'use client';
import {useMemo} from 'react';
import {analyzeIctH4,type IctDecision} from '../lib/ict-h4-context';
const fmt=(v:number)=>v.toFixed(2);
export default function IctH4Chart({hours,now,asset,source,decision}:{hours:unknown;now:number;asset:'GOLD'|'BTC';source?:string;decision?:IctDecision}){
 const s=useMemo(()=>analyzeIctH4(hours,now),[hours,now]);
 const side=(v:string)=>v==='BUY'?'صاعد':v==='SELL'?'هابط':'غير محسوم';
 const color=(v:string)=>v==='BUY'?'#38c8b4':v==='SELL'?'#f16676':'#a3aeb9';
 if(!s.h4.length)return <section dir="rtl" style={{padding:12}}><b>H4 · ICT / SMC</b><p>{s.reason} · {s.h4.length} شمعة كاملة</p></section>;
 const rows=s.h4.slice(-32),sc=s.scenario,W=640,H=500,L=18,R=508,T=30,B=454,split=350;
 const zones=[...s.supply,...s.demand].filter(z=>z.frame!=='H1'||sc?.entry===z).slice(0,6);
 const rangeLevels=s.bias==='WAIT'&&rows.length?[{price:Math.max(...rows.slice(-12).map(b=>b.high)),label:'RANGE HIGH'},{price:Math.min(...rows.slice(-12).map(b=>b.low)),label:'RANGE LOW'}]:[];
 const visibleLevels=[...s.levels.filter(l=>l.label.includes('EQ')||l.label.includes('PW')).slice(-3),...s.structuralExtremes,...rangeLevels];
 const values=[...rows.flatMap(b=>[b.low,b.high]),...zones.flatMap(z=>[z.low,z.high]),...visibleLevels.map(l=>l.price),...(s.fib?[s.fib.low,s.fib.high]:[]),...(sc?[sc.invalidation,...sc.targets.map(t=>t.price)]:[])];
 const low=Math.min(...values),high=Math.max(...values),pad=Math.max((high-low)*.07,.01);
 const py=(v:number)=>T+(high+pad-v)/(high-low+2*pad)*(B-T);
 const px=(i:number)=>L+(i+.5)*(split-L)/rows.length;
 const xAt=(time:number)=>{const i=rows.findIndex(b=>b.time===time);return i<0?null:px(i);};
 const bw=Math.max(3,Math.min(10,(split-L)/rows.length*.65));
 const line=(p:number,label:string,c:string,dash?:string)=><g key={label+p}><line x1={L} x2={R} y1={py(p)} y2={py(p)} stroke={c} strokeOpacity=".7" strokeDasharray={dash}/><text x={R+4} y={py(p)+3} fill={c} fontSize="10">{label} {fmt(p)}</text></g>;
 const lastX=px(rows.length-1);
 const leg=sc?[(sc.entry.low+sc.entry.high)/2,sc.targets[0].price,...(sc.targets.length>1?[sc.targets.at(-1)!.price]:[])]:[];
 return <section dir="rtl" style={{border:'1px solid #37515e',borderRadius:10,padding:8,background:'#101824',color:'#dce5eb'}} aria-label="تحليل هيكلي H4">
  <div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><b dir="ltr">{asset==='GOLD'?'XAUUSD':'BTCUSD'} · H4 ICT / SMC</b><b style={{color:color(s.bias)}}>الاتجاه الخارجي: {s.bias==='WAIT'?'نطاق / غير محسوم':side(s.bias)}</b></div>
  <small style={{display:'block'}}>{s.ready?(s.biasBasis==='CONFIRMED_SWINGS'?'هيكل قمم وقيعان مؤكدة':s.biasBasis==='BOS_CHOCH'?'كسر هيكلي مؤكد':'لا كسر هيكلي؛ نطاق مراقبة'):'عرض تاريخي فقط · '+s.reason} · {s.h4.length} H4</small>
  <small>H1 الداخلي: {side(s.internalBias)} · {source||'مصدر الشموع'} · إغلاق {new Date(s.asOf!).toISOString().slice(0,16).replace('T',' ')} UTC</small>
  <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="شموع H4 حقيقية ومناطق ومسار مشروط غير مؤكد" direction="ltr">
   {[0,1,2,3,4].map(i=>{const v=low+(high-low)*i/4;return <g key={i}><line x1={L} x2={R} y1={py(v)} y2={py(v)} stroke="#26333f"/><text x={R+4} y={py(v)-5} fill="#8193a2" fontSize="10">{fmt(v)}</text></g>})}
   {zones.map(z=><g key={z.frame+z.kind+z.side+z.at}><rect x={L} y={py(z.high)} width={R-L} height={Math.max(1,py(z.low)-py(z.high))} fill={color(z.side)} fillOpacity=".09" stroke={color(z.side)} strokeOpacity=".42"/><text x={R-4} y={py(z.high)+11} textAnchor="end" fill={color(z.side)} fontSize="10">{z.frame} {z.kind} {z.side==='BUY'?'DEMAND':'SUPPLY'} {fmt(z.low)}–{fmt(z.high)}</text></g>)}
   {rows.map((b,i)=><g key={b.time}><line x1={px(i)} x2={px(i)} y1={py(b.high)} y2={py(b.low)} stroke={color(b.close>=b.open?'BUY':'SELL')}/><rect x={px(i)-bw/2} y={py(Math.max(b.open,b.close))} width={bw} height={Math.max(1,Math.abs(py(b.open)-py(b.close)))} fill={color(b.close>=b.open?'BUY':'SELL')}/></g>)}
   {s.pivots.filter(p=>xAt(p.time)!==null).slice(-10).map(p=><g key={p.kind+p.time}><circle cx={xAt(p.time)!} cy={py(p.price)} r="2.4" fill="#fff"/><text x={xAt(p.time)!} y={py(p.price)+(p.kind==='HIGH'?-6:12)} fill="#fff" textAnchor="middle" fontSize="9">{p.label}</text><title>Confirmed {new Date(p.at).toISOString()}</title></g>)}
   {s.events.filter(e=>xAt(e.time)!==null).slice(-5).map(e=><g key={e.kind+e.time+e.side}><line x1={Math.max(L,xAt(e.time)!-35)} x2={xAt(e.time)!+5} y1={py(e.level)} y2={py(e.level)} stroke={color(e.side)}/><text x={xAt(e.time)!} y={py(e.level)-4} fontSize="9" fill={color(e.side)}>{e.kind}</text></g>)}
   {visibleLevels.map(l=>line(l.price,l.label,'#67bcb4','3 4'))}
   {s.fib&&line((s.fib.low+s.fib.high)/2,'EQ 50%','#c5a85e','4 4')}
   {sc&&<>{line(sc.invalidation,'INVALID',color(s.bias),'6 4')}{sc.targets.map((l,i)=>line(l.price,'TP'+(i+1),color(s.bias),'3 5'))}
    <polyline points={[[lastX,py(s.price!)],...leg.map((p,i)=>[split+35+i*48,py(p)])].map(a=>a.join(',')).join(' ')} fill="none" stroke={color(s.bias)} strokeWidth="2" strokeDasharray="7 5"/>
    {leg.map((p,i)=><circle key={i} cx={split+35+i*48} cy={py(p)} r="3" fill={color(s.bias)}/>)}</>}
   <text x={L} y={H-14} fill="#8a9caa" fontSize="10">SOLID: observed · DASHED: conditional</text>
  </svg>
  {sc?<div><b style={{color:color(s.bias)}}>{s.bias==='SELL'?'منطقة بيع مشروطة':'منطقة شراء مشروطة'} {fmt(sc.entry.low)} – {fmt(sc.entry.high)}</b><div>إلغاء السيناريو بإغلاق H4 خلف {fmt(sc.invalidation)} · الأهداف الهيكلية {sc.targets.map(t=>fmt(t.price)).join(' / ')}</div><small>الشرط: وصول ثم رفض المنطقة وتأكيد كسر داخلي موافق. المسار ليس توقعًا مؤكدًا.</small></div>:<small>{s.bias==='WAIT'?'لا اتجاه H4 مؤكد؛ حدود النطاق معروضة على الرسم.':'الاتجاه الهيكلي ظاهر؛ لا توجد منطقة وأهداف مكتملة حاليًا.'}</small>}
  {decision&&<div style={{fontSize:12,borderTop:'1px solid #37515e',paddingTop:6}}><b>القرار البحثي الموحد: {side(decision.side)}</b> · {decision.reason}<div>H4 {side(decision.h4)} / H1 {side(decision.h1)} / M5 {side(decision.m5)} / M1 {side(decision.m1)} · {decision.position}</div><small>رصد فقط، لا أمر تداول</small></div>}
  {s.internalEvents.length>0&&<small style={{display:'block'}}>آخر هيكل داخلي H1: {s.internalEvents.at(-1)!.kind} · {side(s.internalEvents.at(-1)!.side)} · {fmt(s.internalEvents.at(-1)!.level)}</small>}
  {s.fib&&<div style={{fontSize:12}}>Fib 0.618: {fmt(s.fib.f618)} · 0.705: {fmt(s.fib.f705)} · 0.786: {fmt(s.fib.f786)} {sc?.confluence?'· توافق مع المنطقة':''}</div>}
  <small>مناطق OB وFVG وسيولة القمم والقيعان تقديرات سعرية، وليست دفتر أوامر. D1 كامل: {s.d1Count}. Strong/Weak ترجيح هيكلي فقط. لا تصريح تداول.</small>
 </section>;
}
