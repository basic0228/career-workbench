import {z} from "zod";
import {states,type Experience} from "./model";

const field=z.string().max(4000);
export const reviewInput=z.object({
  title:field,period:field,background:field,requirements:field,problem:field,action:field,result:field,resume:field,
  status:z.enum(states),hasLocation:z.boolean(),hasLink:z.boolean(),
});
export type ReviewInput=z.infer<typeof reviewInput>;

export function reviewSnapshot(item:Experience):ReviewInput {
  const trim=(value:string)=>value.trim().slice(0,4000);
  return {
    title:trim(item.title),period:trim(item.period),background:trim(item.background),
    requirements:trim(item.requirements),problem:trim(item.problem),action:trim(item.action),
    result:trim(item.result),resume:trim(item.resume),status:item.status,
    hasLocation:!!item.location.trim(),hasLink:item.refs.some(ref=>/^https?:\/\//i.test(ref.url.trim())),
  };
}

export function hasReviewContent(input:ReviewInput) {
  return [input.title,input.background,input.requirements,input.problem,input.action,input.result,input.resume]
    .some(value=>value.trim());
}

export function reviewChecklist(input:ReviewInput):string {
  const notes:string[]=[];
  const claims=[input.result,input.resume].join(" ");
  const numbers=claims.match(/\d[\d,.]*\s*(?:%|건|명|종|회|초|분|시간|배)/g);
  if(!input.action)notes.push("개인 담당 범위 · 직접 한 작업과 팀 전체 범위를 구분해 적으세요.");
  else if(/참여|지원|조율|협업|담당/.test(input.action))
    notes.push("개인 기여 · 담당한 기능이나 의사결정 한 가지를 작업 이력에서 확인해 적으세요.");
  if(!input.result)notes.push("확인된 결과 · 테스트, 검수 또는 실제 적용에서 확인한 결과를 한 가지 적으세요.");
  if(numbers?.length) {
    const sample=[...new Set(numbers.map(value=>value.trim()))].slice(0,3).join(", ");
    notes.push(`수치 근거 · ${sample}의 집계 기준과 출처를 확인하고, 팀 범위와 개인 실적을 구분하세요.`);
  }
  if(input.status!=="근거 확인"||/완료|배포|오픈|운영|진행 중/.test(claims))
    notes.push("진행 상태 · 구현, 테스트, 검수, 운영 배포 중 어디까지 확인했는지 구분하세요.");
  if(!input.hasLocation)notes.push("근거 위치 · 작업 이력이나 테스트 결과의 문서명과 페이지·시트·행을 연결하세요.");
  else if(!input.hasLink)notes.push("근거 찾기 · 공유 가능한 링크가 있다면 연결하고, 사내 자료는 문서명과 위치를 확인하세요.");
  if(!input.requirements&&!input.problem)notes.push("요청과 문제 · 사용자가 필요로 한 기능과 기존에 불편했던 점을 한 문장씩 정리하세요.");
  if(!input.period)notes.push("참여 기간 · 사업 전체 기간과 본인이 실제 맡았던 기간을 구분해 확인하세요.");
  if(!notes.length)notes.push("문장 대조 · 이력서에 적은 역할과 결과가 입력한 행동 및 근거 문서와 일치하는지 확인하세요.");
  return notes.slice(0,5).map(note=>"- "+note).join("\n");
}
