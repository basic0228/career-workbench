"use client";

import {useEffect,useRef,useState} from "react";
import {Sparkles} from "lucide-react";
import type {Experience} from "../data/model";
import {
  resumeSources,resumeWording,resumeWritingContext,resumeWritingResult,
  type ResumeSuggestion,type ResumeTarget,type ResumeVersion,
} from "../data/resume-writing";

type Proposal=ResumeSuggestion&{title:string;before:string};
type Review={context:string;proposals:Proposal[]};

export default function ResumeWriting({draft,versions,directTech,setDraft}:{
  draft:Experience;versions:ResumeVersion[];directTech:Experience["tech"];
  setDraft:(update:(previous:Experience|null)=>Experience|null)=>void;
}){
  const [review,setReview]=useState<Review|null>(null);
  const [selected,setSelected]=useState<ResumeTarget[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const context=JSON.stringify(resumeWritingContext(draft,versions,directTech));
  const canGenerate=!!(draft.action.trim()||draft.result.trim());
  const stale=!!review&&(review.context!==context||review.proposals.some(item=>
    resumeWording(draft,item.target)!==item.before));

  async function generate(){
    if(!canGenerate||request.current)return;
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);
    setError("");
    setMessage("");
    setReview(null);
    setSelected([]);
    try{
      const response=await fetch("/api/experience-intake",{
        method:"POST",headers:{"Content-Type":"application/json"},body:context,signal:controller.signal,
      });
      const value=await response.json().catch(()=>null);
      if(!response.ok){
        const detail=value&&typeof value==="object"&&"error" in value&&typeof value.error==="string"?value.error:"";
        throw new Error(detail||"이력서 문구를 생성하지 못했어요. 다시 시도해 주세요.");
      }
      const result=resumeWritingResult.safeParse(value);
      if(!result.success)throw new Error("이력서 제안을 읽을 수 없어요. 다시 시도해 주세요.");
      const targets=resumeWritingContext(draft,versions,directTech).targets;
      const proposals=targets.flatMap(target=>{
        const item=result.data.suggestions.find(suggestion=>suggestion.target===target.key);
        return item?[{...item,title:target.title,before:resumeWording(draft,target.key)}]:[];
      });
      if(controller.signal.aborted)return;
      setReview({context,proposals});
      setSelected(proposals.filter(item=>item.text&&!item.before.trim()).map(item=>item.target));
    }catch(error){
      if(!controller.signal.aborted)setError(error instanceof Error?error.message:"이력서 문구를 생성하지 못했어요.");
    }finally{
      request.current=null;
      if(!controller.signal.aborted)setBusy(false);
    }
  }

  function apply(){
    if(!review||stale)return;
    const chosen=review.proposals.filter(item=>item.text&&selected.includes(item.target));
    if(!chosen.length)return;
    setDraft(current=>{
      if(current!==draft)return current;
      const next={...current,variants:{...current.variants}};
      for(const item of chosen){
        if(item.target==="default")next.resume=item.text;
        else next.variants[item.target]={...next.variants[item.target],draft:item.text};
      }
      return next;
    });
    setReview(null);
    setMessage(`문구 ${chosen.length}개를 편집 화면에 반영했어요. 저장 전 미리보기에서 확인하세요.`);
  }

  return <div className="evidence-ai resume-writing">
    <button type="button" className="draft-action" onClick={generate} disabled={!canGenerate||busy} aria-busy={busy}>
      <Sparkles size={14}/> {busy?"AI 문구 생성 중…":"AI 이력서 문구 생성"}
    </button>
    <small>{canGenerate?"입력한 경험과 근거 위치, 보강 메모를 OpenAI에 보내 초안을 제안해요. 첨부 파일은 별도로 분석해 경험 내용을 채울 수 있어요.":"내가 한 행동이나 결과를 입력하면 AI로 문구를 생성할 수 있어요."}</small>
    {busy&&<small role="status">기본 문구와 버전별 초안을 작성하고 있어요.</small>}
    {error&&<p role="alert" className="resume-writing-error">{error}</p>}
    {message&&<p role="status">{message}</p>}
    {review&&<div className="evidence-ai-changes" role="group" aria-label="AI 이력서 문구 제안">
      <strong>AI 문구 제안</strong>
      <small role="status">{stale?"입력 내용이나 문구가 바뀌었어요. 새로 생성해 주세요.":"적용할 문구를 고르세요. 이미 작성한 문구는 직접 선택하면 교체돼요."}</small>
      {review.proposals.map(item=><div className="resume-writing-proposal" key={item.target}>
        {item.text?<label>
          <input type="checkbox" disabled={stale} checked={selected.includes(item.target)}
            onChange={event=>{
              const checked=event.currentTarget.checked;
              setSelected(previous=>checked?[...previous,item.target]:previous.filter(key=>key!==item.target));
            }}/>
          <strong>{item.title}</strong>
        </label>:<strong>{item.title}</strong>}
        {item.text&&<dl>
          <div><dt>현재 문구</dt><dd className="pre">{item.before||"비어 있음"}</dd></div>
          <div><dt>AI 제안</dt><dd className="pre">{item.text}</dd></div>
        </dl>}
        {!!item.grounds.length&&<details><summary>참고한 입력</summary>
          <ul>{item.grounds.map((ground,index)=><li key={index}><strong>{resumeSources[ground.field]}</strong> · {ground.excerpt}</li>)}</ul>
        </details>}
        {item.review&&<small>{item.review}</small>}
      </div>)}
      <div className="evidence-ai-actions">
        <button className="quiet" type="button" onClick={()=>setReview(null)}>닫기</button>
        <button className="primary" type="button" disabled={!selected.length||stale} onClick={apply}>선택 문구 적용</button>
      </div>
    </div>}
  </div>;
}
