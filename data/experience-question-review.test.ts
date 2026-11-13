import test from "node:test";
import assert from "node:assert/strict";
import {experience,newExperience} from "./model";
import {applyQuestionReview,emptyQuestionAnswers,hasQuestionAnswers,isQuestionReviewed,questionAnswers,questionPreviewIsGrounded,questionReviewPreview,questionReviewRequest,questionReviewSourceKey,sortQuestionReviewExperiences} from "./experience-question-review";

const fixture=()=>({...newExperience("프로젝트"),title:"요청 검증 개선",action:"요청 검증을 추가했다",result:"잘못된 요청을 차단했다"});
const answers=()=>({...emptyQuestionAnswers(),personalRole:"요청 검증을 직접 구현했다",outcomes:"잘못된 요청을 차단했다"});
test("old experiences remain valid without review metadata",()=>{assert.equal(experience.parse(fixture()).questionReview,undefined);});
test("answer inputs reject unknown keys, invalid types and excessive lengths",()=>{
  assert.equal(questionAnswers.safeParse({...answers(),personalRole:"x".repeat(2501)}).success,false);
  assert.equal(questionAnswers.safeParse({...answers(),injected:true}).success,false);
  assert.equal(questionAnswers.safeParse({...answers(),outcomes:42}).success,false);
  assert.equal(hasQuestionAnswers(emptyQuestionAnswers()),false);
  assert.equal(hasQuestionAnswers(answers()),true);
});
test("generation request requires revision and fingerprint",()=>{
  const item=fixture();
  assert.equal(questionReviewRequest.safeParse({id:item.id,revision:0,sourceKey:questionReviewSourceKey(item),answers:answers(),consentToOpenAI:true}).success,true);
  assert.equal(questionReviewRequest.safeParse({id:item.id,revision:0,sourceKey:questionReviewSourceKey(item),answers:answers()}).success,false);
  assert.equal(questionReviewRequest.safeParse({id:item.id,answers:answers()}).success,false);
});
test("explicit save preserves other fields and records post-save fingerprint",()=>{
  const item={...fixture(),resume:"기존 이력서",improve:"기존 메모"};
  const saved=applyQuestionReview(item,{id:item.id,revision:0,sourceKey:questionReviewSourceKey(item),answers:answers(),action:"새 행동",result:"새 결과"},new Date("2026-11-13T15:00:00Z"));
  assert.equal(saved.resume,item.resume);assert.equal(saved.improve,item.improve);assert.deepEqual(saved.variants,item.variants);
  assert.equal(saved.revision,1);assert.equal(saved.updated,"2026-11-14");assert.equal(isQuestionReviewed(saved),true);
  assert.equal(item.action,"요청 검증을 추가했다");
  assert.equal(isQuestionReviewed({...saved,action:"다른 행동"}),false);
  assert.equal(isQuestionReviewed({...saved,revision:9,resume:"별도 편집"}),true);
});
test("stale revision and source reject save",()=>{
  const item=fixture();const input={id:item.id,revision:0,sourceKey:questionReviewSourceKey(item),answers:answers(),action:"",result:""};
  assert.throws(()=>applyQuestionReview({...item,revision:1},input),/stale-source/);
  assert.throws(()=>applyQuestionReview({...item,problem:"새 문제"},input),/stale-source/);
});
test("unreviewed experiences come first without mutating list",()=>{
  const item=fixture();const saved=applyQuestionReview(item,{id:item.id,revision:0,sourceKey:questionReviewSourceKey(item),answers:answers(),action:item.action,result:item.result});
  const other={...fixture(),id:"other"};const list=[saved,other];
  assert.deepEqual(sortQuestionReviewExperiences(list).map(item=>item.id),["other",saved.id]);assert.equal(list[0],saved);
});
test("preview requires actual excerpts for each nonempty target and explicit gaps",()=>{
  const item=fixture();const preview=questionReviewPreview.parse({action:"요청 검증을 구현했다",result:"",gaps:["확인 필요: 운영 반영 여부"],grounds:[{target:"action",field:"personalRole",excerpt:"직접 구현했다"}]});
  assert.equal(questionPreviewIsGrounded(preview,item,answers()),true);
  assert.equal(questionPreviewIsGrounded({...preview,result:"속도 50% 개선"},item,answers()),false);
  assert.equal(questionPreviewIsGrounded({...preview,grounds:[{target:"action",field:"personalRole",excerpt:"없는 인용"}]},item,answers()),false);
  assert.equal(questionPreviewIsGrounded({action:"",result:"",gaps:[],grounds:[]},item,answers()),false);
  assert.equal(questionReviewPreview.safeParse({...preview,result:42}).success,false);
});
test("real excerpts cannot support a fabricated percentage",()=>{
  const preview=questionReviewPreview.parse({action:"요청 검증으로 오류 50% 감소",result:"",gaps:[],grounds:[{target:"action",field:"personalRole",excerpt:"직접 구현했다"}]});
  assert.equal(questionPreviewIsGrounded(preview,fixture(),answers()),false);
});
test("supported numbers normalize thousands separators conservatively",()=>{
  const input={...answers(),outcomes:"처리 건수를 1,200건으로 확인했다"};
  const preview=questionReviewPreview.parse({action:"",result:"처리 1200건을 확인했다",gaps:[],grounds:[{target:"result",field:"outcomes",excerpt:"처리 건수를 1,200건으로 확인했다"}]});
  assert.equal(questionPreviewIsGrounded(preview,fixture(),input),true);
  assert.equal(questionPreviewIsGrounded({...preview,result:"처리 1201건을 확인했다"},fixture(),input),false);
  const malformed={...input,outcomes:"처리 건수 1,2건"};
  assert.equal(questionPreviewIsGrounded({...preview,result:"처리 12건",grounds:[{target:"result",field:"outcomes",excerpt:"처리 건수"}]},fixture(),malformed),false);
});
