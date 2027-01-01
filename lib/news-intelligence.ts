import type {Event} from './engine';

type Side='BUY'|'SELL'|'WAIT';
type Asset='GOLD'|'BTC';

export type NewsIntelligence={
  ok:boolean;asset:Asset;checkedAt:number;side:Side;confidence:number;risk:number;
  phase:'CALM'|'PRE_EVENT'|'RELEASED'|'POST_EVENT';event:any|null;
  surprise:number|null;directional:boolean;weight:number;reasons:string[];
};

const cap=(n:number,a=0,b=100)=>Math.max(a,Math.min(b,n));
function macroValue(v:unknown){
  const s=String(v??'').trim().replace(/,/g,'');
  const m=s.match(/^([+-]?\d+(?:\.\d+)?)\s*([KMB%]?)$/i);if(!m)return null;
  const x=Number(m[1]),u=m[2].toUpperCase();
  const value=x*(u==='K'?1e3:u==='M'?1e6:u==='B'?1e9:1);
  return Number.isFinite(value)?{value,percent:u==='%'}:null;
}
const num=(v:unknown)=>macroValue(v)?.value??null;
const sameUnit=(a:ReturnType<typeof macroValue>,b:ReturnType<typeof macroValue>)=>
  a!=null&&b!=null&&a.percent===b.percent;
