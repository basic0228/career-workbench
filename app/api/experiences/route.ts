import { and, eq, sql } from "drizzle-orm";
import { getWorkbenchUser } from "../../workbench-auth";
import { getDb } from "../../../db";
import { experiences } from "../../../db/schema";
import { experience } from "../../../data/model";
import { storedExperience } from "../../../data/stored-experience";
import seed from "../../../data/experiences.json";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => Response.json(data, {
  status, headers: {"Cache-Control":"private, no-store"},
});

const activeRow=sql`NOT (${experiences.data}::jsonb @> '{"deleted":true}'::jsonb)`;
const sameSiteJson=(request:Request)=>request.headers.get("content-type")?.startsWith("application/json")
  &&request.headers.get("sec-fetch-site")!=="cross-site";

export async function GET() {
  const user = await getWorkbenchUser();
  if (!user) return reply({error:"작업실에 로그인해 주세요."},401);
  const rows = await getDb().select({data:experiences.data}).from(experiences).where(eq(experiences.owner,user.userId));
  const items=new Map(user.legacy?seed.map(item=>[item.id,experience.parse(item)]):[]);
  for(const row of rows){
    const {deleted,...item}=storedExperience.parse(JSON.parse(row.data));
    if(deleted)items.delete(item.id);
    else items.set(item.id,item);
  }
  return reply([...items.values()]);
}

export async function PUT(request: Request) {
  const user = await getWorkbenchUser();
  if (!user) return reply({error:"작업실에 로그인해 주세요."},401);
  if (!sameSiteJson(request)) return reply({error:"요청을 확인해 주세요."},403);
  const raw = await request.text();
  if (raw.length > 200000) return reply({error:"저장할 내용이 너무 큽니다."},413);
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return reply({error:"입력 형식을 확인해 주세요."},400); }
  const parsed = experience.safeParse(value);
  if (!parsed.success) return reply({error:"필수 입력값과 근거 링크를 확인해 주세요."},400);
  const item = parsed.data;
  const updated = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date());
  const saved = {...item,updated,revision:item.revision+1};
  const values = {owner:user.userId,id:item.id,data:JSON.stringify(saved),revision:saved.revision};
  const db = getDb();
  const rows = item.revision === 0
    ? await db.insert(experiences).values(values).onConflictDoNothing().returning({id:experiences.id})
    : await db.update(experiences).set(values).where(and(eq(experiences.owner,user.userId),
        eq(experiences.id,item.id),eq(experiences.revision,item.revision),activeRow)).returning({id:experiences.id});
  if (!rows.length) return reply({error:"다른 창에서 먼저 저장했습니다. 변경 내용을 따로 복사한 뒤 새로고침해 주세요."},409);
  return reply(saved);
}


export async function DELETE(request:Request){
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(!sameSiteJson(request))return reply({error:"요청을 확인해 주세요."},403);
  const raw=await request.text();
  if(raw.length>1024)return reply({error:"삭제 요청이 너무 큽니다."},413);
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return reply({error:"입력 형식을 확인해 주세요."},400);}
  const parsed=experience.pick({id:true,revision:true}).safeParse(value);
  if(!parsed.success)return reply({error:"삭제할 경험을 확인해 주세요."},400);
  const {id,revision}=parsed.data;
  const db=getDb();
  const identity=and(eq(experiences.owner,user.userId),eq(experiences.id,id));
  const [row]=await db.select({data:experiences.data}).from(experiences).where(identity);
  const conflict=()=>reply({error:"경험이 이미 삭제됐거나 다른 창에서 변경됐어요. 새로고침 후 다시 확인해 주세요."},409);
  const current=row?storedExperience.parse(JSON.parse(row.data)):
    user.legacy?storedExperience.safeParse(seed.find(item=>item.id===id)).data:undefined;
  if(!current||current.deleted||current.revision!==revision)return conflict();
  const nextRevision=revision+1;
  const next={owner:user.userId,id,data:JSON.stringify({...current,deleted:true,revision:nextRevision}),revision:nextRevision};
  const changed=row
    ?await db.update(experiences).set(next).where(and(identity,eq(experiences.revision,revision),activeRow)).returning({id:experiences.id})
    :await db.insert(experiences).values(next).onConflictDoNothing().returning({id:experiences.id});
  return changed.length?reply({id}):conflict();
}
