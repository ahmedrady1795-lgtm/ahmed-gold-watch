/** Presentation only: SVG geometry follows the actual panel on desktop.
 * Keep the legacy mobile viewBox, where annotations have a deliberately
 * reserved context lane. No price, forecast, target, or entry logic here. */
export function qannasChartGeometry(desktop: boolean, measuredWidth=0, measuredHeight=0) {
  const mobile = {W:492,H:704,left:8,split:320,end:422,plotTop:26,plotBottom:671};
  if(!desktop || !Number.isFinite(measuredWidth) || !Number.isFinite(measuredHeight) ||
    measuredWidth<600 || measuredHeight<300) return mobile;
  const W=Math.round(Math.min(2560,measuredWidth));
  const H=Math.round(Math.min(1200,measuredHeight));
  const left=12,end=W-92;
  const split=Math.round(left+(end-left)*.72);
  return {W,H,left,split,end,plotTop:32,plotBottom:H-34};
}
