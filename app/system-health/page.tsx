import QannasResearchNav from '../../components/QannasResearchNav';
import HealthCenter from '../../components/HealthCenter';
export const metadata={title:'القناص | حالة العقول'};
export default function SystemHealth(){
 return <main className="shell qannas-research-page" dir="rtl" style={{maxWidth:1080,margin:'0 auto',padding:'18px 14px 48px'}}>
  <QannasResearchNav current="/system-health"/>
  <HealthCenter/>
 </main>;
}
