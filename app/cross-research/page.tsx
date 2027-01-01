import QannasResearchNav from '../../components/QannasResearchNav';
import fs from 'node:fs';
import path from 'node:path';
import {auditCrossAssetLag} from '../../lib/cross-asset-lag-research';
import {getCrossTickResearch} from '../../lib/server-tick-brain';
import CrossTickLive from '../../components/CrossTickLive';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const metadata={title:'القناص | فرق حركة الذهب والبيتكوين'};
function getReport(){
 const read=(name:string)=>{
  const archive=JSON.parse(fs.readFileSync(path.join(process.cwd(),'archive',name),'utf8'));
  const feed=archive?.feeds?.[0];
  if(!feed||typeof feed.source!=='string'||!Array.isArray(feed.bars))throw Error('missing archive');
  return {source:feed.source,bars:feed.bars};
 };
 return auditCrossAssetLag(read('m15-GOLD.json'),read('m15-BTC.json'));
}
const percent=(v:number|null)=>v==null?'—':v.toFixed(2)+'%';
const time=(v:number|null)=>v==null?'—':new Date(v).toLocaleString('en-GB',{timeZone:'Asia/Dubai',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
export default function CrossResearch(){
 let r:ReturnType<typeof getReport>|null=null;
 try{r=getReport()}catch{}
 const tick=getCrossTickResearch();
 return <main className="shell qannas-research-page" dir="rtl" style={{maxWidth:1060,margin:'0 auto',padding:'18px 14px 48px'}}>
  <QannasResearchNav current="/cross-research"/>
  <header style={{margin:'24px 0'}}>
   <small style={{color:'#70dfbb',letterSpacing:1}}>QANNAS · PAPER RESEARCH</small>
   <h1 style={{fontSize:'clamp(24px,4vw,38px)',margin:'10px 0'}}>فرق حركة الذهب والبيتكوين</h1>
   <p style={{color:'#bbcad9',maxWidth:720,lineHeight:1.8}}>هل تحرّك أحد السوقين بقوة قبل الآخر؟ نختبر الفكرة على الإغلاقات التاريخية المتزامنة فقط، دون توقع مباشر أو تنفيذ أوامر.</p>
  </header>
  <CrossTickLive initial={tick}/>
  {!r?<p role="status">أرشيف الشموع غير متاح حاليًا؛ لا توجد نتيجة قابلة للقياس.</p>:<>
   <section style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:10}}>
    {[[r.coverage.common,'شمعة M15 متزامنة'],[r.coverage.coveredDays,'أيام UTC ببيانات متزامنة'],[r.coverage.gold,'شموع الذهب'],[r.coverage.bitcoin,'شموع BTC']].map(([v,label])=><div key={label} style={{background:'#0e202c',padding:14,borderRadius:12,border:'1px solid #254251'}}><strong style={{fontSize:24}}>{v}</strong><p style={{margin:'4px 0 0',fontSize:13,color:'#bbcad9'}}>{label}</p></div>)}
   </section>
   <p style={{fontSize:13,color:'#bbcad9',lineHeight:1.8}}>فترة التزامن بتوقيت الإمارات: {time(r.coverage.firstBarOpenAt)} إلى {time(r.coverage.lastBarCloseAt)}.<br/>الذهب: {r.sources.gold} · البيتكوين: {r.sources.bitcoin}. لا يتوفر DXY متزامن في الأرشيف.</p>
   <section style={{margin:'22px 0',background:'#0e202c',padding:12,borderRadius:12,border:'1px solid #254251',overflowX:'auto'}}>
    <h2 style={{fontSize:18}}>اختبار اتجاه السوق المتأخر</h2>
    <p style={{fontSize:13,color:'#f2d38a'}}>{r.results.every(x=>x.observed<100)?'كل الاختبارات الحالية أقل من 100 نتيجة اتجاه؛ ':''}لا توجد أفضلية مستقلة مثبتة. الفروق أدناه وصفية وليست توقعًا لحظيًا.</p>
    <table style={{width:'100%',minWidth:640,borderCollapse:'collapse',textAlign:'right',fontSize:13}}>
     <thead><tr>{['المتحرك أولاً','أفق الرصد','إشارات','محسومة','اتجاه صحيح','المقارنة على نفس الحالات','فرق الدقة المقترن'].map(x=><th key={x} style={{padding:9,borderBottom:'1px solid #34505a'}}>{x}</th>)}</tr></thead>
     <tbody>{r.results.map(x=><tr key={x.direction+x.horizonMinutes}><td style={{padding:9,borderBottom:'1px solid #203844'}}>{x.direction==='BTC_TO_GOLD'?'BTC أولاً، الذهب لاحقًا':'الذهب أولاً، BTC لاحقًا'}</td><td>{x.horizonMinutes} د</td><td>{x.issued}</td><td>{x.observed}</td><td>{x.hits}/{x.observed} · {percent(x.accuracyPct)}</td><td>{x.pairedHits}/{x.paired} النموذج · {x.baselineHits}/{x.paired} المرجع</td><td>{x.pairedLiftPctPoints==null?'—':(x.pairedLiftPctPoints>0?'+':'')+x.pairedLiftPctPoints.toFixed(2)+' نقطة'}</td></tr>)}</tbody>
    </table>
   </section>
   <section style={{margin:'22px 0',background:'#0e202c',padding:12,borderRadius:12,border:'1px solid #254251',overflowX:'auto'}}>
    <h2 style={{fontSize:18}}>تغطية العينة واتساقها عبر الوقت</h2>
    <p style={{fontSize:13,color:'#bbcad9'}}>لا يتم ملء الشموع المفقودة. تقسيم الإشارات حسب ترتيب صدورها إلى نصفين لبيان التقلب، وليس اختبارًا مستقلاً.</p>
    <table style={{width:'100%',minWidth:560,borderCollapse:'collapse',textAlign:'right',fontSize:13}}>
     <thead><tr>{['المتحرك أولاً','الأفق','أيام محسومة','بيانات ناقصة','حركة محايدة','النصف الأسبق','النصف الأحدث'].map(x=><th key={x} style={{padding:9,borderBottom:'1px solid #34505a'}}>{x}</th>)}</tr></thead>
     <tbody>{r.results.map(x=><tr key={x.direction+x.horizonMinutes}><td style={{padding:9,borderBottom:'1px solid #203844'}}>{x.direction==='BTC_TO_GOLD'?'BTC':'الذهب'}</td><td>{x.horizonMinutes} د</td><td>{x.observedDays}</td><td>{x.missing}</td><td>{x.flat}</td><td>{x.firstHalf.hits}/{x.firstHalf.n}</td><td>{x.lastHalf.hits}/{x.lastHalf.n}</td></tr>)}</tbody>
    </table>
   </section>
   <p style={{border:'1px solid #8f7531',background:'#261f13',padding:14,borderRadius:12,lineHeight:1.8,color:'#f2d38a'}}>هذه عينة بحثية تاريخية وليست اختبارًا مستقلًا أو صفقة. الشموع M15 لا تثبت فرق الثواني أو الدقائق القصيرة، ولا تتضمن سبريد أو انزلاق Exness. الحالات المفقودة أو المحايدة لا تُحسب نجاحًا. لا يوجد نموذج مصرح له بتنفيذ أوامر.</p>
   <p style={{fontSize:13,color:'#bbcad9',lineHeight:1.8}}>القاعدة ثابتة: حركة المتقدم ≥ ضعفي تذبذب آخر {r.policy.lookbackBars} عائدًا سابقًا، والمتأخر ≤ نصف تذبذبه المعتاد. تتم مقارنة اتجاهه لاحقًا بمرجع اتجاه آخر شمعة على الحالات نفسها. الأفق: 15 و30 و60 دقيقة. لا تغيير للإعدادات من النتائج.</p>
  </>}
 </main>;
}
