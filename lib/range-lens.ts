type Bar={time:number;high:number;low:number;close:number}

// The test candle never contributes to its own break levels.
export function rangeLens(history:Bar[],period:number){
  const bars=history.slice(-period-1)
  if(bars.length!==period+1||bars.some((b,i)=>i>0&&b.time-bars[i-1].time!==300000))return null
  const last=bars[period], prior=bars.slice(0,-1)
  const high=Math.max(...prior.map(b=>b.high)),low=Math.min(...prior.map(b=>b.low))
  if(high<=low)return null
  const state=last.close>high?'إغلاق فوق القمة':last.close<low?'إغلاق تحت القاع':
    last.high>high&&last.low<low?'اختبار الطرفين والعودة':
    last.high>high?'عودة من فوق القمة':last.low<low?'عودة من تحت القاع':'داخل النطاق'
  return {high,low,state,position:Math.max(0,Math.min(100,100*(last.close-low)/(high-low)))}
}
