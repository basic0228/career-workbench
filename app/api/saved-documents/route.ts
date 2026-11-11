import {and,eq} from "drizzle-orm";
import {z} from "zod";
import {getWorkbenchUser} from "../../workbench-auth";
import {getDb} from "../../../db";
import {savedDocuments} from "../../../db/schema";
import {savedDocumentData} from "../../../data/saved-documents";

export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const sameSiteJson=(request:Request)=>request.headers.get("content-type")?.startsWith("application/json")
  &&request.headers.get("sec-fetch-site")!=="cross-site";

export async function GET(){
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  const rows=await getDb().select({data:savedDocuments.data}).from(savedDocuments)
    .where(and(eq(savedDocuments.owner,user.userId),eq(savedDocuments.deleted,false)));
  return reply(rows.map(row=>savedDocumentData.parse(JSON.parse(row.data))));
}

export async function PUT(request:Request){
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(!sameSiteJson(request))return reply({error:"요청을 확인해 주세요."},403);
  const raw=await request.text();
  if(new TextEncoder().encode(raw).byteLength>1500000)return reply({error:"문서가 너무 큽니다. 경험이나 일화를 줄여 주세요."},413);
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return reply({error:"입력 형식을 확인해 주세요."},400);}
  const parsed=savedDocumentData.safeParse(value);
  if(!parsed.success)return reply({error:"문서명과 입력 내용을 확인해 주세요."},400);
  const item=parsed.data,db=getDb();
  const now=new Date().toISOString();
  const [previous]=await db.select({data:savedDocuments.data}).from(savedDocuments)
    .where(and(eq(savedDocuments.owner,user.userId),eq(savedDocuments.id,item.id)));
  const createdAt=previous?savedDocumentData.parse(JSON.parse(previous.data)).createdAt:now;
  const saved={...item,createdAt,updatedAt:now,revision:item.revision+1};
  const row={owner:user.userId,id:item.id,data:JSON.stringify(saved),revision:saved.revision};
  const changed=item.revision===0
    ?await db.insert(savedDocuments).values(row).onConflictDoNothing().returning({id:savedDocuments.id})
    :await db.update(savedDocuments).set(row).where(and(eq(savedDocuments.owner,user.userId),
      eq(savedDocuments.id,item.id),eq(savedDocuments.revision,item.revision),eq(savedDocuments.deleted,false)))
      .returning({id:savedDocuments.id});
  return changed.length?reply(saved):reply({error:"다른 창에서 문서를 변경했습니다. 목록을 새로고침한 후 다시 열어 주세요."},409);
}

export async function DELETE(request:Request){
  const user=await getWorkbenchUser();
  if(!user)return reply({error:"작업실에 로그인해 주세요."},401);
  if(!sameSiteJson(request))return reply({error:"요청을 확인해 주세요."},403);
  const parsed=z.object({id:z.string().uuid(),revision:z.number().int().positive()})
    .safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return reply({error:"삭제할 문서를 확인해 주세요."},400);
  const {id,revision}=parsed.data;
  const changed=await getDb().update(savedDocuments).set({deleted:true,revision:revision+1})
    .where(and(eq(savedDocuments.owner,user.userId),eq(savedDocuments.id,id),
      eq(savedDocuments.revision,revision),eq(savedDocuments.deleted,false))).returning({id:savedDocuments.id});
  return changed.length?reply({id}):reply({error:"다른 창에서 문서를 변경했습니다. 목록을 새로고침한 후 다시 시도해 주세요."},409);
}
