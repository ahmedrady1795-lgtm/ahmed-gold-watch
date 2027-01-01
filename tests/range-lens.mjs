import assert from 'node:assert/strict'
import {rangeLens} from '../lib/range-lens.ts'
for(const p of [12,24,36]){
 const bars=Array.from({length:p+1},(_,i)=>({time:i*300000,high:105,low:95,close:100}))
 const test=(high,low,close)=>rangeLens([...bars.slice(0,p),{time:p*300000,high,low,close}],p)
 assert.equal(test(110,99,107).state,'إغلاق فوق القمة')
 assert.equal(test(110,99,105).state,'عودة من فوق القمة')
 assert.equal(test(101,90,92).position,0)
 assert.equal(test(110,90,100).state,'اختبار الطرفين والعودة')
 assert.equal(rangeLens(bars.slice(1),p),null)
 bars[2].time+=300000
 assert.equal(rangeLens(bars,p),null)
}
