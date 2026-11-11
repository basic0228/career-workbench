import type {Experience} from "./model";

const clean=(value:string)=>value.trim();
const join=(...parts:string[])=>parts.map(clean).filter(Boolean).join("\n");

export function resumeDraft(item:Experience,version?:keyof Experience["variants"]) {
  if(!clean(item.action)&&!clean(item.result))return "";
  if(version==="backend")return join(item.action,item.result);
  if(version==="web")return join(item.requirements,item.action,item.result);
  if(version==="wanted")return clean(item.resume)||clean(item.action)||clean(item.result);
  return clean(item.resume)||join(item.action,item.result);
}

export function essayDraft(item:Experience) {
  const context=clean(item.problem)||clean(item.requirements)||clean(item.background);
  const action=clean(item.action),result=clean(item.result);
  if(!action&&!result)return "";
  return [
    context&&"상황 · "+context,
    action&&"내가 한 일 · "+action,
    result&&"결과 · "+result,
  ].filter(Boolean).join("\n\n");
}
