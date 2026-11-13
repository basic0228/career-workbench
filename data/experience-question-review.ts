import {z} from "zod";
import type {Experience} from "./model";

export const questionReviewCards = [
  {key:"personalRole",title:"내가 직접 맡은 범위",prompt:"팀 전체 업무와 구분해서, 직접 설계·구현·수정한 것은 무엇인가요?",placeholder:"담당 기능, 직접 사용한 기술, 맡지 않은 범위도 알려 주세요."},
  {key:"decisions",title:"문제를 푼 행동과 판단",prompt:"어떤 문제에 대해 무엇을 바꾸었고, 왜 그 방법을 선택했나요?",placeholder:"이전 방식 → 본인의 판단·조치 → 달라진 동작을 적어 주세요."},
  {key:"collaboration",title:"협업에서의 내 기여",prompt:"누구와 무엇을 조율했고, 본인이 실제로 한 일은 무엇인가요?",placeholder:"팀의 결과와 본인의 기여를 나누어 적어 주세요. 해당 없으면 비워도 됩니다."},
  {key:"deliveryStatus",title:"완료·검수·배포 상태",prompt:"구현, 테스트, 검수, 운영 반영 중 어디까지 확인됐나요?",placeholder:"테스트 완료를 운영 배포로 표현하지 않도록 실제 확인한 단계만 적어 주세요."},
  {key:"outcomes",title:"성과 및 결과",prompt:"그 행동으로 사용자·업무·시스템에 실제로 어떤 변화가 있었나요?",placeholder:"오류 해소, 처리 흐름 개선, 사용자 피드백 등을 적어 주세요. 수치가 없다면 만들지 않아도 됩니다."},
  {key:"evidence",title:"결과의 근거와 남은 한계",prompt:"결과를 어떻게 확인했나요? 수치가 있다면 비교 기준·기간은 무엇인가요?",placeholder:"실제 관찰·피드백·측정 내용과 아직 확인하지 못한 점을 적어 주세요. 문서 존재나 기능 개수만으로 성과를 대신하지 않습니다."},
] as const;
const answer=z.string().trim().max(2500);
export const questionAnswers=z.object({personalRole:answer,decisions:answer,collaboration:answer,deliveryStatus:answer,outcomes:answer,evidence:answer}).strict();
export type QuestionAnswers=z.infer<typeof questionAnswers>;
export const emptyQuestionAnswers=():QuestionAnswers=>({personalRole:"",decisions:"",collaboration:"",deliveryStatus:"",outcomes:"",evidence:""});
export const questionReviewData=z.object({answers:questionAnswers,reviewedAt:z.string().datetime(),sourceKey:z.string().max(100)});
const questionReviewIdentity=z.object({id:z.string().regex(/^[a-zA-Z0-9-]{1,48}$/),revision:z.number().int().nonnegative(),sourceKey:z.string().min(1).max(100),answers:questionAnswers}).strict();
export const questionReviewRequest=questionReviewIdentity.extend({consentToOpenAI:z.literal(true)});
export const questionReviewSave=questionReviewIdentity.extend({action:z.string().trim().max(12000),result:z.string().trim().max(12000)});
export const questionGroundField=z.enum(["background","requirements","problem","action","result","personalRole","decisions","collaboration","deliveryStatus","outcomes","evidence"]);
export const questionReviewPreview=z.object({action:z.string().trim().max(1800),result:z.string().trim().max(1800),gaps:z.array(z.string().trim().min(1).max(300)).max(6),grounds:z.array(z.object({target:z.enum(["action","result"]),field:questionGroundField,excerpt:z.string().min(2).max(300)}).strict()).max(10)}).strict();
export type QuestionReviewPreview=z.infer<typeof questionReviewPreview>;
export type QuestionPreview=QuestionReviewPreview & {sourceKey:string;revision:number};

export function questionReviewFacts(item:Experience){
  return {title:item.title,project:item.project,period:item.period,background:item.background,requirements:item.requirements,problem:item.problem,action:item.action,result:item.result};
}
// A deterministic UI fingerprint, not an authorization token. Revision CAS protects writes.
export function questionReviewSourceKey(item:Experience):string{
  const source=JSON.stringify(questionReviewFacts(item));
  let a=2166136261,b=5381;
  for(let i=0;i<source.length;i++){a=Math.imul(a^source.charCodeAt(i),16777619);b=Math.imul(b,33)^source.charCodeAt(i);}
  return `${item.id}:${(a>>>0).toString(16)}:${(b>>>0).toString(16)}`;
}
export function isQuestionReviewed(item:Experience):boolean{
  return !!item.questionReview?.reviewedAt&&item.questionReview.sourceKey===questionReviewSourceKey(item);
}
export function sortQuestionReviewExperiences(items:readonly Experience[]):Experience[]{
  return [...items].sort((a,b)=>Number(isQuestionReviewed(a))-Number(isQuestionReviewed(b)));
}
export function hasQuestionAnswers(answers:QuestionAnswers):boolean{return Object.values(answers).some(value=>value.trim().length>0);}
// Blocks unsupported numeric tokens, not semantic/factual errors or unit changes.
// Normalize valid thousands separators only: "1,200" matches "1200", but "1,2" does not.
function numericTokens(text:string):string[]{
  return (text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g)??[]).map(token=>token.replaceAll(",",""));
}
export function questionPreviewNumbersSupported(preview:QuestionReviewPreview,item:Experience,answers:QuestionAnswers):boolean{
  const sources={...questionReviewFacts(item),...answers};
  return (["action","result"] as const).every(target=>{
    const supported=new Set(preview.grounds.filter(ground=>ground.target===target).flatMap(ground=>numericTokens(sources[ground.field])));
    return numericTokens(preview[target]).every(token=>supported.has(token));
  });
}
export function questionPreviewIsGrounded(preview:QuestionReviewPreview,item:Experience,answers:QuestionAnswers):boolean{
  const sources={...questionReviewFacts(item),...answers};
  return (!preview.action&&!preview.result?preview.gaps.length>0:true)
    &&preview.grounds.every(ground=>sources[ground.field].includes(ground.excerpt))
    &&(["action","result"] as const).every(target=>!preview[target]||preview.grounds.some(ground=>ground.target===target))
    &&questionPreviewNumbersSupported(preview,item,answers);
}
export function applyQuestionReview(item:Experience,input:z.infer<typeof questionReviewSave>,now=new Date()):Experience{
  if(item.id!==input.id||item.revision!==input.revision||questionReviewSourceKey(item)!==input.sourceKey)throw new Error("stale-source");
  const next={...item,action:input.action,result:input.result,revision:item.revision+1,
    updated:new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(now)};
  return {...next,questionReview:{answers:input.answers,reviewedAt:now.toISOString(),sourceKey:questionReviewSourceKey(next)}};
}
