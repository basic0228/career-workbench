import {and,eq} from "drizzle-orm";
import {getWorkbenchUser} from "../../workbench-auth";
import {getDb} from "../../../db";
import {documentOutputs} from "../../../db/schema";
import {documentOutput} from "../../../data/documents";

export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});

export async function GET() {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  const rows=await getDb().select({data:documentOutputs.data}).from(documentOutputs).where(eq(documentOutputs.owner,user.userId));
  return reply(rows.map(row=>documentOutput.parse(JSON.parse(row.data))));
}

export async function PUT(request:Request) {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(!request.headers.get("content-type")?.startsWith("application/json")||request.headers.get("sec-fetch-site")==="cross-site")
    return reply({error:"요청을 확인해 주세요."},403);
  const raw=await request.text();
  if(raw.length>85000)return reply({error:"저장할 내용이 너무 큽니다."},413);
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return reply({error:"입력 형식을 확인해 주세요."},400);}
  const parsed=documentOutput.safeParse(value);
  if(!parsed.success)return reply({error:"문서 입력값을 확인해 주세요."},400);
  const item=parsed.data;
  const saved={...item,revision:item.revision+1};
  const row={owner:user.userId,kind:item.kind,versionId:item.versionId,data:JSON.stringify(saved),revision:saved.revision};
  const db=getDb();
  const changed=item.revision===0
    ?await db.insert(documentOutputs).values(row).onConflictDoNothing().returning({id:documentOutputs.versionId})
    :await db.update(documentOutputs).set(row).where(and(eq(documentOutputs.owner,user.userId),eq(documentOutputs.kind,item.kind),
        eq(documentOutputs.versionId,item.versionId),eq(documentOutputs.revision,item.revision))).returning({id:documentOutputs.versionId});
  return changed.length?reply(saved):reply({error:"다른 창에서 먼저 저장했습니다. 새로고침 후 다시 시도해 주세요."},409);
}
