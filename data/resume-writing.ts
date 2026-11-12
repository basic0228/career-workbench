import {z} from "zod";
import {technologies,type Experience} from "./model";

export const resumeSources={
  background:"배경",requirements:"고객 요구사항",problem:"문제",action:"내가 한 행동",result:"결과",
} as const;
export const resumeSourceKey=z.enum(["background","requirements","problem","action","result"]);
export const resumeTarget=z.enum(["default","base","backend","web","wanted"]);
export type ResumeTarget=z.infer<typeof resumeTarget>;
export type ResumeVersion={key:Exclude<ResumeTarget,"default">;title:string};

const field=z.string().trim().max(2400);
const label=z.string().trim().max(300);
export const resumeWritingInput=z.object({
  mode:z.literal("resume-writing"),
  targets:z.array(z.object({key:resumeTarget,title:label.min(1)})).min(1).max(5)
    .refine(targets=>new Set(targets.map(target=>target.key)).size===targets.length),
  fields:z.object({
    title:label,project:label,skills:label,status:label,location:field,improve:field,
    background:field,requirements:field,problem:field,action:field,result:field,
    directTech:z.array(z.enum(technologies)).max(technologies.length),
  }).refine(fields=>!!(fields.action||fields.result)),
});
export type ResumeWritingInput=z.infer<typeof resumeWritingInput>;

const suggestion=z.object({
  target:resumeTarget,
  text:z.string().trim().max(600),
  grounds:z.array(z.object({field:resumeSourceKey,excerpt:z.string().trim().min(2).max(220)})).max(5),
  review:z.string().trim().max(300),
});
export const resumeWritingResult=z.object({suggestions:z.array(suggestion).min(1).max(5)});
export type ResumeSuggestion=z.infer<typeof suggestion>;

export function resumeWritingContext(draft:Experience,versions:ResumeVersion[],directTech:Experience["tech"]):ResumeWritingInput{
  const body=(value:string)=>value.trim().slice(0,2400);
  return {
    mode:"resume-writing",
    targets:[{key:"default",title:"기본 문구"},...versions.map(({key,title})=>({key,title:title.trim().slice(0,300)}))],
    fields:{
      title:draft.title.trim().slice(0,300),project:draft.project.trim().slice(0,300),
      skills:draft.skills.trim().slice(0,300),status:draft.status,directTech,
      location:body(draft.location),improve:body(draft.improve),background:body(draft.background),
      requirements:body(draft.requirements),problem:body(draft.problem),action:body(draft.action),result:body(draft.result),
    },
  };
}

export function resumeWording(draft:Experience,target:ResumeTarget){
  return target==="default"?draft.resume:draft.variants[target].draft;
}
