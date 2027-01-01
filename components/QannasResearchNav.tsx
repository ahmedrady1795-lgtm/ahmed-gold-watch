import Link from 'next/link';

const destinations=[
 ['/', 'لوحة السوق'],
 ['/scalp','سكالب الثواني'],
 ['/spot','Spot'],
 ['/cross-research','فرق الحركة'],
 ['/news-calendar','الأخبار'],
 ['/system-health','حالة العقول'],
 ['/brain-evidence','مختبر العقول'],
] as const;
export default function QannasResearchNav({current}:{current:string}){
 return <header className="qannas-research-nav">
  <Link className="qannas-research-brand" href="/" aria-label="القناص الرئيسي">
    <span aria-hidden="true">◎</span><b>القناص<small dir="ltr">QANNAS</small></b>
  </Link>
  <nav aria-label="أقسام القناص">{destinations.map(([href,label])=>
    <Link key={href} href={href} aria-current={current===href?'page':undefined} prefetch={false}>{label}</Link>)}</nav>
  <span className="qannas-readonly-badge"><i aria-hidden="true"/> بحث ومراقبة</span>
 </header>;
}
