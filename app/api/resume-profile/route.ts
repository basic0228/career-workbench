import {and,eq,notExists} from "drizzle-orm";
import {getWorkbenchUser} from "../../workbench-auth";
import {getDb} from "../../../db";
import {resumeProfiles} from "../../../db/schema";
import {emptyResumeProfile,resumeProfile,resumeProfileInput} from "../../../data/resume-profile";
import {defaultResumeProfile} from "../../../data/legacy-resume-profile";

export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});

async function importedProfileKey(email:string) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(email.trim().toLowerCase()));
  return "email:"+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}

export async function GET() {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  const db=getDb();
  const lookup=db.select({data:resumeProfiles.data}).from(resumeProfiles).where(eq(resumeProfiles.owner,user.userId));
  let [record]=await lookup;
  if(!record&&user.legacy){
    const pending=await importedProfileKey(user.email);
    // Bind a staged import to the site's authenticated, stable user ID once.
    await db.update(resumeProfiles).set({owner:user.userId})
      .where(and(eq(resumeProfiles.owner,pending),notExists(lookup)));
    [record]=await lookup;
  }
  const fallback=user.legacy?defaultResumeProfile:emptyResumeProfile();
  return reply(record?resumeProfile.parse(JSON.parse(record.data)):fallback);
}

export async function PUT(request:Request) {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(!request.headers.get("content-type")?.startsWith("application/json")||request.headers.get("sec-fetch-site")==="cross-site")
    return reply({error:"요청을 확인해 주세요."},403);
  const raw=await request.text();
  if(raw.length>100000)return reply({error:"저장할 내용이 너무 깁니다."},413);
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return reply({error:"입력 형식을 확인해 주세요."},400);}
  const parsed=resumeProfileInput.safeParse(value);
  if(!parsed.success)return reply({error:"이력서 정보의 입력값을 확인해 주세요."},400);
  const item=parsed.data;
  const saved={...item,revision:item.revision+1};
  const row={owner:user.userId,data:JSON.stringify(saved),revision:saved.revision};
  const db=getDb();
  const changed=item.revision===0
    ?await db.insert(resumeProfiles).values(row).onConflictDoNothing().returning({owner:resumeProfiles.owner})
    :await db.update(resumeProfiles).set(row).where(and(eq(resumeProfiles.owner,user.userId),
        eq(resumeProfiles.revision,item.revision))).returning({owner:resumeProfiles.owner});
  return changed.length?reply(saved):reply({error:"다른 창에서 먼저 저장했습니다. 새로고침 후 다시 시도해 주세요."},409);
}
