import { z } from "zod";
import { versions, type Experience } from "./model";
import {essayAnswer} from "./document-essays";

export const documentKinds = { resume: "이력서", career: "경력기술서" } as const;
export const templates = [
  { key: "classic", name: "클래식 · 경력 중심", description: "회사·재직 기간을 먼저 읽는 표준형" },
  { key: "modern", name: "모던 · 간결형", description: "짧은 소개와 주요 프로젝트를 앞에 배치" },
  { key: "project", name: "프로젝트 · 개발자형", description: "기술 스택과 프로젝트별 수행 내용·결과" },
  { key: "scan", name: "한눈에 보기 · 종합형", description: "경력 요약, 보유 기술, 학력·자격을 구획별로 정리" },
] as const;
const sourceKeys = ["master", "base", "backend", "web", "wanted"] as const;
const itemId = z.string().regex(/^[a-zA-Z0-9-]{1,48}$/);
export const documentVersion = z.object({
  id: itemId,
  kind: z.enum(["resume", "career"]),
  source: z.enum(sourceKeys),
  title: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(60),
  headline: z.string().max(140),
  summary: z.string().max(1600),
  company: z.string().max(100),
  employment: z.string().max(100),
  contact: z.string().max(150),
  experienceIds: z.array(itemId).min(1).max(100).refine(ids => new Set(ids).size === ids.length),
  wording: z.record(itemId, z.object({draft:z.string().max(2500),original:z.string().max(2500)})).refine(entries=>Object.keys(entries).length<=100).default({}),
  revision: z.number().int().nonnegative(),
});
export type DocumentVersion = z.infer<typeof documentVersion>;
export type DocumentKind = DocumentVersion["kind"];
export type TemplateKey = (typeof templates)[number]["key"];

export function resolveDocument(version: DocumentVersion, experiences: Experience[]) {
  const byId=new Map(experiences.map(item=>[item.id,item]));
  const groups=new Map<string, Experience[]>();
  for (const id of version.experienceIds) {
    const item=byId.get(id);
    if (!item) continue;
    const entries=groups.get(item.project)??[];
    entries.push(item);
    groups.set(item.project,entries);
  }
  return [...groups.entries()];
}

export function documentSentence(version: DocumentVersion, item: Experience) {
  return version.wording[item.id]?.draft.trim()
    || (version.source==="master"?"":item.variants[version.source].draft.trim())
    || item.resume.trim() || item.title;
}

export function versionWording(version: DocumentVersion, item: Experience) {
  const legacy=versions.find(entry=>entry.key===version.id);
  if(!legacy&&!version.experienceIds.includes(item.id))return null;
  const original=version.wording[item.id]?.original.trim()||(legacy?item.variants[legacy.key].original.trim():"");
  const draft=legacy
    ?version.wording[item.id]?.draft.trim()||item.variants[legacy.key].draft.trim()
    :documentSentence(version,item);
  return {draft,original,usage:legacy?item.variants[legacy.key].usage:null};
}

export const documentOutput = documentVersion.pick({
  kind:true,name:true,headline:true,summary:true,company:true,employment:true,contact:true,experienceIds:true,revision:true,
}).extend({
  versionId:itemId,selfIntroduction:z.string().trim().max(12000).default(""),
  essayAnswers:z.array(essayAnswer).max(20).optional(),
  projectSummaries:z.record(z.string().max(1250),z.string().max(12000)).refine(value=>Object.keys(value).length<=100).optional(),
});
export type DocumentOutput = z.infer<typeof documentOutput>;

export function applyDocumentOutput(version: DocumentVersion, output?: DocumentOutput): DocumentVersion {
  if(!output)return version;
  const {versionId,revision,kind,experienceIds,selfIntroduction,essayAnswers,...fields}=output;
  const included=new Set(version.experienceIds);
  const order=new Set(experienceIds.filter(id=>included.has(id)));
  return {...version,...fields,experienceIds:[...order,...version.experienceIds.filter(id=>!order.has(id))]};
}
