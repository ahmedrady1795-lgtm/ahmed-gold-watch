export type ChartBar={time:number;open:number;high:number;low:number;close:number};
export const chartWindows=[24,48,96,144] as const;
export type ChartWindow=typeof chartWindows[number];
export function findBar(x:number,left:number,stride:number,count:number){
 if(!Number.isFinite(x)||!Number.isFinite(stride)||stride<=0||x<left||x>=left+count*stride)return -1;
 return Math.floor((x-left)/stride);
}
// Warm up on all closed M5 data, not just the visible range. A gap starts
// another warm-up. No path extrapolates into a live or hypothetical bar.
export function chartEMA(bars:readonly ChartBar[],period:9|21){
 let value=0,run=0;
 const k=2/(period+1);
 return bars.map((bar,i)=>{
   if(i&&bar.time!==bars[i-1].time+300000){run=0;value=0;}
   run++;
   if(run<=period){value+=bar.close;if(run===period)value/=period;}
   else value+=k*(bar.close-value);
   return run<period?null:value;
 });
}
export function averagePath(values:readonly (number|null)[],count:number,left:number,stride:number,y:(v:number)=>number){
 if(count<=0)return '';
 let down=false;
 return values.slice(-count).map((v,i)=>{
   if(v==null){down=false;return '';}
   const cmd=down?'L':'M';down=true;
   return cmd+(left+(i+.5)*stride).toFixed(2)+' '+y(v).toFixed(2);
 }).join(' ');
}
