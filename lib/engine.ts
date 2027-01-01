export type Candle={time:number;open:number;high:number;low:number;close:number;tickVolume?:number;realVolume?:number;spread?:number};
export type Event={id:string;time:number;name:string;importance:number;actual:string;forecast:string;previous:string;source:string;exactTime:boolean;scheduleSnapshot?:string};
export type Rules={before:number;after:number;adx:number;spike:number;minScore:number};
export const defaults:Rules={before:15,after:15,adx:22,spike:2,minScore:76};

export type IndicatorSet={
  ema20:number;ema50:number;ema200:number;rsi:number;atr:number;adx:number;plusDI:number;minusDI:number;volatility:number;
  macd:number;macdSignal:number;macdHist:number;bbMid:number;bbUpper:number;bbLower:number;bbWidth:number;stochK:number;stochD:number;
};

const avg=(a:number[])=>a.length?a.reduce((s,v)=>s+v,0)/a.length:NaN;
export function ema(a:number[],n:number){if(a.length<n)return NaN;let x=avg(a.slice(0,n));for(let i=n;i<a.length;i++)x+=2/(n+1)*(a[i]-x);return x;}
function emaAll(a:number[],n:number){const out=new Array(a.length).fill(NaN);if(a.length<n)return out;let x=avg(a.slice(0,n));out[n-1]=x;for(let i=n;i<a.length;i++){x+=2/(n+1)*(a[i]-x);out[i]=x;}return out;}
function rma(a:number[],n:number){if(a.length<n)return NaN;let x=avg(a.slice(0,n));for(let i=n;i<a.length;i++)x=(x*(n-1)+a[i])/n;return x;}
function std(a:number[]){const m=avg(a);return Math.sqrt(avg(a.map(v=>(v-m)**2)));}
function macd(closes:number[]){const a=emaAll(closes,12),b=emaAll(closes,26),line:number[]=[];for(let i=25;i<closes.length;i++)if(Number.isFinite(a[i])&&Number.isFinite(b[i]))line.push(a[i]-b[i]);const signal=ema(line,9),value=line.at(-1)??NaN;return {macd:value,signal,hist:value-signal};}
function stoch(c:Candle[],n=14){const ks:number[]=[];for(let j=Math.max(n-1,c.length-3);j<c.length;j++){const w=c.slice(j-n+1,j+1);if(w.length<n)continue;const hi=Math.max(...w.map(x=>x.high)),lo=Math.min(...w.map(x=>x.low));ks.push(hi===lo?50:100*(c[j].close-lo)/(hi-lo));}return {k:ks.at(-1)??NaN,d:avg(ks.slice(-3))};}
function directional(c:Candle[],n=14){
  const tr:number[]=[],plus:number[]=[],minus:number[]=[];
  for(let i=1;i<c.length;i++){
    const up=c[i].high-c[i-1].high,down=c[i-1].low-c[i].low;
    tr.push(Math.max(c[i].high-c[i].low,Math.abs(c[i].high-c[i-1].close),Math.abs(c[i].low-c[i-1].close)));
    plus.push(up>down&&up>0?up:0);minus.push(down>up&&down>0?down:0);
  }
  if(tr.length<n)return {atr:NaN,adx:NaN,plusDI:NaN,minusDI:NaN};
  let atr=avg(tr.slice(0,n)),p=avg(plus.slice(0,n)),m=avg(minus.slice(0,n));
  // Wilder's first DX belongs to the initial n-period seed, not the next bar.
  const dx:number[]=[p+m?100*Math.abs(p-m)/(p+m):0];
  for(let i=n;i<tr.length;i++){
    atr=(atr*(n-1)+tr[i])/n;p=(p*(n-1)+plus[i])/n;m=(m*(n-1)+minus[i])/n;
    dx.push(p+m?100*Math.abs(p-m)/(p+m):0);
  }
  return {atr,adx:rma(dx,n),plusDI:atr?100*p/atr:0,minusDI:atr?100*m/atr:0};
}
export function indicators(c:Candle[]):IndicatorSet{
  const closes=c.map(x=>x.close),gains:number[]=[],losses:number[]=[];for(let i=1;i<c.length;i++){const d=c[i].close-c[i-1].close;gains.push(Math.max(d,0));losses.push(Math.max(-d,0));}
  const g=rma(gains,14),l=rma(losses,14),rsi=g===0&&l===0?50:l===0?100:100-100/(1+g/l),dir=directional(c,14),mc=macd(closes),bb=closes.slice(-20),mid=avg(bb),sd=std(bb),st=stoch(c),trs:number[]=[];
  for(let i=1;i<c.length;i++)trs.push(Math.max(c[i].high-c[i].low,Math.abs(c[i].high-c[i-1].close),Math.abs(c[i].low-c[i-1].close)));
  const recentAtr:number[]=[];for(let i=Math.max(14,trs.length-34);i<trs.length;i++)recentAtr.push(rma(trs.slice(0,i+1),14));const baseline=recentAtr.slice(0,-1).filter(Number.isFinite).sort((a,b)=>a-b),median=baseline.length?baseline[Math.floor(baseline.length/2)]:NaN;
  return {ema20:ema(closes,20),ema50:ema(closes,50),ema200:ema(closes,200),rsi,atr:dir.atr,adx:dir.adx,plusDI:dir.plusDI,minusDI:dir.minusDI,volatility:Number.isFinite(median)&&median>0?dir.atr/median:1,macd:mc.macd,macdSignal:mc.signal,macdHist:mc.hist,bbMid:mid,bbUpper:mid+2*sd,bbLower:mid-2*sd,bbWidth:mid?4*sd/mid:0,stochK:st.k,stochD:st.d};
}
function closed(c:Candle[],ms:number,now:number){return c.filter(x=>x.time+ms<=now);}
function trendLong(i:IndicatorSet,last:number){return i.ema20>i.ema50&&last>i.ema200;}
function trendShort(i:IndicatorSet,last:number){return i.ema20<i.ema50&&last<i.ema200;}
function add(ok:boolean,w:number){return ok?w:0;}
function unit(v:number){return Math.max(0,Math.min(1,Number.isFinite(v)?v:0));}
function directionalStrength(v:number,scale:number){return unit(v/Math.max(1e-9,scale));}
function indicatorFamilyPower(long:boolean,i:IndicatorSet,p:number){
  const dir=long?1:-1,atr=Math.max(1e-9,Number(i.atr||0));
  const emaFast=dir*(i.ema20-i.ema50)/atr;
  const emaAnchor=dir*(p-i.ema200)/atr;
  const trend=unit(directionalStrength(emaFast,.42)*.58+directionalStrength(emaAnchor,.75)*.42);
  const macd=directionalStrength(dir*i.macdHist/atr,.16);
  const diGap=dir*(i.plusDI-i.minusDI);
  const dmi=unit(directionalStrength(diGap,22)*.68+directionalStrength(i.adx-12,24)*.32);
  const rsiSigned=dir*(i.rsi-50);
  const rsi=unit(directionalStrength(rsiSigned,18)*(i.rsi>=18&&i.rsi<=82?1:.72));
  const stochSigned=dir*(i.stochK-i.stochD);
  const stoch=unit(directionalStrength(stochSigned,16)*.70+directionalStrength(dir*(i.stochK-50),35)*.30);
  const halfBand=Math.max(1e-9,(i.bbUpper-i.bbLower)/2);
  const bbPos=dir*(p-i.bbMid)/halfBand;
  const bollinger=unit((bbPos+1)/2);
  const volQuality=unit(1-Math.abs(Math.log(Math.max(.25,i.volatility||1)))/Math.log(4));
  return {trend,macd,dmi,rsi,stoch,bollinger,volQuality};
}
export function scoreFrames(side:'long'|'short',f:{m1:IndicatorSet;m5:IndicatorSet;m15:IndicatorSet;h1:IndicatorSet},last:{m1:number;m5:number;m15:number;h1:number},breakout:boolean){
  const long=side==='long';
  const p1=indicatorFamilyPower(long,f.m1,last.m1),p5=indicatorFamilyPower(long,f.m5,last.m5),p15=indicatorFamilyPower(long,f.m15,last.m15),ph=indicatorFamilyPower(long,f.h1,last.h1);
  const trend=(p5.trend*.28+p15.trend*.36+ph.trend*.36)*30;
  const momentum=(p1.macd*.20+p5.macd*.42+p15.macd*.38)*22;
  const directional=(p5.dmi*.52+p15.dmi*.30+ph.dmi*.18)*18;
  const oscillators=((p5.rsi*.58+p1.rsi*.16+p15.rsi*.26)*.55+(p1.stoch*.55+p5.stoch*.45)*.45)*12;
  const location=(p1.bollinger*.26+p5.bollinger*.52+p15.bollinger*.22)*8;
  const timeframeAgreement=[p1.trend,p5.trend,p15.trend,ph.trend].filter(v=>v>=.55).length;
  const agreement=Math.max(0,(timeframeAgreement-1)/3)*4;
  const breakoutPower=breakout?6:0;
  const quality=(p1.volQuality*.15+p5.volQuality*.45+p15.volQuality*.25+ph.volQuality*.15);
  const raw=trend+momentum+directional+oscillators+location+agreement+breakoutPower;
  return Math.round(Math.max(0,Math.min(100,raw*(.78+.22*quality))));
}

