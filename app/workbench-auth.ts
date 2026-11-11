import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "../db";
import { workbenchAccounts, workbenchSessions } from "../db/schema";

export const sessionCookie = "__Host-career_workbench_session";
export const sessionLifetime = 7 * 24 * 60 * 60;
const hashPattern = /^[a-f0-9]{32}:[a-f0-9]{64}$/;
export const normalizeEmail = (email:string) => email.trim().toLowerCase();
export const digest = (value:string) => createHash("sha256").update(value).digest("hex");

function derivePassword(password:string,salt:string) {
  return new Promise<Buffer>((resolve,reject)=>{
    scrypt(password,Buffer.from(salt,"hex"),32,{N:32768,r:8,p:3,maxmem:64*1024*1024},(error,key)=>{
      if(error)reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password:string) {
  const salt=randomBytes(16).toString("hex");
  return salt+":"+(await derivePassword(password,salt)).toString("hex");
}

export async function verifyPassword(password:string,encoded:string|null) {
  const valid=!!encoded&&hashPattern.test(encoded);
  const [salt,key]=(valid?encoded!:"0".repeat(32)+":"+"0".repeat(64)).split(":");
  const matches=timingSafeEqual(await derivePassword(password,salt),Buffer.from(key,"hex"));
  return valid&&matches;
}

export async function getAccountSession() {
  const token=(await cookies()).get(sessionCookie)?.value;
  if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
  const tokenHash=digest(token);
  const [row]=await getDb().select({
    userId:workbenchAccounts.workspaceId,email:workbenchAccounts.email,fullName:workbenchAccounts.fullName,
    jobRole:workbenchAccounts.jobRole,legacy:workbenchAccounts.legacy,temporaryPassword:workbenchAccounts.temporaryPassword,
    setupOnly:workbenchSessions.setupOnly,
  }).from(workbenchSessions).innerJoin(workbenchAccounts,eq(workbenchAccounts.email,workbenchSessions.email))
    .where(and(eq(workbenchSessions.tokenHash,tokenHash),gt(workbenchSessions.expiresAt,Date.now()))).limit(1);
  return row?{...row,tokenHash}:null;
}

export async function getWorkbenchUser() {
  const session=await getAccountSession();
  return session&&!session.temporaryPassword&&!session.setupOnly?session:null;
}

function newSession(email:string,setupOnly:boolean) {
  const token=randomBytes(32).toString("hex");
  const lifetime=setupOnly?10*60:sessionLifetime;
  return {token,row:{tokenHash:digest(token),email,setupOnly,expiresAt:Date.now()+lifetime*1000}};
}

export async function startSession(email:string,setupOnly=false) {
  const db=getDb();
  const session=newSession(email,setupOnly);
  await db.transaction(async tx => {
    await tx.delete(workbenchSessions).where(lte(workbenchSessions.expiresAt,Date.now()));
    await tx.insert(workbenchSessions).values(session.row);
  });
  return session.token;
}

export function formatSessionCookie(token:string|null) {
  return `${sessionCookie}=${token??""}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${token?sessionLifetime:0}`;
}
