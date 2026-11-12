import {z} from "zod";
import {projectKey} from "./project-technologies";

export function normalizeProjectDate(value:string){
  return value.trim().replaceAll(".","-");
}

const projectDate=z.string().transform(normalizeProjectDate).refine(value=>{
  if(!/^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(value))return false;
  if(value.length===7)return true;
  const date=new Date(value+"T00:00:00Z");
  return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===value;
});

export const projectPeriod=z.object({
  group:z.string().trim().min(1).max(300),
  project:z.string().trim().min(1).max(300),
  start:projectDate,
  end:projectDate.nullable(),
}).refine(({start,end})=>!end||start.slice(0,Math.min(start.length,end.length))<=end.slice(0,Math.min(start.length,end.length)));

export type ProjectPeriod=z.infer<typeof projectPeriod>;

export const projectPeriods=z.array(projectPeriod).max(250)
  .refine(values=>new Set(values.map(projectKey)).size===values.length);

export function formatProjectPeriod(period:ProjectPeriod|undefined){
  if(!period)return "";
  const start=period.start.replaceAll("-",".");
  const end=period.end?.replaceAll("-",".")??"현재";
  return start===end?start:start+"–"+end;
}