export type RegimeKey='trend_up'|'trend_down'|'range'|'high_vol'|'shock'|'unknown';
export type MarketRegime={key:RegimeKey;label:string;confidence:number;reason:string};
export function detectRegime(f:{m1:IndicatorSet;m5:IndicatorSet;m15:IndicatorSet;h1:IndicatorSet},last5:number,longBreak=false,shortBreak=false):MarketRegime{
  const vals=[f.m5.adx,f.m15.adx,f.h1.adx,f.m5.volatility,f.m5.bbWidth,last5];
  if(vals.some(v=>!Number.isFinite(v)))return {key:'unknown',label:'غير محسوم',confidence:0,reason:'المؤشرات غير مكتملة.'};
  const bull=f.m15.ema20>f.m15.ema50&&f.h1.ema20>f.h1.ema50&&f.m5.plusDI>f.m5.minusDI;
  const bear=f.m15.ema20<f.m15.ema50&&f.h1.ema20<f.h1.ema50&&f.m5.minusDI>f.m5.plusDI;
  const strength=(f.m5.adx+f.m15.adx+f.h1.adx)/3;
  if(f.m5.volatility>=2.2||f.m5.bbWidth>=0.04)return {key:'shock',label:'صدمة / تذبذب استثنائي',confidence:92,reason:'ATR أو اتساع Bollinger أعلى من النطاق الآمن.'};
  if(f.m5.volatility>=1.4||f.m5.bbWidth>=0.022)return {key:'high_vol',label:'تذبذب مرتفع',confidence:Math.min(90,Math.round(55+strength)),reason:'الحركة أسرع من المعتاد؛ يلزم توافق أعلى وتنفيذ أدق.'};
  if(bull&&strength>=21)return {key:'trend_up',label:'اتجاه صاعد',confidence:Math.min(95,Math.round(50+strength)),reason:'EMA واتجاه DI متوافقان صعوداً عبر M15/H1.'};
  if(bear&&strength>=21)return {key:'trend_down',label:'اتجاه هابط',confidence:Math.min(95,Math.round(50+strength)),reason:'EMA واتجاه DI متوافقان هبوطاً عبر M15/H1.'};
  if(strength<20&&!longBreak&&!shortBreak)return {key:'range',label:'سوق عرضي / Range',confidence:Math.min(90,Math.round(75-strength/2)),reason:'ADX ضعيف ولا يوجد كسر نطاق مؤكد.'};
  return {key:'range',label:'انتقال / Range',confidence:58,reason:'الأطر غير متوافقة بما يكفي لتصنيف اتجاه مستقر.'};
}