export function adpWeeklyTrend(name:string,actual:unknown,previous:unknown,forecast:unknown){
  if(!/\bADP\b/i.test(name)||!/weekly|pulse/i.test(name)||num(forecast)!=null)return null;
  const a=macroValue(actual),p=macroValue(previous);
  if(!a||!p||!sameUnit(a,p)||a.value===p.value)return null;
  return a.value<p.value?'UP':'DOWN';
}
function isNarrativeEvent(name:string){return /\b(speaks?|speech|remarks?|testif(?:y|ies|ied)|testimony|press conference|minutes|beige book|statement|hearing|panel discussion|interview)\b/i.test(name);}
function family(name:string){
  if(/CPI|PCE|PPI|inflation|price index|average hourly|earnings/i.test(name))return 'inflation';
  if(/nonfarm|payroll|employment change|unemployment|jobless|claims|JOLTS|job openings|employment situation/i.test(name))return 'labor';
  if(/FOMC|fed funds|interest rate|rate decision|Powell|Fed Chair|minutes/i.test(name))return 'fed';
  if(/GDP|retail sales|ISM|PMI|consumer confidence|durable goods|industrial production/i.test(name))return 'growth';
  return 'other';
}
function goldDirection(name:string,surprise:number):Side{
  const f=family(name);
  if(f==='inflation'||f==='growth')return surprise>0?'SELL':surprise<0?'BUY':'WAIT';
  if(f==='labor'){
    if(/unemployment|jobless|claims/i.test(name))return surprise>0?'BUY':surprise<0?'SELL':'WAIT';
    return surprise>0?'SELL':surprise<0?'BUY':'WAIT';
  }
  return 'WAIT';
}
function btcDirection(_name:string,_surprise:number):Side{
  // BTC does not have a reliable one-to-one inverse-dollar response to macro
  // surprises. Never label a macro release as a BTC trading direction without
  // independent price/order-flow confirmation.
  return 'WAIT';
}
function eventScore(e:Event,now:number){
  const mins=(e.time-now)/60000,imp=Math.max(1,Math.min(3,Number(e.importance)||1));
  const proximity=mins>=0?cap(100-Math.max(0,mins)*2.2):cap(100-Math.abs(mins)*1.8);
  // A verified just-published number takes priority over a later calendar item.
  const freshActual=mins<=0&&mins>=-15&&e.exactTime===true&&(typeof e.source==='string'&&Boolean(e.source.trim()))&&num(e.actual)!=null;
  return imp*35+proximity*.65+(freshActual?110:0);
}
export function buildNewsIntelligence(asset:Asset,events:Event[],now=Date.now()):NewsIntelligence{
  const relevant=(events||[]).filter(e=>e&&typeof e.name==='string'&&e.name.trim()&&Number.isFinite(e.time)&&e.time>=now-2*3600000&&e.time<=now+10*3600000).sort((a,b)=>eventScore(b,now)-eventScore(a,now));
  const e=relevant[0]||null;
  if(!e)return {ok:true,asset,checkedAt:now,side:'WAIT',confidence:0,risk:8,phase:'CALM',event:null,surprise:null,directional:false,weight:0,reasons:['لا يوجد خبر USD قوي قريب من نافذة الحركة.']};
  const mins=(e.time-now)/60000,importance=Math.max(1,Math.min(3,Number(e.importance)||1));
  const a=macroValue(e.actual),f=macroValue(e.forecast),p=macroValue(e.previous);
  const actual=a?.value??null,forecast=f?.value??null,previous=sameUnit(f,p)?p!.value:null;
  const released=mins<=0,releaseVerified=released&&e.exactTime===true&&(typeof e.source==='string'&&Boolean(e.source.trim()));
  const hasSurprise=releaseVerified&&actual!=null&&forecast!=null&&sameUnit(a,f);
  let phase:NewsIntelligence['phase']=mins>0?'PRE_EVENT':Math.abs(mins)<=30?'RELEASED':'POST_EVENT';
  const proximity=mins>0?cap(100-mins*2.5):cap(100-Math.abs(mins)*1.7);
  const risk=cap(importance*24+proximity*.45+(mins>0&&mins<=20?18:0),0,96);
  let surprise:number|null=null,side:Side='WAIT',confidence=0,directional=false,weight=0;
  const reasons:string[]=[];
  if(hasSurprise){
    const scale=Math.max(1,Math.abs(forecast!),Math.abs(previous??forecast!));
    surprise=(actual!-forecast!)/scale*100;
    side=asset==='GOLD'?goldDirection(e.name,surprise):btcDirection(e.name,surprise);
    directional=side!=='WAIT';
    const mag=Math.min(1.6,Math.abs(surprise)/12);
    confidence=directional?Math.round(cap(42+importance*9+mag*15+proximity*.10,0,88)):0;
    weight=directional?Math.min(.18,.06+importance*.025+confidence/1000):0;
    reasons.push(`${e.name}: Actual ${e.actual||'—'} مقابل Forecast ${e.forecast||'—'}.`);
    if(directional)reasons.push(`مفاجأة الخبر تميل إلى ${side==='BUY'?'الشراء':'البيع'}، لكن يلزم تأكيد السيولة والسعر.`);
    else reasons.push('نوع الخبر أو نتيجته لا يعطي اتجاهًا آليًا موثوقًا؛ سيُستخدم كعامل مخاطرة فقط.');
  }else{
    const narrative=isNarrativeEvent(e.name);
    // Consensus versus previous is NOT a release surprise. Keep directional
    // trading weight at zero until an actual result is published.
    side='WAIT';confidence=0;directional=false;weight=0;
    reasons.push(`${e.name} خلال ${mins>0?Math.ceil(mins)+' دقيقة':'وقت الحدث'} · تأثير ${importance}/3.`);
    if(narrative){
      reasons.push(mins>0
        ?'حدث نصّي بلا Actual رقمي؛ قبل البداية لا يُفترض اتجاه من اسم المتحدث وحده، ويُستخدم السياق والسعر لترجيح محدود فقط.'
        :'حدث نصّي بلا Actual رقمي؛ تُقرأ اللهجة ورد فعل الدولار والسيولة بدل انتظار نتيجة رقمية.');
    }else if(released&&actual!=null&&!releaseVerified){
      reasons.push('الموعد الدقيق أو مصدر النتيجة غير مؤكد؛ لا يوجد وزن اتجاهي من الرقم.');
    }else if(released&&actual!=null&&forecast!=null&&!sameUnit(a,f)){
      reasons.push('وحدة Actual لا تطابق Forecast؛ مفاجأة الخبر غير قابلة للمقارنة.');
    }else if(released&&actual!=null){
      const trend=adpWeeklyTrend(e.name,e.actual,e.previous,e.forecast);
      reasons.push(trend
        ?'ADP الأسبوعي: تغير عن السابق يميل للذهب '+(trend==='UP'?'صعودًا':'هبوطًا')+'؛ لا يوجد Forecast، لذلك هو سياق اقتصادي لا مفاجأة سوق أو إشارة تنفيذ.'
        :'صدرت النتيجة بلا توقع إجماعي؛ لا يمكن حساب مفاجأة السوق، ويظل الاتجاه معتمدًا على السعر والسيولة.');
    }else{
      reasons.push('قبل صدور Actual لا يوجد ترجيح اتجاهي صالح للتنفيذ؛ تُرفع مخاطر التقلب فقط.');
    }
  }
  if(family(e.name)==='fed'&&!hasSurprise&&!isNarrativeEvent(e.name)){side='WAIT';confidence=0;directional=false;weight=0;reasons.push('قرار/حدث فدرالي غير محسوم رقميًا؛ لا يُفرض اتجاه قبل ظهور المعلومة الفعلية.');}
  return {ok:true,asset,checkedAt:now,side,confidence,risk,phase,event:{id:e.id,name:e.name,time:e.time,importance,actual:released?e.actual:'',forecast:e.forecast,previous:e.previous,source:e.source},surprise:surprise==null?null:Number(surprise.toFixed(3)),directional,weight:Number(weight.toFixed(3)),reasons};
}
