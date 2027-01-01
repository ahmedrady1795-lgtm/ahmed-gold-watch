import fs from 'node:fs';
import path from 'node:path';
import {marketMemoryReport,mergeMarketMemory,mergeBtcMarketMemory} from '../../lib/gold-market-memory';
export const dynamic='force-static';
export const metadata={title:'القناص | نتائج العقول البحثية'};
const fmt=(n:number|null|undefined)=>typeof n==='number'&&Number.isFinite(n)?n.toFixed(2):'—';
const pct=(n:number,d:number)=>d?fmt(100*n/d)+'%':'—';
const time=(n:number|null)=>n==null?'—':new Date(n).toLocaleString('en-GB',{timeZone:'Asia/Dubai',dateStyle:'medium',timeStyle:'short'});
function report(){
 const read=(name:string)=>JSON.parse(fs.readFileSync(path.join(process.cwd(),'archive',name),'utf8'));
 const base=read('gold-preparation-lead.json'),delta=read('preparation-release-delta.json'),now=Date.now();
 const gold=mergeMarketMemory(now,base.marketMemory,delta.marketMemory);
 const btc=mergeBtcMarketMemory(now,base.btcMarketMemory,delta.btcMarketMemory);
 return {gold:marketMemoryReport(gold),btc:marketMemoryReport(btc),
  firstGold:gold[0]?.target??null,lastGold:gold.at(-1)?.target??null,
  checkpoint:Math.min(now,Math.max(Number(base.updatedAt)||0,Number(delta.updatedAt)||0))||null};
}
const variants:Record<string,string>={CONTINUATION:'استمرار الاتجاه',FLOW_ONLY:'السيولة فقط',BITGET_CONFIRM:'تأكيد Bitget',PRESSURE_REVERSAL:'انعكاس الضغط'};
export default function BrainEvidence(){
 let result:ReturnType<typeof report>|null=null;
 try{result=report()}catch{}
 const gold=result?.gold,btc=result?.btc;
 return <main className="shell" dir="rtl" style={{maxWidth:1160,margin:'0 auto',padding:'18px 14px 48px'}}>
  <nav style={{display:'flex',flexWrap:'wrap',gap:9}}>
   <a className="workspace-scalp-link" href="/">← القناص الرئيسي</a><a className="workspace-scalp-link" href="/system-health">حالة النماذج المتصلة</a><a className="workspace-scalp-link" href="/cross-research">فرق الحركة</a>
  </nav>
  <header style={{margin:'24px 0'}}>
   <small style={{color:'#70dfbb',letterSpacing:1}}>QANNAS · PAPER EVIDENCE</small>
   <h1 style={{fontSize:'clamp(25px,4vw,40px)',margin:'10px 0'}}>نتائج العقول والتعلم من الأخطاء</h1>
   <p style={{color:'#bbcad9',lineHeight:1.8}}>ملخص ثابت للسجل البحثي المحفوظ مع هذا الإصدار، لا تحليل مباشر للسوق ولا أداء حساب فعلي. تُقارن كل طريقة بمرجعها على الحالات المحسومة نفسها.</p>
  </header>
  {!result||!gold||!btc?<p role="status">الأرشيف غير متاح؛ لا توجد نتائج مؤكدة.</p>:<>
   <section style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(165px,1fr))',gap:10}}>
    {[[gold.observed,'ملاحظات ذهب'],[gold.settled,'ذهب محسوم'],[gold.unknown,'ذهب مستبعد لغياب الإثبات'],[btc.observed,'ملاحظات BTC']].map(([v,label])=><article key={label} style={{padding:14,borderRadius:12,border:'1px solid #254251',background:'#0e202c'}}><strong style={{fontSize:24,color:'#70dfbb'}}>{v}</strong><p style={{fontSize:13,margin:'4px 0 0',color:'#bbcad9'}}>{label}</p></article>)}
   </section>
   <p style={{fontSize:13,color:'#bbcad9'}}>فترة عينات الذهب: {time(result.firstGold)} إلى {time(result.lastGold)} · حفظ الأرشيف {time(result.checkpoint)} بتوقيت الإمارات.</p>
   <section style={{background:'#0e202c',padding:13,borderRadius:12,border:'1px solid #254251',margin:'20px 0',overflowX:'auto'}}>
    <h2 style={{fontSize:18}}>مقارنة نماذج الذهب الورقية</h2>
    <p style={{fontSize:13,color:'#bbcad9'}}>R = وحدة المخاطرة في المحاكاة، وليست دولارًا. صافي النموذج والمرجع وفق تكاليف المحاكاة الأصلية، لا تنفيذ Exness. عمود الضغط يخصم افتراضيًا 0.1R إضافية لكل حالة محسومة لبيان هشاشة النتيجة، وليس عمولة فعلية.</p>
    <table style={{width:'100%',minWidth:740,borderCollapse:'collapse',fontSize:13,textAlign:'right'}}>
     <thead><tr>{['العقل والمصدر','محسوم','أيام UTC','رابح/خاسر','صافي R','مرجع R','ضغط 0.1R','التأهل'].map(x=><th key={x} style={{padding:9,borderBottom:'1px solid #34505a'}}>{x}</th>)}</tr></thead>
     <tbody>{gold.edgeVariants.groups.filter(g=>g.scored>0).map(g=><tr key={g.key}>
      <td style={{padding:9,borderBottom:'1px solid #254251'}}>{variants[g.name]??g.name} · {g.key.split('|').at(-1)}<br/><small style={{color:'#bbcad9'}}>{g.source}</small></td>
      <td>{g.scored}</td><td>{g.days}</td><td>{g.wins}/{g.losses}</td>
      <td style={{color:g.netR>0?'#70dfbb':'#f3a6ab'}}>{fmt(g.netR)}</td><td>{fmt(g.baselineNetR)}</td>
      <td>{fmt(g.netR-.1*g.scored)}</td><td>غير معتمد</td>
     </tr>)}</tbody>
    </table>
    <p style={{fontSize:12,color:'#f2d38a'}}>النموذج الذي يحقق صافيًا أفضل من المرجع قد يظل خاسرًا. حتى العينة الموجبة لا تصبح إذن تداول؛ جميع هذه النتائج غير مؤهلة للتنفيذ.</p>
   </section>
   <section style={{background:'#0e202c',padding:13,borderRadius:12,border:'1px solid #254251',margin:'20px 0'}}>
    <h2 style={{fontSize:18}}>لماذا لا نعد كل رصد فرصة ناجحة؟</h2>
    <p style={{fontSize:14,lineHeight:1.8,color:'#bbcad9'}}>عقل ICT: {gold.ictShadow.observed} مراقبة، إصدار {gold.ictShadow.issued}، محسوم {gold.ictShadow.graded}. غياب الإشارة المؤهلة لا يُحسب ربحًا ولا يثبت أن العقل ناجح.</p>
    {gold.compressionShadow.groups.map(g=><p key={g.basis} style={{fontSize:13,color:'#bbcad9'}}>{g.basis==='PERSISTENT_PROXY'?'ضغط مستمر من مؤشرات مرجعية':'قراءة جسم الشمعة العكسية'}: {g.hits}/{g.graded} اتجاه صحيح ({pct(g.hits,g.graded)})، مقابل {g.baselineHits}/{g.graded} للمرجع. لا يقيس ربح الصفقة.</p>)}
    {gold.unified.groups.filter(g=>g.scored>0).map(g=><p key={g.key} style={{fontSize:13,color:'#bbcad9'}}>العقل المدمج {g.key.split('|').slice(1).join(' · ')}: {g.scored} حالة، صافي {fmt(g.netR)}R مقابل {fmt(g.baselineNetR)}R. المصدر {g.key.split('|')[0]}.</p>)}
   </section>
   <section style={{background:'#0e202c',padding:13,borderRadius:12,border:'1px solid #254251',margin:'20px 0'}}>
    <h2 style={{fontSize:18}}>توقيت الرصد: السبق أم قرب السعر؟</h2>
    {gold.entryTiming.groups.filter(g=>g.paired>0).map(g=><div key={g.source} style={{lineHeight:1.8,fontSize:13,color:'#bbcad9'}}>
     <p>{g.source} · {g.paired} زوجًا مقارنًا، القراءة المتأخرة أقرب لافتتاح الشمعة في {g.lateCloser}/{g.paired} ({pct(g.lateCloser,g.paired)}).</p>
     <p>متوسط فرق السعر من الافتتاح بوحدة ATR: مبكر {fmt(g.meanEarlyGapAtr)}، متأخر {fmt(g.meanLateGapAtr)}. متوسط زمن السبق: {fmt(g.meanEarlyLeadSeconds)}ث مقابل {fmt(g.meanLateLeadSeconds)}ث. هذا فرق أسعار فقط، لا إثبات دخول أو عائد.</p>
    </div>)}
   </section>
  </>}
  <p style={{fontSize:13,color:'#bbcad9',lineHeight:1.8}}>الأرشيف العام للسعر والمراقبة فقط، لا حساب أو سجل معاملات حقيقي. هذه صفحة ثابتة عند نشر الإصدار، لا تعمل في الخلفية، ولا تستخدم ملفات تداول خاصة أو تعدّل إعدادات الدخول. راجع <a href="/system-health">حالة العقول</a> لآخر فحص متصل.</p>
 </main>;
}
