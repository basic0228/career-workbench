import { and, eq } from "drizzle-orm";
import { getWorkbenchUser } from "../../workbench-auth";
import { getDb } from "../../../db";
import { documentVersions } from "../../../db/schema";
import { documentVersion } from "../../../data/documents";
import { defaultVersions } from "../../../data/legacy-document-versions";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => Response.json(data, {
  status, headers: {"Cache-Control":"private, no-store"},
});
const presets=defaultVersions("resume");
const conflict=()=>reply({error:"다른 창에서 버전이 변경됐습니다. 새로고침 후 다시 시도해 주세요."},409);
const sameSiteJson=(request:Request)=>request.headers.get("content-type")?.startsWith("application/json")
  &&request.headers.get("sec-fetch-site")!=="cross-site";

export async function GET() {
  const user=await getWorkbenchUser();
  if(!user) return reply({error:"작업실에 로그인해 주세요."},401);
  const rows=await getDb().select({id:documentVersions.id,data:documentVersions.data,deleted:documentVersions.deleted}).from(documentVersions)
    .where(eq(documentVersions.owner,user.userId));
  const byId=new Map(rows.map(row=>[row.id,row]));
  const provided=(user.legacy?presets:[]).flatMap(preset=>{
    const row=byId.get(preset.id);
    byId.delete(preset.id);
    return row?.deleted?[]:[row?documentVersion.parse(JSON.parse(row.data)):preset];
  });
  return reply([...provided,...[...byId.values()].filter(row=>!row.deleted).map(row=>documentVersion.parse(JSON.parse(row.data)))]);
}

export async function PUT(request: Request) {
  const user=await getWorkbenchUser();
  if(!user) return reply({error:"작업실에 로그인해 주세요."},401);
  if(!sameSiteJson(request)) return reply({error:"요청을 확인해 주세요."},403);
  const raw=await request.text();
  if(raw.length>300000) return reply({error:"저장할 내용이 너무 큽니다."},413);
  let value:unknown;
  try {value=JSON.parse(raw);} catch {return reply({error:"입력 형식을 확인해 주세요."},400);}
  const parsed=documentVersion.safeParse(value);
  if(!parsed.success||!((user.legacy&&presets.some(preset=>preset.id===parsed.data.id))||/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(parsed.data.id)))
    return reply({error:"버전명, 이름, 선택한 경험을 확인해 주세요."},400);
  const item=parsed.data;
  const saved={...item,revision:item.revision+1};
  const row={owner:user.userId,id:item.id,data:JSON.stringify(saved),revision:saved.revision};
  const db=getDb();
  const changed=item.revision===0
    ? await db.insert(documentVersions).values(row).onConflictDoNothing().returning({id:documentVersions.id})
    : await db.update(documentVersions).set(row).where(and(eq(documentVersions.owner,user.userId),
      eq(documentVersions.id,item.id),eq(documentVersions.revision,item.revision),eq(documentVersions.deleted,false))).returning({id:documentVersions.id});
  return changed.length ? reply(saved) : conflict();
}

export async function DELETE(request: Request) {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(!sameSiteJson(request))return reply({error:"요청을 확인해 주세요."},403);
  const value=await request.json().catch(()=>null);
  const parsed=documentVersion.pick({id:true,revision:true}).safeParse(value);
  if(!parsed.success)return reply({error:"삭제할 버전을 확인해 주세요."},400);
  const {id,revision}=parsed.data;
  const db=getDb();
  const preset=user.legacy?presets.find(entry=>entry.id===id):undefined;
  if(revision===0&&!preset)return conflict();
  const changed=preset&&revision===0
    ?await db.insert(documentVersions).values({owner:user.userId,id,data:JSON.stringify(preset),revision:1,deleted:true})
      .onConflictDoNothing().returning({id:documentVersions.id})
    :await db.update(documentVersions).set({deleted:true,revision:revision+1}).where(and(eq(documentVersions.owner,user.userId),
      eq(documentVersions.id,id),eq(documentVersions.revision,revision),eq(documentVersions.deleted,false))).returning({id:documentVersions.id});
  return changed.length?reply({id}):conflict();
}
