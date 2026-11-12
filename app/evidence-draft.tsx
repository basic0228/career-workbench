"use client";

import {useNotify} from "./notifications";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {Sparkles} from "lucide-react";
import {evidenceDraftFields,evidenceDraftResult,intakeAccept,intakeBytes,intakeExtension,intakeFileCount} from "../data/experience-intake";
import type {Experience} from "../data/model";
import DraftPrerequisite from "./draft-prerequisite";
import {prepareIntakeFiles} from "./intake-files";

const endpoint="/api/experience-intake";
const fields={
  title:"경험 제목",project:"사업·프로젝트명",period:"기간 참고 기록",skills:"핵심 역량",
  background:"배경",requirements:"고객 요구사항",problem:"문제",action:"내가 한 행동",
  result:"확인 가능한 결과",resume:"이력서 기본 문장",location:"근거 위치",improve:"보강할 내용",
} as const;
type Field=keyof typeof fields;
type Change={key:Field;before:string;value:string};
const evidencePath=/^\/api\/evidence-files\/\d{13}-[a-f0-9-]{36}$/;
function attachmentPath(url:string){
  try {
    const parsed=new URL(url,window.location.origin);
    if(parsed.origin===window.location.origin&&evidencePath.test(parsed.pathname))return parsed.pathname;
  } catch {}
  return "";
}

function appendLines(before:string,lines:string[]){
  const existing=new Set(before.trim().split("\n"));
  return [before.trim(),...[...new Set(lines)].filter(line=>line&&!existing.has(line))].filter(Boolean).join("\n");
}