export function analyze(c1:Candle[],c5:Candle[],c15:Candle[],c60:Candle[],events:Event[],newsReady:boolean,now:number,r:Rules=defaults){
  const a1=closed(c1,60000,now),a5=closed(c5,300000,now),a15=closed(c15,900000,now),a60=closed(c60,3600000,now);
  const baseStop=(reason:string)=>({state:'stop' as const,title:'توقف عن فتح صفقات',reason,metrics:null,frames:null,levels:null,score:null,regime:null,news:null,signal:null});
  const invalid=(series:Candle[],ms:number)=>series.some((c,i)=>![c.time,c.open,c.high,c.low,c.close].every(Number.isFinite)||c.time>now||c.time%ms!==0||c.low<=0||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||(i>0&&c.time<=series[i-1].time));
  const hasRecentGap=(series:Candle[],ms:number)=>series.slice(-20).some((c,i,recent)=>i>0&&c.time-recent[i-1].time!==ms);
  if(invalid(c1,60000)||invalid(c5,300000)||invalid(c15,900000)||invalid(c60,3600000))return baseStop('شموع غير صالحة أو مكررة أو بتوقيت مستقبلي؛ لا إشارة.');
  if(hasRecentGap(a1,60000)||hasRecentGap(a5,300000)||hasRecentGap(a15,900000)||hasRecentGap(a60,3600000))return baseStop('فجوات في آخر 20 شمعة؛ انتظر اكتمال السلسلة قبل تقييم الدخول.');
  if(a1.length<80||a5.length<220||a15.length<220||a60.length<220)return baseStop('بيانات M1/M5/M15/H1 غير كافية أو غير متصلة.');
  const stale=now-(a1.at(-1)!.time+60000)>180000||now-(a5.at(-1)!.time+300000)>420000||now-(a15.at(-1)!.time+900000)>1020000||now-(a60.at(-1)!.time+3600000)>4200000;
  const i1=indicators(a1),i5=indicators(a5),i15=indicators(a15),i60=indicators(a60),last1=a1.at(-1)!,last5=a5.at(-1)!,last15=a15.at(-1)!,last60=a60.at(-1)!;
  const past=a5.slice(-21,-1),high=Math.max(...past.map(c=>c.high)),low=Math.min(...past.map(c=>c.low)),recent1=a1.slice(-11,-1),high1=Math.max(...recent1.map(c=>c.high)),low1=Math.min(...recent1.map(c=>c.low));
  const levels={high,low,high1,low1,sweep:last5.high>high&&last5.close<high?'اختراق القمة والعودة أسفلها':last5.low<low&&last5.close>low?'كسر القاع والعودة أعلاه':'لا يوجد سحب ظاهر في آخر شمعة M5'};
  const frames={m1:i1,m5:i5,m15:i15,h1:i60},last={m1:last1.close,m5:last5.close,m15:last15.close,h1:last60.close};
  const longBreak=last5.close>high||last1.close>high1,shortBreak=last5.close<low||last1.close<low1,longScore=scoreFrames('long',frames,last,longBreak),shortScore=scoreFrames('short',frames,last,shortBreak),score={long:longScore,short:shortScore,threshold:r.minScore};
  const regime=detectRegime(frames,last5.close,longBreak,shortBreak);
  const base={metrics:i5,frames,levels,score,regime,news:null as any,signal:null as any,newsCoverage:newsReady?'ready':'degraded'};
  if(stale)return {...base,state:'stop' as const,title:'قراءة تاريخية — السوق مغلق أو البيانات متأخرة',reason:'المؤشرات المعروضة تخص آخر شموع متاحة وليست تحليلاً لحظياً. الإشارات متوقفة حتى وصول بيانات حديثة.',signal:null};
  const newsEvent=newsReady?events.find(e=>e.importance===3&&e.exactTime&&now>=e.time-r.before*60000&&now<=e.time+r.after*60000):undefined;
  if(newsEvent){
    const mins=(now-newsEvent.time)/60000,news={active:true,event:newsEvent,phase:mins<0?'armed':'released',minutesFromRelease:mins};
    const newsBase={...base,news};
    if(mins<0)return {...newsBase,state:'wait' as const,title:'وضع الأخبار متأهب',reason:`${newsEvent.name} خلال ${Math.max(0,Math.ceil(-mins))} دقيقة. لا دخول قبل النتيجة؛ ينتظر المحرك Actual ثم تأكيد M1.`,signal:null};
    if(!newsEvent.actual.trim())return {...newsBase,state:'wait' as const,title:'الخبر صدر · انتظار النتيجة',reason:`${newsEvent.name}: المصدر لم يرسل Actual بعد. لا يتم تخمين النتيجة أو الاتجاه.`,signal:null};
    const pre=a1.filter(c=>c.time+60000<=newsEvent.time).slice(-6),post=a1.filter(c=>c.time>=newsEvent.time&&c.time+60000<=now).slice(-3);
    if(pre.length<4||post.length<1)return {...newsBase,state:'wait' as const,title:'النتيجة وصلت · انتظار أول تأكيد M1',reason:`Actual ${newsEvent.actual} مقابل Forecast ${newsEvent.forecast||'—'}. ننتظر شمعة M1 مغلقة بعد الإصدار قبل أي دخول.`,signal:null};
    const preHigh=Math.max(...pre.map(c=>c.high)),preLow=Math.min(...pre.map(c=>c.low)),reaction=post.at(-1)!,range=reaction.high-reaction.low,body=Math.abs(reaction.close-reaction.open),bodyRatio=range>0?body/range:0,momentum=i1.atr>0?range/i1.atr:0;
    const whipsaw=post.some(c=>c.high>preHigh&&c.low<preLow),newsSide=reaction.close>preHigh?'buy':reaction.close<preLow?'sell':null,best=newsSide==='buy'?longScore:newsSide==='sell'?shortScore:Math.max(longScore,shortScore),opposite=newsSide==='buy'?shortScore:longScore,techGap=Math.abs(best-opposite),newsThreshold=Math.max(68,r.minScore-6);
    if(whipsaw||momentum>4.5)return {...newsBase,state:'wait' as const,title:'خبر قوي · Whipsaw/اندفاع مبالغ',reason:`${newsEvent.name}: الحركة عبرت جانبي نطاق ما قبل الخبر أو تجاوزت حد الاندفاع الآمن (${momentum.toFixed(1)}× ATR M1). لا مطاردة للسعر.`,signal:null};
    if(!newsSide||bodyRatio<.55||momentum<1.1)return {...newsBase,state:'wait' as const,title:'خبر قوي · انتظار كسر مؤكد',reason:`${newsEvent.name}: Actual ${newsEvent.actual} مقابل Forecast ${newsEvent.forecast||'—'}. رد الفعل الحالي لم يغلق خارج نطاق ما قبل الخبر بجسم قوي كفاية.`,signal:null};
    if(best<newsThreshold||techGap<8)return {...newsBase,state:'wait' as const,title:'كسر الخبر موجود · التوافق غير كافٍ',reason:`اتجاه السعر ${newsSide==='buy'?'صاعد':'هابط'} بعد ${newsEvent.name}، لكن التوافق الفني ${best}/100 والفارق ${techGap}؛ يلزم ${newsThreshold}/100 وفارق ≥ 8.`,signal:null};
    const buy=newsSide==='buy',entry=last1.close,postLow=Math.min(...post.map(c=>c.low)),postHigh=Math.max(...post.map(c=>c.high)),rawSl=buy?postLow-.15*i1.atr:postHigh+.15*i1.atr,maxRisk=1.8*i5.atr,minRisk=.45*i5.atr;
    let sl=buy?Math.max(rawSl,entry-maxRisk):Math.min(rawSl,entry+maxRisk),risk=Math.abs(entry-sl);
    if(risk<minRisk){sl=buy?entry-minRisk:entry+minRisk;risk=minRisk;}
    if(risk>0&&risk<=maxRisk*1.000001){const dir=buy?1:-1,newsScore=Math.min(100,Math.round(best+Math.min(8,Math.max(0,(bodyRatio-.55)*20))+Math.min(6,Math.max(0,(momentum-1.1)*3))));return {...newsBase,state:'setup' as const,title:buy?'NEWS MODE · مراقبة شراء':'NEWS MODE · مراقبة بيع',reason:`${newsEvent.name}: Actual ${newsEvent.actual} مقابل Forecast ${newsEvent.forecast||'—'}. السعر أكد ${buy?'صعوداً':'هبوطاً'} بإغلاق M1 خارج نطاق ما قبل الخبر؛ حركة ${momentum.toFixed(1)}× ATR وجسم ${Math.round(bodyRatio*100)}%. التنفيذ يظل مشروطاً بسبريد وTick الوسيط.`,signal:{id:`news:${newsEvent.id}:${last1.time}:${buy?'buy':'sell'}`,mode:'news',eventId:newsEvent.id,eventName:newsEvent.name,actual:newsEvent.actual,forecast:newsEvent.forecast,side:buy?'شراء':'بيع',sideCode:buy?'buy':'sell',entry,sl,tp:entry+dir*1.8*risk,time:last1.time+60000,score:newsScore,technicalScore:best,rr:1.8}};}
    return {...newsBase,state:'wait' as const,title:'NEWS MODE · مخاطرة غير صالحة',reason:'رد الفعل موجود لكن مسافة الوقف الناتجة غير مناسبة بالنسبة إلى ATR الحالي.',signal:null};
  }

  if(i5.atr<=0||i5.volatility>r.spike||last5.high-last5.low>3*i5.atr||regime.key==='shock')return {...baseStop('تذبذب غير طبيعي أو صدمة سوقية خارج نافذة خبر مؤكدة؛ انتظر عودة المدى لطبيعته.'),...base};
  if(i5.adx<r.adx)return {...baseStop('قوة الاتجاه أقل من الحد المحدد حسب ADX؛ لا دخول.'),...base};
  const side=longScore>=shortScore?'buy':'sell',best=Math.max(longScore,shortScore),gap=Math.abs(longScore-shortScore),buySide=side==='buy';
  const cleanTrend=(regime.key==='trend_up'||regime.key==='trend_down')&&i5.adx>=25&&i15.adx>=20;
  const regimeThreshold=Math.max(68,r.minScore+(regime.key==='range'?5:regime.key==='high_vol'?3:cleanTrend?-4:0));
  const regimeSideOk=buySide?regime.key!=='trend_down':regime.key!=='trend_up',rangeBreakOk=regime.key!=='range'||(buySide?longBreak:shortBreak),qualified=best>=regimeThreshold&&gap>=10&&regimeSideOk&&rangeBreakOk;
  if(qualified){const buy=side==='buy',entry=last1.close,recent=a5.slice(-12),swing=buy?Math.min(...recent.map(x=>x.low)):Math.max(...recent.map(x=>x.high)),raw=buy?Math.min(swing,entry-1.2*i5.atr):Math.max(swing,entry+1.2*i5.atr),cap=buy?entry-2.2*i5.atr:entry+2.2*i5.atr,sl=buy?Math.max(raw,cap):Math.min(raw,cap),risk=Math.abs(entry-sl);if(risk>0&&risk<=2.25*i5.atr){const dir=buy?1:-1;return {...base,state:'setup' as const,title:buy?'توافق قوي لمراقبة شراء':'توافق قوي لمراقبة بيع',reason:`درجة التوافق ${best}/100 مع فارق ${gap} نقطة. حالة السوق: ${regime.label}. يلزم بقاء البيانات حديثة والسبريد ضمن الحد.`,signal:{id:String(last1.time)+(buy?'buy':'sell'),mode:'standard',side:buy?'شراء':'بيع',sideCode:buy?'buy':'sell',entry,sl,tp:entry+dir*1.8*risk,time:last1.time+60000,score:best,rr:1.8}};}}
  return {...base,state:'wait' as const,title:'انتظار اكتمال التوافق',reason:`أقوى قراءة الآن ${best}/100 (${longScore} شراء مقابل ${shortScore} بيع). حالة السوق: ${regime.label}. الحد الفعلي الآن ${regimeThreshold}/100 مع فارق اتجاه واضح.`,signal:null};
}

