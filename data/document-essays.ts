import {z} from "zod";
import type {Experience} from "./model";

const id=z.string().regex(/^[a-zA-Z0-9-]{1,48}$/);
export const essaySource=z.object({
  experienceId:id,
  experienceTitle:z.string().max(300),
  question:z.string().max(300),
  text:z.string().max(12000),
  importedAt:z.string().datetime(),
});
export type EssaySource=z.infer<typeof essaySource>;
export const essayAnswer=z.object({
  id,
  question:z.string().trim().min(1).max(300),
  text:z.string().max(12000),
  characterLimit:z.number().int().min(0).max(12000).default(0),
  sources:z.array(essaySource).max(10).default([]),
}).refine(answer=>!answer.characterLimit||Array.from(answer.text).length<=answer.characterLimit,
  "답변이 설정한 글자 수 제한을 초과했습니다.");
export type EssayAnswer=z.infer<typeof essayAnswer>;

export function documentAnswers(output?:{essayAnswers?:EssayAnswer[];selfIntroduction:string}):EssayAnswer[]{
  if(output?.essayAnswers!==undefined)return output.essayAnswers;
  if(!output?.selfIntroduction.trim())return [];
  return [{id:"legacy-free",question:"자유형 자기소개",text:output.selfIntroduction,characterLimit:0,sources:[]}];
}

export function resolveEssaySource(source:EssaySource,items:Experience[]){
  const experience=items.find(item=>item.id===source.experienceId);
  if(!experience)return {status:"missing" as const};
  const exact=experience.essays.find(essay=>essay.question===source.question&&essay.text===source.text);
  if(exact)return {status:"same" as const,experience,essay:exact};
  const sameQuestion=experience.essays.filter(essay=>essay.question===source.question);
  if(sameQuestion.length===1)return {status:"changed" as const,experience,essay:sameQuestion[0]};
  const sameText=experience.essays.filter(essay=>essay.text===source.text);
  if(sameText.length===1)return {status:"changed" as const,experience,essay:sameText[0]};
  return {status: sameQuestion.length>1?"ambiguous" as const:"missing" as const};
}

export function refreshEssaySource(source:EssaySource,items:Experience[],importedAt:string){
  const resolved=resolveEssaySource(source,items);
  if(!resolved.essay?.text.trim())return null;
  return {...source,experienceTitle:resolved.experience.title,question:resolved.essay.question,text:resolved.essay.text,importedAt};
}
