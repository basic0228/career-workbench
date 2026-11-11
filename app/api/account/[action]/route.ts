import { eq, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { jobRoleInput } from "../../../../data/job-role";
import { getDb } from "../../../../db";
import { workbenchAccounts, workbenchAuthAttempts, workbenchSessions } from "../../../../db/schema";
import {
  digest, formatSessionCookie, getAccountSession, getWorkbenchUser, hashPassword,
  normalizeEmail, startSession, verifyPassword,
} from "../../../workbench-auth";

export const dynamic="force-dynamic";
const credentials=z.object({
  email:z.string().trim().max(254).email().transform(normalizeEmail),
  password:z.string().min(1).max(128),
});
const newPassword=z.string().min(12).max(128);
const privateHeaders={"Cache-Control":"private, no-store"};
const reply=(message:string,status:number)=>Response.json({error:message},{status,headers:privateHeaders});
const success=(token:string|null)=>Response.json({ok:true},{
  headers:{...privateHeaders,"Set-Cookie":formatSessionCookie(token)},
});

async function withinLimit(key:string,limit:number) {
  const now=Date.now();
  const expiresAt=now+10*60*1000;
  const db=getDb();
  const result=await db.transaction(async tx=>{
    await tx.delete(workbenchAuthAttempts).where(lte(workbenchAuthAttempts.expiresAt,now));
    return tx.insert(workbenchAuthAttempts).values({key,count:1,expiresAt}).onConflictDoUpdate({
      target:workbenchAuthAttempts.key,set:{count:sql`least(${workbenchAuthAttempts.count} + 1, ${limit+1})`},
    }).returning({count:workbenchAuthAttempts.count});
  });
  return result[0].count<=limit;
}

export async function POST(request:Request,{params}:{params:Promise<{action:string}>}) {
  const {action}=await params;
  if(request.headers.get("origin")!==(process.env.APP_ORIGIN ?? new URL(request.url).origin)||request.headers.get("sec-fetch-site")==="cross-site")
    return reply("요청 출처를 확인해 주세요.",403);

  const db=getDb();
  if(action==="logout"){
    const session=await getAccountSession();
    if(session)await db.delete(workbenchSessions).where(eq(workbenchSessions.tokenHash,session.tokenHash));
    return new Response(null,{status:303,headers:{...privateHeaders,Location:"/","Set-Cookie":formatSessionCookie(null)}});
  }
  if(!["signup","login","job-role"].includes(action))return reply("요청을 찾을 수 없습니다.",404);
  if(!request.headers.get("content-type")?.startsWith("application/json"))return reply("입력 형식을 확인해 주세요.",415);
  if(Number(request.headers.get("content-length"))>4096)return reply("입력값이 너무 깁니다.",413);
  const raw=await request.text();
  if(raw.length>4096)return reply("입력값이 너무 깁니다.",413);
  let body:unknown;
  try{body=JSON.parse(raw);}catch{return reply("입력 형식을 확인해 주세요.",400);}

  if(action==="job-role"){
    const user=await getWorkbenchUser();
    if(!user)return reply("작업실에 로그인해 주세요.",401);
    const role=jobRoleInput.safeParse(body);
    if(!role.success)return reply(role.error.issues[0]?.path[0]==="customJobRole"?"직무명을 직접 입력해 주세요.":"직무를 선택해 주세요.",400);
    const [saved]=await db.update(workbenchAccounts).set(role.data)
      .where(eq(workbenchAccounts.workspaceId,user.userId)).returning({jobRole:workbenchAccounts.jobRole});
    return saved?Response.json(saved,{headers:privateHeaders}):reply("계정을 찾을 수 없어요.",404);
  }

  const ip=request.headers.get("cf-connecting-ip")??"unknown";
  const limitError=()=>reply("요청이 많아요. 잠시 뒤 다시 시도해 주세요.",429);
  if(!await withinLimit(digest(action+":ip:"+ip),action==="signup"?5:20))return limitError();

  const input=credentials.safeParse(body);
  if(!input.success)return reply("이메일과 비밀번호를 확인해 주세요.",400);
  const {email,password}=input.data;
  if(!await withinLimit(digest(action+":email:"+email),action==="signup"?4:8))return limitError();

  if(action==="signup"){
    if(process.env.ALLOW_SIGNUP!=="true")return reply("현재 회원가입을 받을 수 없어요.",403);
    if(!newPassword.safeParse(password).success)return reply("비밀번호를 12자 이상으로 입력해 주세요.",400);
    const role=jobRoleInput.safeParse(body);
    if(!role.success)return reply(role.error.issues[0]?.path[0]==="customJobRole"?"직무명을 직접 입력해 주세요.":"직무를 선택해 주세요.",400);
    const passwordHash=await hashPassword(password);
    const created=await db.insert(workbenchAccounts).values({
      email,workspaceId:"local:"+crypto.randomUUID(),passwordHash,jobRole:role.data.jobRole,
    }).onConflictDoNothing().returning({email:workbenchAccounts.email});
    if(!created.length)return reply("이 이메일로 가입할 수 없어요. 로그인 화면에서 확인해 주세요.",409);
    return success(await startSession(email));
  }

  const [account]=await db.select().from(workbenchAccounts).where(eq(workbenchAccounts.email,email)).limit(1);
  if(!await verifyPassword(password,account?.passwordHash??null)||!account)
    return reply("이메일 또는 비밀번호가 올바르지 않습니다.",401);
  if(account.temporaryPassword)return reply("계정 비밀번호 설정이 필요합니다.",403);
  return success(await startSession(email,account.temporaryPassword));
}