export function scalpAnalyze(c1:Candle[],c5:Candle[],now:number,price?:number|null){
  const a1=closed(c1,60000,now),a5=closed(c5,300000,now);
  const wait=(reason:string,extra:any={})=>({state:'wait' as const,action:'WAIT' as const,title:'M1 SCALP · WAIT',reason,score:{long:0,short:0,threshold:60},trade:null,...extra});
  if(a1.length<80||a5.length<80)return wait('بيانات M1/M5 غير كافية للسكالب.');
  const l1=a1.at(-1)!,l5=a5.at(-1)!,age1=now-(l1.time+60000),age5=now-(l5.time+300000);
  if(age1>180000||age5>600000)return wait('بيانات السكالب متأخرة.');
  const i1=indicators(a1),i5=indicators(a5);
  if(![i1.atr,i1.adx,i1.rsi,i1.macdHist,i1.stochK,i1.stochD,i5.ema20,i5.ema50,i5.adx,i5.plusDI,i5.minusDI].every(Number.isFinite)||i1.atr<=0)return wait('مؤشرات السكالب غير مكتملة.');

  const p=Number.isFinite(Number(price))&&Number(price)>0?Number(price):l1.close;
  const prior7=a1.slice(-8,-1),prior12=a1.slice(-13,-1),hi=Math.max(...prior7.map(x=>x.high)),lo=Math.min(...prior7.map(x=>x.low));
  const hi12=Math.max(...prior12.map(x=>x.high)),lo12=Math.min(...prior12.map(x=>x.low));
  const prev3=a1.slice(-4,-1),base3=prev3.length?prev3[0].close:l1.open;
  const prev6=a1.slice(-7,-1),base6=prev6.length?prev6[0].close:l1.open;
  const momentum=(l1.close-base3)/i1.atr,momentum6=(l1.close-base6)/i1.atr,liveMove=(p-l1.close)/i1.atr;
  const accel=momentum-momentum6/2;
  const range=Math.max(1e-9,l1.high-l1.low),body=(l1.close-l1.open)/range;
  const upperWick=(l1.high-Math.max(l1.open,l1.close))/range,lowerWick=(Math.min(l1.open,l1.close)-l1.low)/range;
  const wickBias=lowerWick-upperWick;
  const longBreak=l1.close>hi||p>hi,shortBreak=l1.close<lo||p<lo;
  const rangePos=(p-lo12)/Math.max(1e-9,hi12-lo12);
  const recentRanges=a1.slice(-5).map(x=>x.high-x.low),olderRanges=a1.slice(-15,-5).map(x=>x.high-x.low);
  const compression=1-(avg(recentRanges)/Math.max(1e-9,avg(olderRanges)));
  const path=a1.slice(-7).map(x=>x.close),pathLen=path.slice(1).reduce((s,v,j)=>s+Math.abs(v-path[j]),0),efficiency=pathLen?Math.abs(path.at(-1)!-path[0])/pathLen:0;
  const reclaimUp=l1.low<lo&&l1.close>lo&&body>0;
  const reclaimDown=l1.high>hi&&l1.close<hi&&body<0;
  const impulseUp=(body>=.52&&momentum>=.18)||(liveMove>=.08&&momentum>=.08);
  const impulseDown=(body<=-.52&&momentum<=-.18)||(liveMove<=-.08&&momentum<=-.08);
  const m5Bull=i5.ema20>=i5.ema50,m5Bear=i5.ema20<=i5.ema50;
  const m5DiBull=i5.plusDI>=i5.minusDI,m5DiBear=i5.minusDI>=i5.plusDI;
  const trendStrength=Math.min(1.35,Math.max(.35,Number(i5.adx||0)/22));
  const reversalUp=(rangePos<=.28||reclaimUp)&&(wickBias>=.12||Number(i1.rsi)<=43)&&(i1.stochK>=i1.stochD||body>0);
  const reversalDown=(rangePos>=.72||reclaimDown)&&(wickBias<=-.12||Number(i1.rsi)>=57)&&(i1.stochK<=i1.stochD||body<0);

  const indicatorPower=(long:boolean)=>{
    const dir=long?1:-1;
    const p1=indicatorFamilyPower(long,i1,l1.close),p5=indicatorFamilyPower(long,i5,l5.close);
    const ema=unit(p1.trend*.68+p5.trend*.32);
    const macd=unit(p1.macd*.72+p5.macd*.28);
    const dmi=unit(p1.dmi*.70+p5.dmi*.30);
    const oscillator=unit((p1.rsi*.52+p1.stoch*.48)*.82+(p5.rsi*.55+p5.stoch*.45)*.18);
    const bollinger=unit(p1.bollinger*.74+p5.bollinger*.26);
    const momentumPower=unit(
      directionalStrength(dir*momentum,.28)*.34+
      directionalStrength(dir*accel,.12)*.22+
      directionalStrength(dir*liveMove,.12)*.18+
      directionalStrength(dir*momentum6,.42)*.26
    );
    const candlePower=unit(
      directionalStrength(dir*body,.55)*.30+
      directionalStrength(dir*wickBias,.22)*.18+
      ((long?reclaimUp:reclaimDown)?1:0)*.22+
      ((long?impulseUp:impulseDown)?1:0)*.18+
      ((long?longBreak:shortBreak)?1:0)*.12
    );
    const pathPower=unit(
      directionalStrength(dir*momentum6,.50)*.36+
      unit((efficiency-.18)/.62)*.34+
      unit(Math.max(0,compression)/.42)*((long?impulseUp||longBreak:impulseDown||shortBreak)?1:.45)*.30
    );
    const context=unit(
      ((long?m5Bull:m5Bear)?1:0)*.42+
      ((long?m5DiBull:m5DiBear)?1:0)*.34+
      directionalStrength(Number(i5.adx)-12,24)*.24
    );
    const reversal=(long?reversalUp:reversalDown)?1:0;
    const quality=unit(p1.volQuality*.66+p5.volQuality*.34);
    const families={
      ema:Number((ema*100).toFixed(1)),macd:Number((macd*100).toFixed(1)),dmi:Number((dmi*100).toFixed(1)),
      oscillator:Number((oscillator*100).toFixed(1)),bollinger:Number((bollinger*100).toFixed(1)),
      momentum:Number((momentumPower*100).toFixed(1)),priceAction:Number((candlePower*100).toFixed(1)),
      path:Number((pathPower*100).toFixed(1)),context:Number((context*100).toFixed(1)),reversal:Number((reversal*100).toFixed(1))
    };
    const raw=
      ema*12+macd*11+dmi*10+oscillator*8+bollinger*5+
      momentumPower*17+candlePower*16+pathPower*9+context*8+reversal*4;
    const total=Math.round(Math.max(0,Math.min(100,raw*(.82+.18*quality))));
    return {total,families,quality:Number((quality*100).toFixed(1))};
  };

  const longPower=indicatorPower(true),shortPower=indicatorPower(false);
  const long=longPower.total,short=shortPower.total,buySide=long>=short,best=Math.max(long,short),gap=Math.abs(long-short);
  const side=buySide?'buy':'sell',breakActive=buySide?longBreak:shortBreak,reversalActive=buySide?reversalUp:reversalDown,impulseActive=buySide?impulseUp:impulseDown;
  const m5Aligned=buySide?m5Bull:m5Bear,m5DiAligned=buySide?m5DiBull:m5DiBear;
  const mode=reversalActive?'REVERSAL':breakActive?'BREAKOUT':impulseActive?'MOMENTUM':compression>=.18?'COMPRESSION':'FLOW';

  const candleAtr=(l1.high-l1.low)/i1.atr;
  const volatilityOk=i1.volatility<=3.15&&candleAtr<=4.2;
  let threshold=60;
  if(mode==='BREAKOUT'||mode==='MOMENTUM')threshold-=3;
  if(mode==='REVERSAL')threshold-=2;
  if(m5Aligned&&m5DiAligned)threshold-=2;
  if(Number(i5.adx)<18)threshold+=2;
  if(i1.volatility>1.8)threshold+=2;
  if(Math.abs(liveMove)>=.10)threshold-=2;
  threshold=Math.max(54,Math.min(66,threshold));

  let minGap=(mode==='BREAKOUT'||mode==='MOMENTUM')?6:7;
  if(reversalActive)minGap=6;
  if(!m5Aligned&&!reversalActive&&!breakActive)minGap+=2;

  const qualified=best>=threshold&&gap>=minGap&&volatilityOk;
  const watch=best>=threshold-6&&gap>=Math.max(4,minGap-2)&&volatilityOk;
  const action=qualified?(buySide?'BUY' as const:'SELL' as const):watch?(buySide?'BUY' as const:'SELL' as const):'WAIT' as const;
  const state=qualified?'setup' as const:watch?'watch' as const:'wait' as const;

  const diagnostics={
    indicators:{m1:i1,m5:i5},
    score:{long,short,threshold},
    momentum:Number(momentum.toFixed(2)),momentum6:Number(momentum6.toFixed(2)),accel:Number(accel.toFixed(2)),liveMove:Number(liveMove.toFixed(2)),
    priceAction:{body:Number(body.toFixed(2)),wickBias:Number(wickBias.toFixed(2)),rangePos:Number(rangePos.toFixed(2)),compression:Number(compression.toFixed(2)),efficiency:Number(efficiency.toFixed(2)),reclaimUp,reclaimDown},
    breakout:{long:longBreak,short:shortBreak},
    adaptive:{mode,m5Aligned,m5DiAligned,trendStrength:Number(trendStrength.toFixed(2)),minGap,volatilityOk,candleAtr:Number(candleAtr.toFixed(2))},
    indicatorPower:{long:longPower,short:shortPower,dominant:buySide?longPower:shortPower},
    dataAgeMs:{m1:age1,m5:age5}
  };

  const helperSide=watch?(buySide?'BUY' as const:'SELL' as const):'WAIT' as const;
  const helperConfidence=Math.round(Math.max(0,Math.min(90,best*.72+gap*.9+(m5Aligned?5:0)+(reversalActive||breakActive?5:0))));
  return {
    state:'helper' as const,
    action:'WAIT' as const,
    title:'AMBUSH TECH HELPER',
    reason:`مساعد فني لـ Ambush فقط · ${mode} · شراء ${long} / بيع ${short} · لا يصدر صفقة مستقلة.`,
    ...diagnostics,
    trade:null,
    early:false,
    helperOnly:true,
    helperSide,
    helperConfidence,
    confidence:helperConfidence
  };
}

export function surprise(e:Event){if(!e.actual||!e.forecast)return 'لم تصدر نتيجة قابلة للمقارنة بعد.';const rx=/^\s*(-?[\d,.]+)\s*([%KMB]?)\s*$/i,a=e.actual.match(rx),f=e.forecast.match(rx);if(!a||!f||a[2].toUpperCase()!==f[2].toUpperCase())return 'نتيجة تحتاج قراءة تفصيلية؛ لا اتجاه تلقائي.';const delta=Number(a[1].replaceAll(',',''))-Number(f[1].replaceAll(',',''));return delta===0?'النتيجة توافق التوقعات؛ راقب رد فعل السعر.':`النتيجة ${delta>0?'أعلى':'أقل'} من التوقعات. أثرها على الذهب غير محسوم دون العوائد والدولار ورد فعل السعر.`;}
