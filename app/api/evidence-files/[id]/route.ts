import {and,eq} from "drizzle-orm";
import {getDb} from "../../../../db";
import {evidenceFiles} from "../../../../db/schema";
import {getWorkbenchUser} from "../../../workbench-auth";
import {evidenceReply as reply,isEvidenceId} from "../storage";

export const dynamic="force-dynamic";

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  const {id}=await params;
  if(!isEvidenceId(id))return reply({error:"파일을 찾을 수 없습니다."},404);
  const [object]=await getDb().select().from(evidenceFiles)
    .where(and(eq(evidenceFiles.owner,user.userId),eq(evidenceFiles.id,id))).limit(1);
  if(!object)return reply({error:"파일을 찾을 수 없습니다."},404);
  const encoded=encodeURIComponent(object.name).replace(/['()*]/g,char=>"%"+char.charCodeAt(0).toString(16));
  return new Response(new Uint8Array(object.contents),{headers:{
    "Content-Type":"application/octet-stream",
    "Content-Disposition":"attachment; filename*=UTF-8''"+encoded,
    "Content-Length":String(object.size),
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff",
  }});
}
