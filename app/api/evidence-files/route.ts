import {and, asc, eq, gt} from "drizzle-orm";
import {getDb} from "../../../db";
import {evidenceFiles} from "../../../db/schema";
import {getWorkbenchUser} from "../../workbench-auth";
import {evidenceFileLimit,isSupportedEvidenceFile} from "../../../data/evidence-files";
import {evidenceReply as reply,isEvidenceId} from "./storage";

export const dynamic="force-dynamic";

export async function GET(request:Request) {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  const cursor=new URL(request.url).searchParams.get("cursor");
  if(cursor&&!isEvidenceId(cursor))return reply({error:"파일 목록 요청을 확인해 주세요."},400);
  const {id,name,size,owner}=evidenceFiles;
  const files=await getDb().select({id,name,size}).from(evidenceFiles)
    .where(and(eq(owner,user.userId),cursor?gt(id,cursor):undefined)).orderBy(asc(id)).limit(51);
  return reply({files:files.slice(0,50),cursor:files.length>50?files[49].id:undefined});
}

export async function POST(request:Request) {
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(request.headers.get("content-type")!=="application/octet-stream"||request.headers.get("sec-fetch-site")==="cross-site")
    return reply({error:"파일 업로드 요청을 확인해 주세요."},403);

  let name:string;
  try {
    name=decodeURIComponent(request.headers.get("x-evidence-filename")??"").trim();
  } catch {
    return reply({error:"파일 이름을 확인해 주세요."},400);
  }
  if(!name||name.length>200||/[\u0000-\u001f\u007f/\\]/.test(name)||!isSupportedEvidenceFile(name))
    return reply({error:"지원하는 형식과 파일 이름을 확인해 주세요."},400);
  const announced=Number(request.headers.get("content-length")??0);
  if(announced>evidenceFileLimit)return reply({error:"파일 크기는 15MB까지 가능합니다."},413);
  const reader=request.body?.getReader();
  if(!reader)return reply({error:"파일이 비어 있습니다."},400);
  const chunks:Uint8Array[]=[];
  let size=0;
  try {
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>evidenceFileLimit){
        await reader.cancel();
        return reply({error:"파일 크기는 15MB까지 가능합니다."},413);
      }
      chunks.push(value);
    }
    if(!size)return reply({error:"파일이 비어 있습니다."},400);
    const bytes=new Uint8Array(size);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const id=String(9999999999999-Date.now()).padStart(13,"0")+"-"+crypto.randomUUID();
    await getDb().insert(evidenceFiles).values({owner:user.userId,id,name,size,contents:Buffer.from(bytes)});
    return reply({id,name,size},201);
  } catch {
    return reply({error:"파일을 업로드하지 못했습니다."},502);
  }
}
