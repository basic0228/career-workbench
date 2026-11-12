import {z} from "zod";
import {newExperience,technologies,type Experience} from "./model";

export const intakeFileCount=5;
export const intakeBytes=8*1024*1024;
export const intakeTotalFileCount=30;
export const intakeTotalBytes=64*1024*1024;
export const intakeTextLimit=85000;
export const intakeBinaryTypes:Record<string,string>={
  pdf:"application/pdf",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",
};
export const intakeOfficeTypes=["docx","xls","xlsx","pptx"];
export const intakeTextTypes=["txt","csv","tsv","md"];
export const intakeExtension=(name:string)=>name.toLowerCase().split(".").at(-1)??"";
export const intakeAccept=[...Object.keys(intakeBinaryTypes),...intakeOfficeTypes,...intakeTextTypes].map(ext=>"."+ext).join(",");

const brief=z.string().trim().max(300);
const paragraph=z.string().trim().max(1800);
export const intakeFields=z.object({
  title:brief.min(1),project:brief,period:brief,skills:brief,
  tech:z.array(brief).max(20).transform(values=>technologies.filter(tech=>values.includes(tech))),
  background:paragraph,requirements:paragraph,problem:paragraph,action:paragraph,
  result:paragraph,resume:paragraph,improve:paragraph,question:brief,
});
export const evidenceDraftFields=intakeFields.omit({tech:true,improve:true,question:true}).extend({title:brief});
export const evidenceDraftContext=z.object({
  mode:z.enum(["draft","review"]),
  fields:evidenceDraftFields,
  location:paragraph,
  references:z.array(brief).max(20),
});
export const intakeSource=z.object({
  file:z.number().int().min(0).max(intakeTotalFileCount-1),
  position:brief,excerpt:brief,
});
export const intakeCandidate=intakeFields.extend({sources:z.array(intakeSource).min(1).max(8)});
export const intakeAnalysis=z.object({message:paragraph,candidates:z.array(intakeCandidate).max(5)});
export const evidenceDraftResult=z.object({
  message:paragraph,
  candidate:intakeCandidate.nullable(),
  improvements:z.array(brief.min(1)).max(5),
});
export const intakeTurn=z.object({question:brief,answer:z.string().trim().min(1).max(1800)});
export const intakeRefinement=z.object({message:paragraph,candidate:intakeFields});
export type IntakeCandidate=z.infer<typeof intakeCandidate>;
export type IntakeTurn=z.infer<typeof intakeTurn>;
export type IntakeTechnology=Experience["tech"][number];

function append(original:string,incoming:string) {
  if(!incoming||original.includes(incoming))return original;
  return [original,incoming].filter(Boolean).join("\n\n");
}

export function intakeBatches(files:readonly Pick<File,"size">[]){
  const batches:number[][]=[];
  let current:number[]=[];
  let bytes=0;
  files.forEach((file,index)=>{
    if(current.length>=intakeFileCount||bytes+file.size>intakeBytes){
      if(current.length)batches.push(current);
      current=[];bytes=0;
    }
    current.push(index);bytes+=file.size;
  });
  if(current.length)batches.push(current);
  return batches;
}

const intakeKey=(value:string)=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");

export function sameIntakeExperience(first:IntakeCandidate,second:IntakeCandidate){
  const project=intakeKey(first.project);
  return !!project&&project===intakeKey(second.project)&&intakeKey(first.title)===intakeKey(second.title)
    &&(!first.period||!second.period||intakeKey(first.period)===intakeKey(second.period));
}

export function mergeIntakeExperience(first:IntakeCandidate,second:IntakeCandidate):IntakeCandidate{
  const merged={...first,period:first.period||second.period,resume:first.resume||second.resume,
    question:first.question||second.question,tech:[...new Set([...first.tech,...second.tech])].slice(0,20)};
  merged.skills=append(first.skills,second.skills).slice(0,300);
  for(const field of ["background","requirements","problem","action","result","improve"] as const)
    merged[field]=append(first[field],second[field]).slice(0,1800);
  merged.sources=[...new Map([...first.sources,...second.sources].map(source=>[
    JSON.stringify([source.file,source.position,source.excerpt]),source,
  ])).values()];
  return merged;
}

export function makeIntakeDraft(
  candidate:IntakeCandidate, filenames:string[], confirmedTech:IntakeTechnology[], existing?:Experience,
) {
  const draft=existing?structuredClone(existing):newExperience(candidate.project);
  draft.title ||= candidate.title;
  draft.project ||= candidate.project;
  draft.group ||= candidate.project;
  draft.period ||= candidate.period;
  draft.skills=[...new Set([draft.skills,candidate.skills].filter(Boolean))].join(" · ").slice(0,300);
  draft.directTech=[...new Set([...(draft.directTech??[]),...confirmedTech])];
  for(const key of ["background","requirements","problem","action","result","improve"] as const)
    draft[key]=append(draft[key],candidate[key]);
  draft.resume ||= candidate.resume;
  for(const source of candidate.sources){
    const line=[filenames[source.file],source.position,source.excerpt].filter(Boolean).join(" · ");
    const location=append(draft.location,line);
    if(location.length<=12000)draft.location=location;
  }
  draft.status="확인 필요";
  return draft;
}
