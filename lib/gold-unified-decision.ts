/** QANNAS unified prospective research. Price setup and execution pressure
 * are different evidence families; correlated votes are not multiplied.
 * Never places orders or promotes a model. News is a risk tag, not direction. */
import type {GoldCombinedLiquidity,GoldPressureWindow} from './gold-liquidity-meter.ts';
import type {Variant} from './gold-edge-variants.ts';
import type {IctDecision} from './ict-h4-context.ts';
import type {PrewaveDecision} from './sniper-prewave.ts';
import {settleGoldEdge,validTrial,type EdgePlan,type EdgeResult} from './gold-edge-challenge.ts';
type Side='BUY'|'SELL';type Bar={time:number;open:number;high:number;low:number;close:number};
type Wave='END_UP'|'END_DOWN'|'NONE';
export type UnifiedDecision={plan:EdgePlan;wave:Wave;newsRisk:'HIGH'|'CALM'|'UNKNOWN';evidence:string[];rejected:string[];result?:EdgeResult};
type Input={now:number;target:number;bars:readonly Bar[];mid:number;atr:number;spread:number|null;baseline:unknown;flow:GoldCombinedLiquidity;edge:EdgePlan;variants:readonly Variant[];ict?:IctDecision;prewave?:PrewaveDecision};
const side=(s:unknown):s is Side=>s==='BUY'||s==='SELL';
const pct=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const cohort=(w:GoldPressureWindow)=>[...new Set(w.sources)].sort().join('|');
function validWindow(w:GoldPressureWindow,now:number,flow:GoldCombinedLiquidity){
 return [5,15,30,60].includes(w.seconds)&&Number.isSafeInteger(w.asOf)&&w.asOf>0&&w.asOf<=now&&now-w.asOf<=Math.min(w.seconds*1000,8000)&&
 pct(w.buyPct)&&w.sellPct===100-w.buyPct&&Number.isInteger(w.count)&&w.count>=(w.seconds===5?6:12)&&
 new Set(w.sources).size>=2&&w.sources.every(s=>flow.sources.includes(s))&&w.sources.some(s=>s.includes('XAUUSDT perpetual'));
}
export function assessUnifiedGold(a:Input):UnifiedDecision{
 const {now,target,bars,mid,atr,flow}=a;
 const newsRisk=a.prewave?.issuedAt===now&&a.prewave.tradeAuthorized===false&&['HIGH','CALM','UNKNOWN'].includes(a.prewave.newsRisk)?a.prewave.newsRisk:'UNKNOWN';
 const out:UnifiedDecision={plan:{version:'GOLD_UNIFIED_V1',issuedAt:now,side:'WAIT',setup:'UNIFIED',baseline:side(a.baseline)?a.baseline:'WAIT',contextBasis:'NONE',reference:mid,atr,spread:a.spread,reason:'NO_CONTEXT',tradeAuthorized:false},wave:'NONE',newsRisk,evidence:[],rejected:[]};
 const wait=(reason:string):UnifiedDecision=>({...out,plan:{...out.plan,reason},rejected:[...out.rejected,reason]});
 if(!Number.isSafeInteger(now)||target-now<1000||target-now>30000||!Number.isFinite(mid)||mid<=0||!Number.isFinite(atr)||atr<=0||bars.length!==16||bars.at(-1)!.time!==target-120000||
 bars.some((b,i)=>b.time+63000>now||i>0&&b.time-bars[i-1].time!==60000||![b.open,b.high,b.low,b.close].every(n=>Number.isFinite(n)&&n>0)||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))return wait('INVALID_CLOSED_CONTEXT');
 const fresh=flow.asOf!=null&&flow.asOf<=now&&now-flow.asOf<=10000&&new Set(flow.sources).size>=2&&flow.sources.some(s=>s.includes('XAUUSDT perpetual'))&&pct(flow.fastBuyPct);
 if(!fresh)return wait('FLOW_UNAVAILABLE');
 if(flow.state==='CONFLICT')return wait('VENUE_CONFLICT');
 const fast=2*flow.fastBuyPct!-100;
 const w=(seconds:number)=>flow.pressureWindows?.find(x=>x.seconds===seconds&&validWindow(x,now,flow));
 const short=w(5)??w(15),long=w(60)??w(30);
 // Only compare windows with the exact same observed venue set.
 const comparable=!!short&&!!long&&cohort(short)===cohort(long);
 const quick=comparable?2*short!.buyPct-100:null,slow=comparable?2*long!.buyPct-100:null;
 const last=bars.at(-1)!,leg=bars.slice(-8,-1),travel=leg.at(-1)!.close-leg[0].open;
 const hi=Math.max(...leg.map(b=>b.high)),lo=Math.min(...leg.map(b=>b.low));
 const range=last.high-last.low;
 const upper=range>0&&(last.high-Math.max(last.open,last.close))/range>=.35;
 const lower=range>0&&(Math.min(last.open,last.close)-last.low)/range>=.35;
 const near=Math.abs(mid-last.close)<=.5*atr;
 // Price failed at a recent extreme and fast execution pressure reversed
 // relative to longer pressure. No claim of invisible institutional orders.
 const endUp=near&&travel>=atr&&last.high>=hi&&last.close<hi&&last.close<last.open&&upper&&slow!==null&&slow>=20&&quick!==null&&quick<=-20;
 const endDown=near&&travel<=-atr&&last.low<=lo&&last.close>lo&&last.close>last.open&&lower&&slow!==null&&slow<=-20&&quick!==null&&quick>=20;
 if(endUp!==endDown){out.wave=endUp?'END_UP':'END_DOWN';out.evidence.push('PRICE_REJECTION','MATCHED_COHORT_PRESSURE_FLIP');}
 else if(!comparable)out.rejected.push('NO_MATCHED_PRESSURE_WINDOWS');
 const freshPlan=(p:EdgePlan|undefined)=>p&&p.tradeAuthorized===false&&p.issuedAt===now&&p.reference===mid&&p.atr===atr&&side(p.side);
 const structural:{side:Side;basis:EdgePlan['contextBasis'];label:string}[]=[];
 if(freshPlan(a.edge)&&['SWEEP_RECLAIM','COMPRESSION_PRESSURE'].includes(a.edge.setup))structural.push({side:a.edge.side as Side,basis:a.edge.contextBasis,label:a.edge.setup});
 for(const v of a.variants)if((v.name==='CONTINUATION'||v.name==='PRESSURE_REVERSAL')&&v.plan.setup===v.name&&freshPlan(v.plan))structural.push({side:v.plan.side as Side,basis:v.plan.contextBasis,label:v.name});
 if(a.prewave?.issuedAt===now&&a.prewave.tradeAuthorized===false&&side(a.prewave.side)&&['PREBREAK','WAVE_END'].includes(a.prewave.stage))structural.push({side:a.prewave.side,basis:'NONE',label:'PREWAVE_'+a.prewave.stage});
 if(out.wave!=='NONE')structural.push({side:out.wave==='END_UP'?'SELL':'BUY',basis:'NONE',label:'EXHAUSTION'});
 const directions=new Set(structural.map(x=>x.side));
 if(directions.size>1)return wait('STRUCTURAL_CONFLICT');
 if(!structural.length)return wait('NO_PRICE_SETUP');
 const chosen=structural[0].side,sign=chosen==='BUY'?1:-1;
 // Short acceleration can justify a reversal despite slow pressure, but a
 // price pattern must exist. Flow-only/Bitget are not independent price votes.
 const reversal=out.wave!=='NONE'&&chosen===(out.wave==='END_UP'?'SELL':'BUY');
 const confirmed=sign*fast>=20||(reversal&&quick!==null&&sign*quick>=20);
 if(!confirmed)return wait('PRESSURE_NOT_ALIGNED');
 out.evidence.push(...structural.map(s=>s.label),'EXECUTION_PRESSURE');
 const bitget=a.variants.find(v=>v.name==='BITGET_CONFIRM');
 if(freshPlan(bitget?.plan)&&bitget!.plan.side===chosen)out.evidence.push('BITGET_CONFIRMATION');
 if(newsRisk==='HIGH')out.evidence.push('HIGH_NEWS_RISK');
 if(newsRisk==='UNKNOWN')out.evidence.push('NEWS_UNAVAILABLE');
 return {...out,plan:{...out.plan,side:chosen,setup:reversal?'EXHAUSTION':'UNIFIED',contextBasis:structural.find(s=>s.basis!=='NONE')?.basis??'NONE',reason:reversal?'WAVE_EXHAUSTION':'PRICE_AND_FLOW_AGREE'}};
}
export function settleUnifiedGold(v:UnifiedDecision,target:number,w:readonly Bar[],now:number):UnifiedDecision{
 return {...v,result:settleGoldEdge(v.plan,target,w,now)??undefined};
}
type Row={source:string;target:number;observedAt:number;outcome:string;settledAt?:number;firstThreshold?:string;unifiedDecision?:UnifiedDecision};
export function unifiedGoldReport(rows:readonly Row[],now=Date.now()){
 const seen=new Set<string>(),reasons:Record<string,number>={},groups=new Map<string,{observed:number;settled:number;issued:number;strongMoves:number;missed:number;firstHits:number;wrong:number;scored:number;netR:number;baselineNetR:number;days:Set<string>}>();
 for(const r of rows){
  const d=r.unifiedDecision,p=d?.plan;
  if(!p||p.version!=='GOLD_UNIFIED_V1'||p.tradeAuthorized!==false||p.issuedAt!==r.observedAt||p.issuedAt>now||!Number.isSafeInteger(r.target)||r.target%300000!==0||r.target-p.issuedAt<1000||r.target-p.issuedAt>30000||!Number.isFinite(p.atr)||p.atr<=0)continue;
  const id=r.source+'|'+r.target;if(seen.has(id))continue;seen.add(id);
  const key=r.source+'|'+p.setup+'|'+d.newsRisk,g=groups.get(key)??{observed:0,settled:0,issued:0,strongMoves:0,missed:0,firstHits:0,wrong:0,scored:0,netR:0,baselineNetR:0,days:new Set<string>()};groups.set(key,g);
  g.observed++;if(side(p.side))g.issued++;else reasons[p.reason]=(reasons[p.reason]??0)+1;
  if(r.outcome!=='SETTLED'||!Number.isFinite(r.settledAt)||r.settledAt!<r.target+303000||r.settledAt!>now)continue;
  g.settled++;if(side(r.firstThreshold)){g.strongMoves++;if(!side(p.side))g.missed++;else if(p.side===r.firstThreshold)g.firstHits++;else g.wrong++;}
  const x=d.result;if(side(p.side)&&side(p.baseline)&&x?.status==='SCORED'&&validTrial(x.model,p)&&validTrial(x.baseline,p)){g.scored++;g.netR+=x.model!.netR;g.baselineNetR+=x.baseline!.netR;g.days.add(new Date(r.target).toISOString().slice(0,10));}
 }
 return {version:'GOLD_UNIFIED_V1',scope:'PROSPECTIVE_RESEARCH',tradeAuthorized:false,reasons,groups:[...groups].map(([key,{days,...g}])=>({key,...g,days:days.size,meanNetR:g.scored?g.netR/g.scored:null,pairedDifferenceR:g.scored?(g.netR-g.baselineNetR)/g.scored:null,minimumReviewSample:g.scored>=100&&days.size>=10,eligibleForLive:false}))};
}
