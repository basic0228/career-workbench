import {and,eq,inArray} from "drizzle-orm";
import {getWorkbenchUser} from "../../workbench-auth";
import {getDb} from "../../../db";
import {experiences,projectGroupSettings} from "../../../db/schema";
import {defaultProjectGroups,projectGroups} from "../../../data/project-groups";

import {z} from "zod";
import seed from "../../../data/experiences.json";
import {storedExperience} from "../../../data/stored-experience";
import {experience,type Experience} from "../../../data/model";
import {projectIdentity,projectKey,projectTechnologies} from "../../../data/project-technologies";

const projectManagement=projectGroups.extend({
  mapping:projectIdentity.extend({
    experiences:z.array(experience.pick({id:true,revision:true})).min(1).max(250)
      .refine(items=>new Set(items.map(item=>item.id)).size===items.length),
  }).optional(),
});
class SaveConflict extends Error {}
class TooManyProjects extends Error {}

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
  const parsed=projectManagement.safeParse(value);
  if(!parsed.success)return reply({error:"프로젝트 설정을 확인해 주세요."},400);
  const {mapping,...item}=parsed.data;
  const target=mapping&&item.technologies.find(entry=>projectKey(entry)===projectKey(mapping));
  if(mapping&&!target)return reply({error:"경험을 연결할 프로젝트를 확인해 주세요."},400);
  const matchingRevision=and(eq(projectGroupSettings.owner,user.userId),eq(projectGroupSettings.revision,item.revision));
  const includesTechnologies=Object.hasOwn(value as object,"technologies");
  const includesPeriods=Object.hasOwn(value as object,"periods");
  try{
    const result=await getDb().transaction(async tx=>{
      if(item.revision>0&&(!includesTechnologies||!includesPeriods)){
        const [record]=await tx.select({data:projectGroupSettings.data}).from(projectGroupSettings).where(matchingRevision);
        if(record){
          const previous=projectGroups.parse(JSON.parse(record.data));
          if(!includesTechnologies)item.technologies=previous.technologies;
          if(!includesPeriods)item.periods=previous.periods;
        }
      }
      const moved:Experience[]=[];
      if(mapping&&target){
        const ids=mapping.experiences.map(entry=>entry.id);
        const records=await tx.select({id:experiences.id,data:experiences.data}).from(experiences)
          .where(and(eq(experiences.owner,user.userId),inArray(experiences.id,ids)));
        const byId=new Map(records.map(record=>[record.id,storedExperience.parse(JSON.parse(record.data))]));
        const legacyById=new Map(user.legacy?seed.map(record=>[record.id,record]):[]);
        const updated=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date());
        const knownProjects=new Set(item.technologies.map(projectKey));
        for(const ref of [...mapping.experiences].sort((a,b)=>a.id.localeCompare(b.id))){
          const record=byId.get(ref.id);
          const current=record??storedExperience.safeParse(legacyById.get(ref.id)).data;
          if(!current||current.deleted||current.revision!==ref.revision)throw new SaveConflict();
          if(projectKey(current)===projectKey(target))continue;
          const next={...current,group:target.group,project:target.project,revision:current.revision+1,updated};
          const row={owner:user.userId,id:next.id,data:JSON.stringify(next),revision:next.revision};
          const changed=record
            ?await tx.update(experiences).set(row).where(and(eq(experiences.owner,user.userId),eq(experiences.id,ref.id),
              eq(experiences.revision,ref.revision))).returning({id:experiences.id})
            :await tx.insert(experiences).values(row).onConflictDoNothing().returning({id:experiences.id});
          if(!changed.length)throw new SaveConflict();
          moved.push(next);
          const source=projectKey(current);
          if(!knownProjects.has(source)){
            item.technologies.push({group:current.group,project:current.project,tech:[]});
            knownProjects.add(source);
          }
        }
      }
      if(!projectTechnologies.safeParse(item.technologies).success)throw new TooManyProjects();
      const settings={...item,revision:item.revision+1};
      const row={owner:user.userId,data:JSON.stringify(settings),revision:settings.revision};
      const changed=item.revision===0
        ?await tx.insert(projectGroupSettings).values(row).onConflictDoNothing().returning({owner:projectGroupSettings.owner})
        :await tx.update(projectGroupSettings).set(row).where(matchingRevision).returning({owner:projectGroupSettings.owner});
      if(!changed.length)throw new SaveConflict();

      return {...settings,moved};
    });
    return reply(result);
  }catch(error){
    if(error instanceof SaveConflict)return reply({error:"다른 창에서 프로젝트 또는 경험이 먼저 수정됐습니다. 새로고침 후 다시 시도해 주세요."},409);
    if(error instanceof TooManyProjects)return reply({error:"등록할 수 있는 프로젝트 수를 초과했습니다."},400);
    throw error;
  }
}
