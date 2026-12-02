/** Diagnostic ablation: isolate the same continuation price geometry
 * from ICT and execution gates. No new live signal, trades or backfill. */
import type {GoldCombinedLiquidity} from './gold-liquidity-meter.ts';
import type {IctDecision} from './ict-h4-context.ts';
type Side='BUY'|'SELL'|'WAIT';
type Bar={time:number;open:number;high:number;low:number;close:number};
export type PriceSetupAudit={version:'PRICE_SETUP_AUDIT_V1';issuedAt:number;geometry:Side;ict:Side;flow:Side;gate:'NO_GEOMETRY'|'NO_FLOW'|'FLOW_OPPOSITE_OR_WEAK'|'ICT_NOT_ALIGNED'|'ALL_ALIGNED';tradeAuthorized:false};
export function capturePriceSetupAudit(a:{now:number;target:number;bars:readonly Bar[];mid:number;atr:number;flow:GoldCombinedLiquidity;ict?:IctDecision;ictStructureReady?:boolean}):PriceSetupAudit|undefined{
 const {now,target,bars,mid,atr,flow,ict}=a;
 if(!Number.isSafeInteger(now)||target-now<1000||target-now>30000||bars.length!==16||bars.at(-1)!.time!==target-120000||!Number.isFinite(mid)||mid<=0||!Number.isFinite(atr)||atr<=0||bars.some((b,i)=>b.time+63000>now||i>0&&b.time-bars[i-1].time!==60000||![b.open,b.high,b.low,b.close].every(n=>Number.isFinite(n)&&n>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)))return;
 const impulse=bars.slice(-8,-3),pullback=bars.slice(-3),last=bars.at(-1)!,travel=impulse.at(-1)!.close-impulse[0].open;
 const top=Math.max(...impulse.map(b=>b.high)),bottom=Math.min(...impulse.map(b=>b.low));
 const buy=travel>=atr*.75&&Math.min(...pullback.map(b=>b.low))>=bottom&&top-Math.min(...pullback.map(b=>b.low))<=atr*2&&mid<top&&mid>=top-atr*1.25&&last.close>=pullback[0].close-atr*.4&&Math.abs(mid-last.close)<=atr*.6;
 const sell=travel<=-atr*.75&&Math.max(...pullback.map(b=>b.high))<=top&&Math.max(...pullback.map(b=>b.high))-bottom<=atr*2&&mid>bottom&&mid<=bottom+atr*1.25&&last.close<=pullback[0].close+atr*.4&&Math.abs(mid-last.close)<=atr*.6;
 const geometry:Side=buy!==sell?(buy?'BUY':'SELL'):'WAIT';
 const ready=a.ictStructureReady===true&&ict?.version==='ICT_FUSION_V1'&&ict.issuedAt===now&&ict.tradeAuthorized===false&&ict.stage!=='INVALIDATED';
 const lean:Side=ready?(ict!.h4==='BUY'||ict!.h4==='SELL'?ict!.h4:ict!.h1==='BUY'||ict!.h1==='SELL'?ict!.h1:'WAIT'):'WAIT';
 const fresh=flow.asOf!=null&&flow.asOf<=now&&now-flow.asOf<=10000&&new Set(flow.sources).size>=2&&flow.sources.some(s=>s.includes('XAUUSDT perpetual'))&&flow.state!=='CONFLICT'&&typeof flow.fastBuyPct==='number'&&Number.isFinite(flow.fastBuyPct)&&flow.fastBuyPct>=0&&flow.fastBuyPct<=100;
 const fs:Side=fresh?(flow.fastBuyPct!>=60?'BUY':flow.fastBuyPct!<=40?'SELL':'WAIT'):'WAIT';
 const gate=geometry==='WAIT'?'NO_GEOMETRY':!fresh?'NO_FLOW':fs!==geometry?'FLOW_OPPOSITE_OR_WEAK':lean!==geometry?'ICT_NOT_ALIGNED':'ALL_ALIGNED';
 return {version:'PRICE_SETUP_AUDIT_V1',issuedAt:now,geometry,ict:lean,flow:fs,gate,tradeAuthorized:false};
}
type Row={source:string;target:number;observedAt:number;outcome:string;settledAt?:number;firstThreshold?:string;priceSetupAudit?:PriceSetupAudit};
export function priceSetupAuditReport(rows:readonly Row[],now=Date.now()){
 const seen=new Set<string>(),groups=new Map<string,{source:string;gate:string;observed:number;settled:number;directionalMoves:number;geometryHits:number;geometryMisses:number}>();
 for(const r of rows){
  const p=r.priceSetupAudit;if(!p||p.version!=='PRICE_SETUP_AUDIT_V1'||p.tradeAuthorized!==false||p.issuedAt!==r.observedAt||p.issuedAt>now||!Number.isSafeInteger(r.target)||r.target%300000!==0||r.target-p.issuedAt<1000||r.target-p.issuedAt>30000||!['BUY','SELL','WAIT'].includes(p.geometry))continue;
  const id=r.source+'|'+r.target;if(seen.has(id))continue;seen.add(id);
  const key=r.source+'|'+p.gate,g=groups.get(key)??{source:r.source,gate:p.gate,observed:0,settled:0,directionalMoves:0,geometryHits:0,geometryMisses:0};groups.set(key,g);
  g.observed++;if(r.outcome!=='SETTLED'||!Number.isSafeInteger(r.settledAt)||r.settledAt!<r.target+303000||r.settledAt!>now)continue;
  g.settled++;if(r.firstThreshold==='BUY'||r.firstThreshold==='SELL'){g.directionalMoves++;if(p.geometry!=='WAIT'){if(p.geometry===r.firstThreshold)g.geometryHits++;else g.geometryMisses++;}}
 }
 return {version:'PRICE_SETUP_AUDIT_V1',scope:'FORWARD_DIRECTION_ABLATION_NOT_PROFIT',tradeAuthorized:false,groups:[...groups.values()]};
}
