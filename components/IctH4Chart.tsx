'use client';
import {useId,useMemo} from 'react';
import {analyzeIctH4,type IctDecision} from '../lib/ict-h4-context';
const fmt=(v:number)=>v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const side=(v:string)=>v==='BUY'?'صاعد':v==='SELL'?'هابط':'غير محسوم';
const color=(v:string)=>v==='BUY'?'#36c5b6':v==='SELL'?'#ef646c':'#a3aeb9';
const date=(t:number)=>new Date(t).toLocaleDateString('en-GB',{day:'2-digit',month:'short',timeZone:'UTC'});
export default function IctH4Chart({hours,now,asset,source,decision}:{hours:unknown;now:number;asset:'GOLD'|'BTC';source?:string;decision?:IctDecision}){
 const uid=useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const s=useMemo(()=>analyzeIctH4(hours,now),[hours,now]);
 if(!s.h4.length)return <section dir="rtl" style={{padding:12}}><b>H4 · ICT / SMC</b><p>{s.reason} · لا توجد شموع H4 كاملة</p></section>;
 const rows=s.h4.slice(-80),sc=s.ready?s.scenario:null,W=760,H=800,L=20,R=628,T=24,B=750,split=398;
 const zones=[...s.supply.slice(0,3),...s.demand.slice(0,3)];
 if(sc&&!zones.includes(sc.entry))zones.push(sc.entry);
 const internal=[...s.supply,...s.demand].filter(z=>z.frame==='H1').slice(0,2);
 for(const z of internal)if(!zones.includes(z))zones.push(z);
 const rangeLevels=s.bias==='WAIT'?[{price:Math.max(...rows.slice(-12).map(b=>b.high)),label:'RANGE HIGH'},{price:Math.min(...rows.slice(-12).map(b=>b.low)),label:'RANGE LOW'}]:[];
 const liquidity=[...s.levels.filter(l=>l.label.includes('EQ')||l.label.includes('PW')).slice(-4),...s.structuralExtremes,...rangeLevels];
 const pivots=s.pivots.filter(p=>p.time>=rows[0].time).slice(-24);
 const events=s.events.filter(e=>e.time>=rows[0].time).slice(-7);
 const inside=s.internalEvents.filter(e=>e.kind==='CHoCH'&&e.time>=rows[0].time).slice(-2);
 const lastTarget=sc?.targets.at(-1)?.price;
 const reaction=sc&&lastTarget!=null?(sc.entry.side==='SELL'?s.demand:s.supply).find(z=>z.frame!=='H1'&&z.low<=lastTarget&&lastTarget<=z.high):undefined;
 // Optional rebound is drawn only to a distinct, observed structural level.
 const rebound=sc&&reaction&&lastTarget!=null?sc.targets.slice(0,-1).reverse().find(t=>sc.entry.side==='SELL'?t.price>reaction.high:t.price<reaction.low):undefined;
 const values=[...rows.flatMap(b=>[b.low,b.high]),...zones.flatMap(z=>[z.low,z.high]),...liquidity.map(l=>l.price),...events.map(e=>e.level),...inside.map(e=>e.level),...(s.fib?[s.fib.low,s.fib.high]:[]),...(sc?[sc.invalidation,...sc.targets.map(t=>t.price)]:[])];
 const low=Math.min(...values),high=Math.max(...values),pad=Math.max((high-low)*.07,.01);
 const py=(v:number)=>T+(high+pad-v)/(high-low+2*pad)*(B-T);
 const px=(i:number)=>L+(i+.5)*(split-L)/rows.length;
 const xAt=(time:number)=>{const i=rows.findIndex(b=>b.time===Math.floor(time/14400000)*14400000);return i<0?null:px(i);};
 const bw=Math.max(1.8,Math.min(9,(split-L)/rows.length*.68));
 const lastX=px(rows.length-1),lastPrice=s.price!;
 const labels:{price:number;label:string;ink:string;priority:number;dash?:string}[]=[
   {price:lastPrice,label:'CLOSE',ink:'#aab4c4',priority:10,dash:'2 5'},
   ...(sc?[{price:sc.invalidation,label:'INVALID',ink:color(sc.entry.side),priority:9,dash:'7 5'},...sc.targets.map((l,i)=>({price:l.price,label:'TP'+(i+1),ink:color(sc.entry.side),priority:8,dash:'4 5'}))]:[]),
   ...liquidity.map(l=>({price:l.price,label:l.label,ink:l.label.includes('SSL')||l.label.includes('L')?'#36c5b6':'#ef646c',priority:5,dash:'3 5'})),
   ...(s.fib?[{price:(s.fib.low+s.fib.high)/2,label:'EQ 50%',ink:'#c8ad70',priority:3,dash:'4 5'}]:[])
 ];
 // Prefer target/invalidation labels at identical levels; preserve their lines.
 const axis=labels.sort((a,b)=>b.priority-a.priority).filter((v,i,all)=>!all.slice(0,i).some(p=>Math.abs(py(p.price)-py(v.price))<6)).sort((a,b)=>py(a.price)-py(b.price)).map(v=>({...v,y:py(v.price)}));
 for(let i=0;i<axis.length;i++)axis[i].y=Math.max(T+9,axis[i].y,i?axis[i-1].y+19:0);
 for(let i=axis.length-1;i>=0;i--)axis[i].y=Math.min(B-9,axis[i].y,i+1<axis.length?axis[i+1].y-19:Infinity);
 const zoneLabels:number[]=[];
 const zoneY=(price:number)=>{let y=Math.max(T+12,Math.min(B-10,py(price)+12));while(zoneLabels.some(v=>Math.abs(v-y)<16)&&y<B-26)y+=17;if(zoneLabels.some(v=>Math.abs(v-y)<16))return null;zoneLabels.push(y);return y;};
 const entryX=split+58,targetX=split+155,reboundX=R-15;
 const entryPrice=sc?(sc.entry.low+sc.entry.high)/2:null;
 const pathEnabled=Boolean(sc&&entryPrice!=null&&lastTarget!=null&&decision?.stage!=='INVALIDATED');
 const routePoint=(x:number,y:number,n:number,ink:string)=><g><circle cx={x} cy={y} r="9" fill="#141925" stroke={ink} strokeWidth="1.8"/><text x={x} y={y+3.6} textAnchor="middle" fontSize="10" fill={ink} fontWeight="800">{n}</text></g>;
 return <section dir="rtl" style={{border:'1px solid #34404f',borderRadius:12,padding:10,background:'#141722',color:'#e6e9ef',overflow:'hidden'}} aria-label="تحليل هيكلي H4">
   <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap',borderBottom:'1px solid #2a303d',paddingBottom:10}} dir="ltr">
     <div><strong style={{fontSize:20}}>{asset==='GOLD'?'XAUUSD · GOLD':'BTCUSD · BITCOIN'}</strong><div style={{fontSize:11,color:'#9ba7b8'}}>4H · ICT / SMC · {date(s.asOf!)} UTC · {fmt(lastPrice)}</div></div>
     <b style={{fontSize:13,color:color(s.bias),border:'1px solid '+color(s.bias),borderRadius:6,padding:'8px 10px'}}>BIAS: {s.bias==='BUY'?'BULLISH':s.bias==='SELL'?'BEARISH':'RANGE'}</b>
   </header>
   <div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap',fontSize:11,color:'#a3aeb9',padding:'8px 0'}}><span>متصل = هيكل مؤكد · متقطع = مسار مشروط</span><span dir="ltr">① Retrace · ② Rejection · ③ Demand/Supply</span></div>
   <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="شموع H4 حقيقية، هيكل مؤكد، مناطق عرض وطلب ومسار مشروط" direction="ltr">
     <defs><clipPath id={uid+'clip'}><rect x={L} y={T} width={R-L} height={B-T}/></clipPath>
       {['BUY','SELL'].map(k=><marker key={k} id={uid+k} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill={color(k)}/></marker>)}
     </defs>
     {Array.from({length:7},(_,i)=>{const v=low+(high-low)*i/6;return <g key={i}><line x1={L} x2={R} y1={py(v)} y2={py(v)} stroke="#262c39"/><text x={R+8} y={py(v)-5} fill="#768194" fontSize="10">{fmt(v)}</text></g>})}
     {rows.map((b,i)=>{const step=Math.max(1,Math.ceil(rows.length/7));return i%step===0?<g key={b.time}><line x1={px(i)} x2={px(i)} y1={T} y2={B} stroke="#252b37"/><text x={px(i)} y={B+18} textAnchor="middle" fill="#8b96a8" fontSize="11">{date(b.time)}</text></g>:null;})}
     <g clipPath={'url(#'+uid+'clip)'}>
       {zones.map(z=>{const ink=color(z.side),selected=sc?.entry===z,y=zoneY(z.high),start=rows.findIndex(b=>b.time>=z.at),zx=z.at<=rows[0].time?L:start<0?split:px(start);return <g key={z.frame+z.kind+z.side+z.at}>
         <rect x={Math.min(zx,split)} y={py(z.high)} width={R-Math.min(zx,split)} height={Math.max(1,py(z.low)-py(z.high))} fill={ink} fillOpacity={selected ? .16 : .075} stroke={ink} strokeOpacity={selected ? .85 : .35}/>
         <title>{z.frame+' '+z.kind+' '+fmt(z.low)+' – '+fmt(z.high)+(z.touched?' · tested':' · untested')}</title>
         {y!==null&&<text x={R-6} y={y} textAnchor="end" fill={ink} fontSize={selected?13:11} fontWeight={selected?800:600} stroke="#141722" strokeWidth="3" paintOrder="stroke">{selected?(z.side==='SELL'?'SELL ZONE':'BUY ZONE'):z.frame+' '+(z.side==='SELL'?'BEARISH ':'BULLISH ')+z.kind} {fmt(z.low)}–{fmt(z.high)}</text>}
       </g>})}
       {labels.map((v,i)=><line key={i} x1={v.label==='CLOSE'?lastX:L} x2={R} y1={py(v.price)} y2={py(v.price)} stroke={v.ink} strokeOpacity={v.priority>=8 ? .8 : .45} strokeDasharray={v.dash}/>)}
       {rows.map((b,i)=>{const ink=color(b.close>=b.open?'BUY':'SELL');return <g key={b.time}><line x1={px(i)} x2={px(i)} y1={py(b.high)} y2={py(b.low)} stroke={ink}/><rect x={px(i)-bw/2} y={py(Math.max(b.open,b.close))} width={bw} height={Math.max(.7,Math.abs(py(b.open)-py(b.close)))} fill={ink}/></g>})}
       {pivots.length>1&&<polyline points={pivots.map(p=>[xAt(p.time),py(p.price)].join(',')).join(' ')} fill="none" stroke="#c7cdd5" strokeOpacity=".8" strokeWidth="1.4"/>}
       {pivots.map(p=><g key={p.kind+p.time}><circle cx={xAt(p.time)!} cy={py(p.price)} r="2.6" fill="#e5e8ef"/><text x={xAt(p.time)!} y={py(p.price)+(p.kind==='HIGH'?-9:14)} fill="#e5e8ef" textAnchor="middle" fontSize="11" fontWeight="700" stroke="#141722" strokeWidth="2" paintOrder="stroke">{p.label}</text><title>Confirmed {new Date(p.at).toISOString()}</title></g>)}
       {[...events.map(e=>({e,internal:false})),...inside.map(e=>({e,internal:true}))].map(({e,internal})=>{const x=xAt(e.time);if(x===null)return null;const from=xAt(e.originTime)??L;return <g key={e.kind+e.time+e.side+internal}><line x1={from} x2={x} y1={py(e.level)} y2={py(e.level)} stroke={color(e.side)} strokeWidth="1.4"/><text x={(from+x)/2} y={py(e.level)-6} textAnchor="middle" fontSize="11" fontWeight="700" fill={color(e.side)} stroke="#141722" strokeWidth="3" paintOrder="stroke">{e.kind}{internal?' (int.)':''}</text></g>})}
       {pathEnabled&&sc&&entryPrice!==null&&lastTarget!=null&&<>
         <line x1={lastX} y1={py(lastPrice)} x2={entryX} y2={py(entryPrice)} stroke={color(entryPrice>lastPrice?'BUY':'SELL')} strokeWidth="2.5" strokeDasharray="9 6" markerEnd={'url(#'+uid+(entryPrice>lastPrice?'BUY':'SELL')+')'}/>
         <line x1={entryX} y1={py(entryPrice)} x2={targetX} y2={py(lastTarget)} stroke={color(sc.entry.side)} strokeWidth="2.5" strokeDasharray="9 6" markerEnd={'url(#'+uid+sc.entry.side+')'}/>
         {routePoint((lastX+entryX)/2,py((lastPrice+entryPrice)/2),1,color(entryPrice>lastPrice?'BUY':'SELL'))}
         {routePoint((entryX+targetX)/2,py((entryPrice+lastTarget)/2),2,color(sc.entry.side))}
         {reaction&&routePoint(targetX,py(lastTarget),3,color(reaction.side))}
         {reaction&&rebound&&<line x1={targetX} y1={py(lastTarget)} x2={reboundX} y2={py(rebound.price)} stroke={color(reaction.side)} strokeWidth="2.4" strokeDasharray="9 6" markerEnd={'url(#'+uid+reaction.side+')'}/>}
       </>}
     </g>
     {axis.map(v=><g key={v.label+v.price}><path d={`M${R} ${py(v.price)} L${R+5} ${v.y} L${R+9} ${v.y}`} stroke={v.ink} fill="none" strokeWidth=".8"/><rect x={R+9} y={v.y-8} width={W-R-12} height="16" rx="2" fill={v.ink} fillOpacity={v.priority>=8 ? .88 : .22}/><text x={R+13} y={v.y+3.8} fill={v.priority>=8?'#141722':v.ink} fontSize="10" fontWeight="800">{v.label} {fmt(v.price)}</text></g>)}
     <text x={L} y={H-5} fill="#8b96a8" fontSize="11">UTC · Closed H4 only · dashed paths are conditional</text>
   </svg>
   <div style={{borderTop:'1px solid #303746',paddingTop:8,fontSize:12,lineHeight:1.7}}>
     <div>H4: <b style={{color:color(s.bias)}}>{side(s.bias)}</b> · H1: <b style={{color:color(s.internalBias)}}>{side(s.internalBias)}</b> · {s.h4.length} شمعة H4 كاملة</div>
     <small>{s.ready?s.biasBasis==='BOS_CHOCH'?'كسر هيكلي مؤكد':s.biasBasis==='CONFIRMED_SWINGS'?'ميل القمم والقيعان المؤكدة':'نطاق غير محسوم':'تاريخ غير كافٍ أو قديم · لا تفعيل'} · {source||'مصدر الشموع'} · D1 كامل: {s.d1Count}</small>
     {sc?<div><b style={{color:color(sc.entry.side)}}>{sc.entry.side==='SELL'?'منطقة بيع مشروطة':'منطقة شراء مشروطة'} {fmt(sc.entry.low)} – {fmt(sc.entry.high)}</b><div>إلغاء بإغلاق H4 خلف {fmt(sc.invalidation)} · {sc.targets.map((t,i)=>'TP'+(i+1)+' '+fmt(t.price)).join(' / ')}</div><small>وصول ثم رفض المنطقة وتأكيد كسر داخلي. المسار توضيحي وليس توقعًا مؤكدًا.</small></div>:<div>لا توجد منطقة وأهداف هيكلية مكتملة؛ لا يرسم مسارًا افتراضيًا.</div>}
     {s.fib&&<div dir="ltr" style={{color:'#c8ad70'}}>Fib 0.618: {fmt(s.fib.f618)} · 0.705: {fmt(s.fib.f705)} · 0.786: {fmt(s.fib.f786)} {sc?.confluence?' · confluence':''}</div>}
     {decision&&<div style={{borderTop:'1px solid #303746',marginTop:6,paddingTop:6}}>ICT: {side(decision.side)} · {decision.reason} · M5 {side(decision.m5)} / M1 {side(decision.m1)}</div>}
     <small style={{color:'#9ba7b8'}}>المناطق استدلال من السعر وليست دفتر أوامر مباشر. لا تصريح تداول أو ضمان ربح.</small>
   </div>
 </section>;
}
