import {and,eq} from "drizzle-orm";
import {getWorkbenchUser} from "../../workbench-auth";
import {getDb} from "../../../db";
import {projectGroupSettings} from "../../../db/schema";
import {defaultProjectGroups,projectGroups} from "../../../data/project-groups";

export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});

export async function GET() {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  const [record]=await getDb().select({data:projectGroupSettings.data}).from(projectGroupSettings)
    .where(eq(projectGroupSettings.owner,user.userId));
  return reply(record?projectGroups.parse(JSON.parse(record.data)):user.legacy?defaultProjectGroups:{groups:[],technologies:[],periods:[],revision:0});
}

export async function PUT(request:Request) {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(!request.headers.get("content-type")?.startsWith("application/json")||request.headers.get("sec-fetch-site")==="cross-site")
    return reply({error:"요청을 확인해 주세요."},403);
  const raw=await request.text();
  if(raw.length>350000)return reply({error:"저장할 프로젝트 설정이 너무 깁니다."},413);
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return reply({error:"입력 형식을 확인해 주세요."},400);}
  const parsed=projectGroups.safeParse(value);
  if(!parsed.success)return reply({error:"프로젝트 설정을 확인해 주세요."},400);
  const item=parsed.data;
  const db=getDb();
  const matchingRevision=and(eq(projectGroupSettings.owner,user.userId),eq(projectGroupSettings.revision,item.revision));
  const includesTechnologies=Object.hasOwn(value as object,"technologies");
  const includesPeriods=Object.hasOwn(value as object,"periods");
  if(item.revision>0&&(!includesTechnologies||!includesPeriods)){
    const [record]=await db.select({data:projectGroupSettings.data}).from(projectGroupSettings).where(matchingRevision);
    if(record){
      const previous=projectGroups.parse(JSON.parse(record.data));
      if(!includesTechnologies)item.technologies=previous.technologies;
      if(!includesPeriods)item.periods=previous.periods;
    }
  }
  const saved={...item,revision:item.revision+1};
  const row={owner:user.userId,data:JSON.stringify(saved),revision:saved.revision};
  const changed=item.revision===0
    ?await db.insert(projectGroupSettings).values(row).onConflictDoNothing().returning({owner:projectGroupSettings.owner})
    :await db.update(projectGroupSettings).set(row).where(matchingRevision).returning({owner:projectGroupSettings.owner});
  return changed.length?reply(saved):reply({error:"다른 창에서 먼저 저장했습니다. 새로고침 후 다시 시도해 주세요."},409);
}
