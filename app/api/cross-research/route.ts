import {getCrossTickResearch} from '../../../lib/server-tick-brain';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export function GET(){
 return Response.json(getCrossTickResearch(),{headers:{'Cache-Control':'no-store'}});
}
