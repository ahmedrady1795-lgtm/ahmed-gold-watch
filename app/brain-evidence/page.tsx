import QannasResearchNav from '../../components/QannasResearchNav';
import fs from 'node:fs';
import path from 'node:path';
import {marketMemoryReport,mergeMarketMemory,mergeBtcMarketMemory} from '../../lib/gold-market-memory';
import {goldBrainStability,goldBrainFilterAudit} from '../../lib/brain-stability';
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
 return {gold:marketMemoryReport(gold),btc:marketMemoryReport(btc),stability:goldBrainStability(gold,now),filters:goldBrainFilterAudit(gold,now),
  firstGold:gold[0]?.target??null,lastGold:gold.at(-1)?.target??null,
  checkpoint:Math.min(now,Math.max(Number(base.updatedAt)||0,Number(delta.updatedAt)||0))||null};
}
const variants:Record<string,string>={CONTINUATION:'استمرار الاتجاه',FLOW_ONLY:'السيولة فقط',BITGET_CONFIRM:'تأكيد Bitget',PRESSURE_REVERSAL:'انعكاس الضغط',PRICE_RECLAIM:'استرداد مستوى السعر',SWEEP_RECLAIM:'سحب سيولة واسترداد',COMPRESSION_PRESSURE:'ضغط قبل الاختراق',UNIFIED:'العقل المدمج',EXHAUSTION:'استنفاد الحركة'};
const regimeLabel:Record<string,string>={TREND_UP:'اتجاه صاعد',TREND_DOWN:'اتجاه هابط',PULLBACK_UP:'تصحيح في اتجاه صاعد',PULLBACK_DOWN:'تصحيح في اتجاه هابط',COMPRESSION:'انضغاط',RANGE:'تذبذب',UNKNOWN:'غير معروف'};
const stabilityLabel:Record<string,string>={INSUFFICIENT:'عينة محدودة',NEGATIVE_EDGE:'لم يثبت أفضلية',FRAGILE:'نتيجة هشة',REVIEW_ONLY:'للمراجعة فقط'};
const contextLabel:Record<string,string>={NONE:'بدون سياق هيكلي',CALM:'أخبار هادئة',HIGH:'مخاطر أخبار مرتفعة',UNKNOWN:'أخبار غير معروفة'};
const evidenceCard={background:'#0e202c',padding:13,borderRadius:12,border:'1px solid #254251',margin:'20px 0'};
const evidenceCell={padding:8,borderBottom:'1px solid #254251'};
const signedColor=(n:number)=>n>1e-9?'#70dfbb':n<-1e-9?'#f3a6ab':'#bbcad9';
function StabilityEvidence({report}:{report:ReturnType<typeof goldBrainStability>}){
 const groups=report.groups.filter(g=>g.issued>0);
 const name=(g:typeof groups[number])=>`${variants[g.name]??g.name} · ${contextLabel[g.context]??g.context}`;
 return <section style={evidenceCard} aria-label="عقل الثبات وكشف الخسائر">
  <header style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'baseline'}}>
   <h2 style={{fontSize:19,margin:'6px 0'}}>عقل الثبات وكشف الخسائر</h2><small style={{color:'#f2d38a'}}>بحث ورقي · لا إذن تداول</small>
  </header>
  <p style={{fontSize:13,color:'#bbcad9',lineHeight:1.7}}>لكل نموذج ومصدر على حدة: عدد الرصود المحسومة من الإشارات الصادرة، كم بقي من صافي R لو زادت التكلفة 0.1R أو 0.2R، وقوة النتيجة على نصفَي الأيام المتتالية وبعد حذف أكثر يوم ربحًا (عند ضغط 0.1R). القواعد ثابتة ولن نبدّل الأوزان تلقائيًا وفق النتيجة.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:8,margin:'12px 0'}}>
   {[[groups.length,'مجموعات برصيد إشارات'],[groups.filter(g=>g.n>0).length,'مجموعات ذات نتيجة ورقية'],[groups.filter(g=>g.status==='REVIEW_ONLY').length,'نجحت في مراجعة الثبات فقط'],[report.reviewMinimum.scored+' / '+report.reviewMinimum.days,'حد المراجعة: حالات / أيام UTC']].map(([v,label])=><div key={label} style={{padding:11,border:'1px solid #34505a',borderRadius:9,background:'#0b1924'}}><strong style={{fontSize:23,color:'#70dfbb'}}>{v}</strong><p style={{fontSize:12,color:'#bbcad9',margin:'4px 0'}}>{label}</p></div>)}
  </div>
  <div style={{overflowX:'auto',maxWidth:'100%'}}><table aria-label="اختبار الثبات والزمن والتكاليف" style={{width:'100%',minWidth:940,borderCollapse:'collapse',fontSize:12,textAlign:'right'}}>
   <thead><tr>{['النموذج والمصدر','محسوم / صادر','أيام UTC','صافي R','ضغط 0.1R','ضغط 0.2R','نصف أول / أخير*','بدون أفضل يوم*','حالة البحث'].map(v=><th key={v} style={evidenceCell}>{v}</th>)}</tr></thead>
   <tbody>{groups.map(g=><tr key={g.key}>
    <td style={evidenceCell}>{name(g)}<br/><small style={{color:'#bbcad9'}}>{g.source}</small></td>
    <td>{g.n}/{g.issued}</td><td>{g.days}</td>
    <td style={{color:signedColor(g.netR)}}>{g.n?fmt(g.netR):'—'}</td>
    <td style={{color:signedColor(g.stress01R)}}>{g.n?fmt(g.stress01R):'—'}</td>
    <td style={{color:signedColor(g.stress02R)}}>{g.n?fmt(g.stress02R):'—'}</td>
    <td dir="ltr">{g.early.n&&g.late.n?fmt(g.early.stress01R)+' / '+fmt(g.late.stress01R):'—'}</td>
    <td>{fmt(g.leaveBestDayOutR)}</td><td>{stabilityLabel[g.status]}</td>
   </tr>)}</tbody></table></div>
  <small style={{display:'block',color:'#bbcad9',margin:'7px 0 10px',lineHeight:1.6}}>* بعد خصم 0.1R إضافية عن كل حالة. نقسم الأيام زمنيًا دون خلط، ونحذف أقوى يوم لمعرفة تركّز الربح. هذه اختبارات هشاشة وصفية على نفس الأرشيف، وليست فترة مستقلة أو فواصل ثقة إحصائية. {report.conflictingObservations?`استُبعد ${report.conflictingObservations} رصد متعارض من مدخلات المراجعة.`:''}</small>
  <h3 style={{fontSize:16}}>تشخيص الخسائر حسب حالة السوق قبل الرصد</h3>
  <p style={{fontSize:12,color:'#bbcad9',lineHeight:1.7}}>تظهر كل الحالات المسجّلة بلا اختيار الرابح فقط. الرصد نفسه قد يتكرر في نماذج مختلفة، لذلك لا نجمع نتائجها كربح محفظة. لا يتم حساب حالة مجهولة أو فجوة في السعر كربح أو خسارة.</p>
  <div style={{display:'grid',gap:8}}>{groups.map(g=><details key={g.key} style={{border:'1px solid #34505a',borderRadius:8,padding:9,background:'#0b1924'}}>
   <summary style={{cursor:'pointer',fontSize:13,lineHeight:1.7}}><b>{name(g)}</b> · {g.source} · {g.n} محسومًا · {g.stressPositiveDays}/{g.stressNegativeDays} يوم موجب/سالب تحت الضغط</summary>
   <p style={{fontSize:12,color:'#bbcad9',lineHeight:1.6}}>خسائر الرصد المحسومة: {g.losses} · حالات فيها لمس ملتبس للوقف والهدف: {g.ambiguous} · غير محسوم: {g.excluded.UNRESOLVED} · فجوة دخول: {g.excluded.GAP} · سبريد غير مؤهل: {g.excluded.NO_SPREAD} · مرجع غير متاح: {g.excluded.NO_BASELINE} · سجل نتيجة ناقص/غير صالح: {g.excluded.INVALID_RESULT+g.excluded.MISSING_RESULT}</p>
   {g.regimeCohorts.length>0?<div style={{overflowX:'auto'}}><table style={{width:'100%',minWidth:560,borderCollapse:'collapse',fontSize:12,textAlign:'right'}}>
    <thead><tr>{['حالة السوق عند الرصد','حالات / أيام','رابح / خاسر','نموذج R','مرجع R','ضغط 0.1R'].map(v=><th key={v} style={evidenceCell}>{v}</th>)}</tr></thead>
    <tbody>{g.regimeCohorts.map(c=><tr key={c.regime}><td style={evidenceCell}>{regimeLabel[c.regime]}</td><td>{c.n}/{c.days}</td><td>{c.wins}/{c.losses}</td><td style={{color:signedColor(c.netR)}}>{fmt(c.netR)}</td><td>{fmt(c.baselineR)}</td><td style={{color:signedColor(c.stress01R)}}>{fmt(c.stress01R)}</td></tr>)}</tbody>
   </table></div>:<small style={{color:'#bbcad9'}}>لا توجد حالة محسومة مؤهلة.</small>}
  </details>)}</div>
  <p style={{fontSize:12,color:'#f2d38a',lineHeight:1.7}}>حتى اجتياز حد 100 حالة و10 أيام لا يثبت ميزة تداول. المقارنة تستخدم السعر المفتوح التالي بديلًا نظريًا للتنفيذ، مع تكاليف محاكاة معلنة. لا يرسل العقل أوامر ولا يغير شروط الدخول.</p>
 </section>;
}
const gateLabel:Record<string,string>={NO_GEOMETRY:'لا نموذج تصحيح سعري',NO_FLOW:'غياب بيانات السيولة الحديثة',FLOW_OPPOSITE_OR_WEAK:'ضغط سيولة ضعيف أو معاكس',ICT_NOT_ALIGNED:'السياق الهيكلي غير متوافق',ALL_ALIGNED:'توافق السعر والسيولة والسياق'};
function FilterEvidence({report}:{report:ReturnType<typeof goldBrainFilterAudit>}){
 return <section style={evidenceCard} aria-label="عقل مراجعة الفلاتر">
  <h2 style={{fontSize:19}}>عقل مراجعة الفلاتر: لماذا رُفضت الفرصة؟</h2>
  <p style={{fontSize:13,color:'#bbcad9',lineHeight:1.7}}>المرشح هنا نموذج التصحيح السعري قبل اكتمال شمعة M5. نقيس أول حركة تبلغ ATR واحدًا في الدقائق الخمس التالية إذا أمكن تحديد ترتيبها من الشموع. نقارن اتجاه النموذج ومرجع جسم الشمعة السابق فقط عندما تتوفر النتيجة والاتجاهان على الرصد نفسه. لا تُحسب الحركة الملتبسة أو عدم الحركة كخسارة.</p>
  {report.groups.length?<div style={{overflowX:'auto'}}><table aria-label="أسباب رفض واستمرار النموذج" style={{width:'100%',minWidth:750,borderCollapse:'collapse',fontSize:13,textAlign:'right'}}>
   <thead><tr>{['السبب وقت الرصد','محسوم / رصد','حركة واضحة 1ATR','مقارن / أيام UTC','نموذج السعر','المرجع'].map(v=><th key={v} style={evidenceCell}>{v}</th>)}</tr></thead>
   <tbody>{report.groups.map(g=><tr key={g.source+'|'+g.gate}>
    <td style={evidenceCell}>{gateLabel[g.gate]}<br/><small style={{color:'#bbcad9'}}>{g.source}</small></td><td>{g.settled}/{g.observed}</td>
    <td>{g.strongMoves}</td><td>{g.paired}/{g.days}</td><td>{g.paired?`${g.geometryHits}/${g.paired} (${pct(g.geometryHits,g.paired)})`:'—'}</td>
    <td>{g.paired?`${g.baselineHits}/${g.paired} (${pct(g.baselineHits,g.paired)})`:'—'}</td>
   </tr>)}</tbody></table></div>:<p role="status" style={{fontSize:13}}>لا توجد سجلات مؤهلة للمراجعة.</p>}
  <p style={{fontSize:12,color:'#f2d38a',lineHeight:1.65}}>العينات بين صفوف الجدول مختلفة؛ هذا التشخيص لا يثبت أن فلترًا بعينه سبب الربح أو الخسارة، ولا يفوّض حذفه. أول حركة من شموع M1 تقريبية ولا تقيس نتيجة صفقة أو تكلفتها.</p>
 </section>;
}

export default function BrainEvidence(){
 let result:ReturnType<typeof report>|null=null;
 try{result=report()}catch{}
 const gold=result?.gold,btc=result?.btc;
 return <main className="shell qannas-research-page" dir="rtl" style={{maxWidth:1160,margin:'0 auto',padding:'18px 14px 48px'}}>
  <QannasResearchNav current="/brain-evidence"/>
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
   <StabilityEvidence report={result.stability}/>
   <FilterEvidence report={result.filters}/>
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
