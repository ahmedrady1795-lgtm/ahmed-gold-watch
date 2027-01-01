import HealthCenter from '../../components/HealthCenter';
export const metadata={title:'القناص | حالة العقول'};
export default function SystemHealth(){
 return <main className="shell" dir="rtl" style={{maxWidth:1080,margin:'0 auto',padding:'18px 14px 48px'}}>
  <nav style={{display:'flex',gap:9,flexWrap:'wrap',marginBottom:18}}>
   <a className="workspace-scalp-link" href="/">← القناص الرئيسي</a>
   <a className="workspace-scalp-link" href="/cross-research">فرق الحركة</a>
   <a className="workspace-scalp-link" href="/news-calendar">تقويم الأخبار</a>
   <a className="workspace-scalp-link" href="/brain-evidence">نتائج العقول</a>
  </nav>
  <HealthCenter/>
 </main>;
}
