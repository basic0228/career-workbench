import {z} from "zod";
import {documentOutput,documentVersion} from "./documents";
import {resumeProfile} from "./resume-profile";
import {technologies} from "./model";

export const documentTemplates=["classic","modern","project","scan"] as const;
export const paperExperience=z.object({
  id:z.string().regex(/^[a-zA-Z0-9-]{1,48}$/),
  title:z.string().max(300),project:z.string().max(300),period:z.string().max(300),
  action:z.string().max(12000),result:z.string().max(12000),sentence:z.string().max(12000),
  projectGroup:z.string().max(300).optional(),
  projectPeriod:z.string().max(40).optional(),
  projectTech:z.array(z.enum(technologies)).max(technologies.length).optional(),
  tech:z.array(z.enum(technologies)).max(technologies.length).optional(),
});
export type PaperExperience=z.infer<typeof paperExperience>;
export type PaperProjects=[string,PaperExperience[],string][];

export const savedDocumentData=z.object({
  id:z.string().uuid(),
  title:z.string().trim().min(1).max(100),
  version:documentVersion,
  output:documentOutput,
  template:z.enum(documentTemplates),
  profile:resumeProfile.nullable(),
  profileAsOf:z.union([z.string().datetime(),z.literal("")]).default(""),
  experiences:z.array(paperExperience).max(100),
  revision:z.number().int().nonnegative(),
  createdAt:z.string(),
  updatedAt:z.string(),
}).refine(value=>value.output.versionId===value.version.id,"이력서 버전을 확인해 주세요.")
  .refine(value=>new Set(value.experiences.map(item=>item.id)).size===value.experiences.length)
  .refine(value=>value.output.experienceIds.every(id=>value.experiences.some(item=>item.id===id)),
    "문서에 포함한 경험을 확인해 주세요.");
export type SavedDocument=z.infer<typeof savedDocumentData>;

export function paperProjects(ids:string[],experiences:PaperExperience[]):PaperProjects{
  const byId=new Map(experiences.map(item=>[item.id,item]));
  const groups=new Map<string,PaperProjects[number]>();
  for(const id of ids){
    const item=byId.get(id);
    if(!item)continue;
    const key=JSON.stringify([item.projectGroup??"",item.project]);
    const group=groups.get(key)??[item.project,[],key];
    group[1].push(item);groups.set(key,group);
  }
  return [...groups.values()];
}


export function projectSkills(entries:PaperExperience[]){
  return [...new Set(entries.flatMap(item=>item.projectTech??item.tech??[]))];
}
