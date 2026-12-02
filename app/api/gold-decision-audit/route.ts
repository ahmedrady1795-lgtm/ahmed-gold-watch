import fs from 'node:fs/promises';
import {mergeMarketMemory,marketMemoryReport} from '../../../lib/gold-market-memory';
import {goldDecisionReview,goldDecisionMarkers} from '../../../lib/gold-decision-review';
export const dynamic='force-dynamic';
export const runtime='nodejs';
// Read-only audit endpoint; no external provider calls or market orders.
export async function GET(){
 const now=Date.now();
 try{
  const raw=await fs.readFile('/tmp/qannas-gold-market-memory.json','utf8');
  if(raw.length>32e6)throw Error('AUDIT_TOO_LARGE');
  const rows=mergeMarketMemory(now,JSON.parse(raw)),report=marketMemoryReport(rows);
  const recent=rows.filter(r=>r.unifiedDecision).slice(-12).reverse().map(r=>({source:r.source,target:r.target,observedAt:r.observedAt,outcome:r.outcome,firstThreshold:r.firstThreshold,decision:r.unifiedDecision}));
  return Response.json({ok:true,checkedAt:now,scope:'PAPER_ONLY',tradeAuthorized:false,observed:report.observed,settled:report.settled,variants:report.edgeVariants,unified:report.unified,entryTiming:report.entryTiming,priceSetupAudit:report.priceSetupAudit,review:goldDecisionReview(rows,now),markers:goldDecisionMarkers(rows,now),recent},{headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({ok:false,checkedAt:now,scope:'PAPER_ONLY',tradeAuthorized:false,reason:'AUDIT_NOT_AVAILABLE'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
