import { and, eq } from "drizzle-orm";
import { getWorkbenchUser } from "../../workbench-auth";
import { getDb } from "../../../db";
import { experiences } from "../../../db/schema";
import { experience } from "../../../data/model";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => Response.json(data, {
  status, headers: {"Cache-Control":"private, no-store"},
});

export async function GET() {
  const user = await getWorkbenchUser();
  if (!user) return reply({error:"작업실에 로그인해 주세요."},401);
  const rows = await getDb().select({data:experiences.data}).from(experiences).where(eq(experiences.owner,user.userId));
  return reply(rows.map((row)=>experience.parse(JSON.parse(row.data))));
}

export async function PUT(request: Request) {
  const user = await getWorkbenchUser();
  if (!user) return reply({error:"작업실에 로그인해 주세요."},401);
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site") return reply({error:"요청을 확인해 주세요."},403);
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
        eq(experiences.id,item.id),eq(experiences.revision,item.revision))).returning({id:experiences.id});
  if (!rows.length) return reply({error:"다른 창에서 먼저 저장했습니다. 변경 내용을 따로 복사한 뒤 새로고침해 주세요."},409);
  return reply(saved);
}
