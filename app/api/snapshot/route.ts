import { analyze, defaults } from '../../../lib/engine';
import { getMarketSnapshot } from '../../../lib/market-hub';
import {publicMt5BridgeView} from '../../../lib/mt5-public-view';
export const dynamic='force-dynamic';
export async function GET(){try{const snapshot=await getMarketSnapshot(),now=Date.now(),m=snapshot.market,analysis=analyze(m.c1,m.c5,m.c15,m.c60,m.events,Boolean(m.newsReady&&now-m.checkedAt<120000),now,defaults);const mt5=publicMt5BridgeView(snapshot.mt5);return Response.json({...snapshot,mt5,analysis},{headers:{'Cache-Control':'private, no-store','X-Market-Hub':'snapshot'}});}catch(e){return Response.json({ok:false,message:'تعذر تكوين لقطة السوق الموحدة.'},{status:502,headers:{'Cache-Control':'no-store'}});}}
