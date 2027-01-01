import QannasResearchNav from '../../components/QannasResearchNav';
import {officialUsd2027Schedule,USD_2027_SOURCES,USD_2027_SCHEDULE_CHECKED,USD_2027_STRATEGY_MEETING} from '../../lib/news-official-2027';
export const metadata={title:'القناص | تقويم أخبار الدولار 2027'};
const names={NFP:'الوظائف الأمريكية (NFP)',CPI:'أسعار المستهلك (CPI)',PPI:'أسعار المنتجين (PPI)',PCE:'الدخل والإنفاق (PCE)',FOMC:'قرار الفائدة (FOMC)'};
const fmt=(n:number)=>new Date(n).toLocaleString('en-GB',{timeZone:'Asia/Dubai',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:false});
const monthNames=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
export default function NewsCalendar(){
 const records=officialUsd2027Schedule();
 return <main className="shell qannas-research-page" dir="rtl" style={{maxWidth:1120,margin:'0 auto',padding:'18px 14px 48px'}}>
  <QannasResearchNav current="/news-calendar"/>
  <header style={{margin:'24px 0'}}>
   <small style={{color:'#70dfbb',letterSpacing:1}}>QANNAS · OFFICIAL USD CALENDAR</small>
   <h1 style={{fontSize:'clamp(25px,4vw,40px)',margin:'10px 0'}}>تقويم أخبار الذهب والدولار 2027</h1>
   <p style={{color:'#bbcad9',lineHeight:1.8}}>55 إصدارًا اقتصاديًا وقرار فائدة في لقطة رسمية تم التحقق منها بتاريخ {USD_2027_SCHEDULE_CHECKED}. جميع الساعات بتوقيت الإمارات. المواعيد قابلة للتغيير؛ التقويم لا يقدم توقعًا لرقم الخبر أو اتجاه الذهب.</p>
   <p style={{padding:13,borderRadius:12,border:'1px solid #8f7531',background:'#261f13',color:'#f2d38a',lineHeight:1.8}}>تنبيه: اجتماع 26–27 أكتوبر مخصص لاستراتيجية السياسة النقدية، وليس قرار فائدة. الجدول المعدّل للبنك المركزي لا يتضمن قرارًا دوريًا في ديسمبر 2027. لم نفترض ساعة لاجتماع أكتوبر.</p>
  </header>
  <section style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(245px,1fr))',gap:12}}>
   {monthNames.map((month,i)=><article key={month} style={{background:'#0e202c',border:'1px solid #254251',borderRadius:12,padding:13,minWidth:0}}>
    <h2 style={{fontSize:19,margin:'4px 0 12px',color:'#70dfbb'}}>{month}</h2>
    {records.filter(x=>Number(x.date.slice(5,7))===i+1).map(x=><div key={x.kind+x.date} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,borderBottom:'1px solid #254251',padding:'10px 0'}}>
     <a href={x.source} target="_blank" rel="noopener noreferrer" style={{fontSize:13,color:'#e6eef5'}}>{names[x.kind]}</a><time dateTime={new Date(x.time).toISOString()} dir="ltr" style={{color:'#b5c9d8',fontSize:13,whiteSpace:'nowrap'}}>{fmt(x.time)}</time>
    </div>)}
    {i===9&&<p style={{fontSize:12,color:'#f2d38a'}}>26–27 أكتوبر: اجتماع استراتيجية فقط · دون موعد قرار فائدة.</p>}
   </article>)}
  </section>
  <p style={{fontSize:13,color:'#bbcad9',lineHeight:1.8}}>المصادر: <a href={USD_2027_SOURCES.NFP}>BLS الوظائف</a> · <a href={USD_2027_SOURCES.CPI}>BLS التضخم</a> · <a href={USD_2027_SOURCES.PPI}>BLS المنتجين</a> · <a href={USD_2027_SOURCES.PCE}>BEA الدخل والإنفاق</a> · <a href={USD_2027_STRATEGY_MEETING.source}>Fed الجدول المعدّل</a> · <a href={USD_2027_SOURCES.FOMC_TIME}>وقت الاجتماعات الدورية</a>. التحديثات الأحدث من المصادر الرسمية لها الأولوية.</p>
 </main>;
}
