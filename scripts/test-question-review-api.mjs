// Actual route modules, isolated auth/Drizzle/seed/fetch. Never connects to a service.
import {registerHooks} from "node:module";
import test,{beforeEach,after} from "node:test";
import assert from "node:assert/strict";

const state={};
globalThis.__questionRouteTest=state;
const modules={
  "../../workbench-auth":"export const getWorkbenchUser=async()=>globalThis.__questionRouteTest.user;",
  "../../../db":"export const getDb=()=>globalThis.__questionRouteTest.db;",
  "../../../db/schema":"export const experiences={owner:'owner',id:'id',data:'data',revision:'revision'};",
  "../../../data/experiences.json":"export default [];",
  "drizzle-orm":"export const eq=(column,value)=>({column,value}); export const and=(...parts)=>({parts}); export const sql=()=>({active:true});",
};
registerHooks({resolve(specifier,context,nextResolve){
  if(context.parentURL?.includes("/app/api/")&&modules[specifier])
    return {url:`data:text/javascript,${encodeURIComponent(modules[specifier])}`,shortCircuit:true};
  try{return nextResolve(specifier,context);}
  catch(error){if(specifier.startsWith(".")&&error.code==="ERR_MODULE_NOT_FOUND")return nextResolve(`${specifier}.ts`,context);throw error;}
}});
const {newExperience}=await import("../data/model.ts");
const {questionReviewSourceKey,emptyQuestionAnswers}=await import("../data/experience-question-review.ts");
const {POST,GET}=await import("../app/api/experience-question-review/route.ts");
const {PATCH}=await import("../app/api/experiences/route.ts");
const originalFetch=globalThis.fetch;
const originalKey=process.env.OPENAI_API_KEY;
const originalOrigin=process.env.APP_ORIGIN;
after(()=>{globalThis.fetch=originalFetch;delete globalThis.__questionRouteTest;
  if(originalKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=originalKey;
  if(originalOrigin===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=originalOrigin;
});
function matches(condition,row){
  if(condition.parts)return condition.parts.every(part=>matches(part,row));
  if(condition.active)return !JSON.parse(row.data).deleted;
  return row[condition.column]===condition.value;
}
beforeEach(()=>{
  const item={...newExperience("합성 프로젝트"),id:"synthetic-experience",title:"합성 요청 검증",revision:3,
    action:"요청 검증을 추가했다",result:"잘못된 요청을 차단했다",resume:"유지할 이력서",improve:"유지할 메모"};
  Object.assign(state,{user:{userId:"synthetic-owner",legacy:false},item,row:{owner:"synthetic-owner",id:item.id,revision:item.revision,data:JSON.stringify(item)},reads:0,writes:0,fetches:0,forceConflict:false,
    preview:{action:"요청 검증을 구현했다",result:"잘못된 요청을 차단했다",gaps:[],grounds:[{target:"action",field:"personalRole",excerpt:"요청 검증을 직접 구현했다"},{target:"result",field:"outcomes",excerpt:"잘못된 요청을 차단했다"}]},aiMode:"valid",lastPayload:null});
  state.db={
    select:()=>({from:()=>({where:async condition=>{state.reads++;return state.row&&matches(condition,state.row)?[{data:state.row.data}]:[];}})}),
    update:()=>({set:values=>({where:condition=>({returning:async()=>{
      state.writes++;if(state.forceConflict||!state.row||!matches(condition,state.row))return [];
      state.row={...values};return [{id:values.id}];
    }})})}),
    insert:()=>({values:values=>({onConflictDoNothing:()=>({returning:async()=>{
      state.writes++;if(state.forceConflict||state.row)return [];state.row={...values};return [{id:values.id}];
    }})})}),
  };
  process.env.OPENAI_API_KEY="synthetic-test-key-never-transmitted";
  process.env.APP_ORIGIN="https://workbench.invalid";
  globalThis.fetch=async(url,options)=>{
    state.fetches++;assert.equal(url,"https://api.openai.com/v1/responses");state.lastPayload=JSON.parse(options.body);
    if(state.aiMode==="throws")throw new Error("synthetic timeout");
    if(state.aiMode==="rate-limit")return Response.json({}, {status:429});
    if(state.aiMode==="malformed")return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:"not JSON"}]}]});
    if(state.aiMode==="refusal")return Response.json({status:"completed",output:[{type:"message",content:[{type:"refusal"}]}]});
    return Response.json({status:state.aiMode==="incomplete"?"incomplete":"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(state.preview)}]}]});
  };
});
const answers=()=>({...emptyQuestionAnswers(),personalRole:"요청 검증을 직접 구현했다",outcomes:"잘못된 요청을 차단했다"});
const identity=()=>({id:state.item.id,revision:state.item.revision,sourceKey:questionReviewSourceKey(state.item),answers:answers()});
const generate=()=>({...identity(),consentToOpenAI:true});
const save=()=>({...identity(),action:"검토한 새 행동",result:"검토한 새 결과"});
const request=(body,method="POST",headers={})=>new Request(`https://workbench.invalid/api/${method==="POST"?"experience-question-review":"experiences"}`,{
  method,headers:{"content-type":"application/json",origin:"https://workbench.invalid","sec-fetch-site":"same-origin",...headers},body:typeof body==="string"?body:JSON.stringify(body),
});
function untouched(){assert.equal(state.reads,0);assert.equal(state.writes,0);assert.equal(state.fetches,0);}
test("POST and PATCH reject unauthenticated requests before reading/writing/network",async()=>{
  state.user=null;assert.equal((await POST(request(generate()))).status,401);assert.equal((await PATCH(request(save(),"PATCH"))).status,401);untouched();
});
test("POST rejects absent and false consent before experience reads",async()=>{
  assert.equal((await POST(request(identity()))).status,400);assert.equal((await POST(request({...generate(),consentToOpenAI:false}))).status,400);untouched();
});
test("POST and PATCH reject cross-origin and cross-site",async()=>{
  for(const headers of [{origin:"https://other.invalid"},{"sec-fetch-site":"cross-site"}]){
    assert.equal((await POST(request(generate(),"POST",headers))).status,403);
    assert.equal((await PATCH(request(save(),"PATCH",headers))).status,403);
  }untouched();
});
test("POST enforces body bytes and answer field length",async()=>{
  assert.equal((await POST(request("x".repeat(64001)))).status,413);
  assert.equal((await POST(request({...generate(),answers:{...answers(),personalRole:"x".repeat(2501)}}))).status,400);untouched();
});
test("POST rejects empty answers, malformed JSON and malformed shape",async()=>{
  for(const body of [{...generate(),answers:emptyQuestionAnswers()},"{",{...generate(),revision:-1}])assert.equal((await POST(request(body))).status,400);untouched();
});
test("POST rejects stale revision and fingerprint before network",async()=>{
  for(const body of [{...generate(),revision:2},{...generate(),sourceKey:"stale"}])assert.equal((await POST(request(body))).status,409);
  assert.equal(state.fetches,0);assert.equal(state.writes,0);
});
test("POST does not expose another owner's or deleted experience",async()=>{
  state.row.owner="another-owner";assert.equal((await POST(request(generate()))).status,409);
  state.row.owner="synthetic-owner";state.row.data=JSON.stringify({...state.item,deleted:true});assert.equal((await POST(request(generate()))).status,409);assert.equal(state.fetches,0);
});
test("POST rejects malformed, incomplete, refused and invalid AI output without writes",async()=>{
  for(const mode of ["malformed","incomplete","refusal","throws","rate-limit"]){state.aiMode=mode;assert.equal((await POST(request(generate()))).status,502);}
  state.aiMode="valid";state.preview.result=42;assert.equal((await POST(request(generate()))).status,502);assert.equal(state.writes,0);
});
test("POST rejects false excerpts and unsupported result",async()=>{
  state.preview.grounds[0].excerpt="입력에 없는 문장";assert.equal((await POST(request(generate()))).status,502);
  state.preview.grounds=[{target:"action",field:"personalRole",excerpt:"요청 검증을 직접 구현했다"}];assert.equal((await POST(request(generate()))).status,502);assert.equal(state.writes,0);
});
test("POST rejects fabricated numeric metrics despite valid excerpts",async()=>{
  state.preview.result="오류가 50% 감소했다";
  assert.equal((await POST(request(generate()))).status,502);assert.equal(state.writes,0);
});
test("POST accepts numeric metrics present in the cited answer field",async()=>{
  const body=generate();body.answers.outcomes="처리 1,200건을 확인했다";
  state.preview.result="처리 1200건을 확인했다";
  state.preview.grounds[1].excerpt="처리 1,200건을 확인했다";
  assert.equal((await POST(request(body))).status,200);assert.equal(state.writes,0);
});
test("caller cancellation aborts the pending upstream request without saving",async()=>{
  const controller=new AbortController();let aborted=false;
  globalThis.fetch=async(url,options)=>{
    state.fetches++;assert.equal(url,"https://api.openai.com/v1/responses");
    return new Promise((resolve,reject)=>{
      const onAbort=()=>{aborted=true;reject(options.signal.reason);};
      if(options.signal.aborted){onAbort();return;}
      options.signal.addEventListener("abort",onAbort,{once:true});
      queueMicrotask(()=>controller.abort(new Error("synthetic modal close")));
    });
  };
  const response=await POST(new Request(request(generate()),{signal:controller.signal}));
  assert.equal(response.status,502);assert.equal(aborted,true);assert.equal(state.fetches,1);assert.equal(state.writes,0);
});
test("POST returns valid preview, transmits only disclosed fields, never writes",async()=>{
  const before=state.row.data;const response=await POST(request(generate()));assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{...state.preview,sourceKey:identity().sourceKey,revision:3});
  assert.equal(state.fetches,1);assert.equal(state.writes,0);assert.equal(state.row.data,before);assert.equal(state.lastPayload.store,false);
  const sent=JSON.parse(state.lastPayload.input[0].content[0].text);
  assert.deepEqual(Object.keys(sent.facts),["title","project","period","background","requirements","problem","action","result"]);
  assert.deepEqual(sent.answers,answers());assert.equal(sent.facts.resume,undefined);
});
test("GET availability and missing key never make network calls",async()=>{
  assert.deepEqual(await (await GET()).json(),{available:true});delete process.env.OPENAI_API_KEY;
  assert.deepEqual(await (await GET()).json(),{available:false});assert.equal((await POST(request(generate()))).status,503);assert.equal(state.fetches,0);
});
test("PATCH validates body size, malformed payload and empty answers before reading",async()=>{
  assert.equal((await PATCH(request("x".repeat(150001),"PATCH"))).status,413);
  for(const body of ["{",{...save(),answers:emptyQuestionAnswers()},{...save(),action:"x".repeat(12001)},{...save(),resume:"injected"}])assert.equal((await PATCH(request(body,"PATCH"))).status,400);untouched();
});
test("PATCH rejects stale revision and source without writes",async()=>{
  for(const body of [{...save(),revision:2},{...save(),sourceKey:"stale"}])assert.equal((await PATCH(request(body,"PATCH"))).status,409);
  assert.equal(state.writes,0);assert.equal(state.fetches,0);
});
test("PATCH saves only selected content and review metadata, preserving all other fields",async()=>{
  const response=await PATCH(request(save(),"PATCH"));assert.equal(response.status,200);const {item}=await response.json();
  for(const key of Object.keys(state.item).filter(key=>!["action","result","revision","updated","questionReview"].includes(key)))assert.deepEqual(item[key],state.item[key],key);
  assert.equal(item.action,"검토한 새 행동");assert.equal(item.result,"검토한 새 결과");assert.equal(item.revision,4);
  assert.deepEqual(item.questionReview.answers,answers());assert.equal(item.questionReview.sourceKey,questionReviewSourceKey(item));
  assert.equal(state.writes,1);assert.equal(state.fetches,0);assert.deepEqual(JSON.parse(state.row.data),item);
});
test("PATCH reports atomic CAS conflict without overwriting row",async()=>{
  const before=state.row.data;state.forceConflict=true;assert.equal((await PATCH(request(save(),"PATCH"))).status,409);assert.equal(state.row.data,before);assert.equal(state.fetches,0);
});
test("PATCH duplicate save is rejected after first revision increments",async()=>{
  const body=save();assert.equal((await PATCH(request(body,"PATCH"))).status,200);const first=state.row.data;
  assert.equal((await PATCH(request(body,"PATCH"))).status,409);assert.equal(state.writes,1);assert.equal(state.row.data,first);
});