export default function EvidenceDraft({draft,pendingFiles,setDraft,review,secondaryActions}:{draft:Experience;pendingFiles?:File[];
  setDraft:(change:(current:Experience|null)=>Experience|null)=>void;review:boolean;secondaryActions?:ReactNode}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const notify=useNotify();
  const [changes,setChanges]=useState<Change[]>([]);
  const [selected,setSelected]=useState<Field[]>([]);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const mode=review?"review":"draft";

  const sources=new Map<string,string>();
  for(const ref of draft.refs){
    const path=attachmentPath(ref.url);
    if(path)sources.set(path,ref.label);
  }
  const supports=(name:string)=>intakeAccept.split(",").includes("."+intakeExtension(name));
  const attached=[...sources].filter(([,name])=>supports(name));
  const local=(pendingFiles??[]).filter(file=>supports(file.name));
  const count=attached.length+local.length;
  const reviewReady=evidenceDraftFields.keyof().options.some(key=>draft[key].trim());
  const needInput=review&&!reviewReady;
  const blocked=count>intakeFileCount?"분석할 첨부 파일을 5개 이하로 줄여 주세요.":
    needInput?"제목이나 경험 내용을 입력하면 검토할 수 있어요.":
    !review&&!count?"파일을 첨부하면 초안을 채울 수 있어요. PDF·이미지·Office·텍스트 지원":"";
  const hintId=review?"ai-review-prerequisite":"ai-draft-prerequisite";

  async function run(){
    if(request.current||blocked)return;
    const controller=new AbortController();
    request.current=controller;
    const {signal}=controller;
    setBusy(true);setMessage("");setChanges([]);setSelected([]);
    try {
      const files=[...local];
      let size=files.reduce((sum,file)=>sum+file.size,0);
      for(const [path,name] of attached){
        const response=await fetch(path,{signal,cache:"no-store"});
        if(!response.ok)throw Error(name+" 파일을 읽을 수 없어요.");
        if(size+Number(response.headers.get("content-length"))>intakeBytes)
          throw Error("분석할 근거 파일은 합계 8MB까지 사용할 수 있어요.");
        const blob=await response.blob();
        size+=blob.size;
        files.push(new File([blob],name));
      }
      if(size>intakeBytes)throw Error("분석할 근거 파일은 합계 8MB까지 사용할 수 있어요.");
      const input=Object.fromEntries(evidenceDraftFields.keyof().options.map(key=>[
        key,draft[key].trim().slice(0,["title","project","period","skills"].includes(key)?300:1800),
      ]));
      const context=JSON.stringify({
        mode,fields:input,location:draft.location.trim().slice(0,1800),
        references:draft.refs.map(ref=>ref.label.trim().slice(0,300)).filter(Boolean),
      });
      let body:BodyInit=context;
      let headers:HeadersInit|undefined={"Content-Type":"application/json"};
      let clipped:string[]=[];
      if(files.length){
        const {form,metadata}=await prepareIntakeFiles(files);
        form.append("evidenceContext",context);
        body=form;headers=undefined;
        clipped=metadata.filter(file=>file.truncated).map(file=>file.name);
      }
      const response=await fetch(endpoint,{method:"POST",body,headers,signal});
      const raw=await response.json();
      if(!response.ok)throw Error((raw as {error?:string}|null)?.error??"AI 제안을 받지 못했어요.");
      const {candidate,improvements,message}=evidenceDraftResult.parse(raw);
      const values:Partial<Record<Field,string>>={};
      if(!review&&candidate){
        for(const key of evidenceDraftFields.keyof().options)values[key]=candidate[key];
        values.location=appendLines(draft.location,candidate.sources.map(source=>
          [files[source.file]?.name,source.position,source.excerpt].filter(Boolean).join(" · ")));
      }
      if(improvements.length)values.improve=appendLines(draft.improve,improvements.map(note=>"- "+note.replace(/^[-•]\s*/,"")));
      const proposed=(Object.keys(fields) as Field[]).flatMap(key=>{
        const value=values[key];
        return value&&value!==draft[key]&&value.length<=12000?[{key,before:draft[key],value}]:[];
      });
      if(signal.aborted)return;
      setChanges(proposed);
      setSelected(proposed.filter(change=>!change.before.trim()||change.key==="improve"||change.key==="location").map(change=>change.key));
      setMessage([message,clipped.length?"일부만 분석한 파일: "+clipped.join(", "):"",proposed.length?"":"추가할 제안이 없어요."].filter(Boolean).join(" "));
    }catch(error){
      if(!signal.aborted)notify(error instanceof Error?error.message:"AI 요청을 완료하지 못했어요.","error");
    }finally{
      if(request.current===controller){request.current=null;if(!signal.aborted)setBusy(false);}
    }
  }

  function apply(){
    const picked=changes.filter(change=>selected.includes(change.key));
    if(picked.some(change=>draft[change.key]!==change.before)){
      notify("입력 내용이 바뀌었어요. 다시 제안을 받아 주세요.","info");
      return;
    }
    setDraft(current=>{
      if(!current||current.id!==draft.id||picked.some(change=>current[change.key]!==change.before))return current;
      return {...current,...Object.fromEntries(picked.map(change=>[change.key,change.value]))};
    });
    setChanges([]);setSelected([]);
    setMessage("");
    notify("선택한 제안을 입력칸에 반영했어요.");
  }

  return <div className="evidence-ai">
    <div className="evidence-ai-actions">
      <button className="draft-action" type="button" disabled={busy||!!blocked} aria-describedby={hintId} onClick={run}>
        <Sparkles size={14}/> {review?"AI 보강 제안":"이 경험 초안 채우기"}
      </button>
      {secondaryActions}
    </div>
    {blocked?<DraftPrerequisite id={hintId} message={blocked}
      target={needInput&&count<=intakeFileCount?"experience-title":review?"experience-attachments":undefined}
      label={needInput&&count<=intakeFileCount?"제목 입력":"첨부 파일 보기"}/>:
      <small id={hintId}>{count
        ?`첨부 파일 ${count}개를 OpenAI로 분석해요. 최대 5개, 합계 8MB까지예요.`
        :"첨부 없이 입력한 내용만 OpenAI로 검토해요."}</small>}
    {(busy||message)&&<small role="status">{busy?"AI가 근거와 입력 내용을 검토하는 중…":message}</small>}
    {!!changes.length&&<fieldset className="evidence-ai-changes">
      <legend>입력창에 반영할 제안</legend>
      {changes.map(({key,before,value})=><label key={key}>
        <input type="checkbox" checked={selected.includes(key)} onChange={event=>{
          const checked=event.target.checked;
          setSelected(current=>checked?[...current,key]:current.filter(item=>item!==key));
        }}/>
        <span><strong>{fields[key]}</strong>{before.trim()&&key!=="improve"&&key!=="location"&&<small> · 기존 입력 교체</small>}
          <span className="pre">{(key==="improve"||key==="location")&&before.trim()&&value.startsWith(before.trim())?value.slice(before.trim().length).trim():value}</span>
        </span>
      </label>)}
      <button className="outline" type="button" disabled={!selected.length} onClick={apply}>선택한 제안 반영</button>
    </fieldset>}
  </div>;
}
