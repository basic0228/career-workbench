import {z} from "zod";
import {type Experience} from "./model";
import {resumeSourceKey,resumeWording,resumeWritingContext,resumeWritingInput,type ResumeVersion} from "./resume-writing";

export const essayWritingInput=z.object({
  mode:z.literal("essay-writing"),
  fields:resumeWritingInput.shape.fields,
  resume:z.array(z.object({title:z.string().min(1).max(300),text:z.string().min(1).max(800)})).max(5),
  newQuestionSlots:z.number().int().min(0).max(20),
  existing:z.array(z.object({question:z.string().min(1).max(160),hasText:z.boolean()})).max(20),
});
export type EssayWritingInput=z.infer<typeof essayWritingInput>;
export const essayWritingResult=z.object({
  suggestions:z.array(z.object({
    question:z.string().trim().min(1).max(160),text:z.string().trim().min(1).max(2400),
    grounds:z.array(z.object({field:resumeSourceKey,excerpt:z.string().trim().min(2).max(220)})).min(1).max(5),
    review:z.string().trim().max(300),
  })).max(3),
  message:z.string().trim().max(300),
});
export type EssaySuggestion=z.infer<typeof essayWritingResult>["suggestions"][number];
export const essayQuestionKey=(text:string)=>text.trim().replace(/[\s?.!？。]+/g,"").toLowerCase();

export function essayWritingContext(draft:Experience,versions:ResumeVersion[],directTech:Experience["tech"]):EssayWritingInput{
  const {fields,targets}=resumeWritingContext(draft,versions,directTech);
  return {
    mode:"essay-writing",
    fields:{
      ...fields,location:"",improve:fields.improve.slice(0,800),
      background:fields.background.slice(0,1800),requirements:fields.requirements.slice(0,1800),
      problem:fields.problem.slice(0,1800),action:fields.action.slice(0,1800),result:fields.result.slice(0,1800),
    },
    resume:targets.flatMap(({key,title})=>{
      const text=resumeWording(draft,key).trim().slice(0,800);
      return text?[{title,text}]:[];
    }),
    newQuestionSlots:Math.max(0,20-draft.essays.length),
    existing:draft.essays.flatMap(entry=>{
      const question=entry.question.trim().slice(0,160);
      return question?[{question,hasText:!!entry.text.trim()}]:[];
    }),
  };
}

export function essayDestination(draft:Experience,question:string){
  const key=essayQuestionKey(question);
  const matches=draft.essays.flatMap((entry,index)=>essayQuestionKey(entry.question)===key?[index]:[]);
  if(matches.some(index=>draft.essays[index].text.trim()))return null;
  return matches[0]??-1;
}
