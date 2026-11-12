"use client";

import {useEffect,useRef,useState} from "react";
import {Sparkles} from "lucide-react";
import type {Experience} from "../data/model";
import {essayDestination,essayWritingContext,essayWritingResult,type EssaySuggestion} from "../data/essay-writing";
import {resumeSources,type ResumeVersion} from "../data/resume-writing";

export default function EssayWriting({draft,versions,directTech,setDraft}:{
  draft:Experience;versions:ResumeVersion[];directTech:Experience["tech"];
  setDraft:(update:(previous:Experience|null)=>Experience|null)=>void;
}){
  const [review,setReview]=useState<{snapshot:string;items:EssaySuggestion[]}|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const context=essayWritingContext(draft,versions,directTech);
  const body=JSON.stringify(context);
  const snapshot=JSON.stringify([draft.id,body,draft.essays]);
  const remaining=20-draft.essays.length;
  const canGenerate=!!(draft.action.trim()||draft.result.trim())&&
    (remaining>0||draft.essays.some(item=>item.question.trim()&&!item.text.trim()));
  const stale=!!review&&review.snapshot!==snapshot;
  const chosen=(review?.items??[]).flatMap(item=>{
    const index=essayDestination(draft,item.question);
    return selected.includes(item.question)&&index!==null?[{item,index}]:[];
  });
  const tooMany=chosen.filter(item=>item.index===-1).length>remaining;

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
        method:"POST",headers:{"Content-Type":"application/json"},body,signal:controller.signal,
      });
      const value:unknown=await response.json().catch(()=>null);
      if(!response.ok){
        const detail=value&&typeof value==="object"&&"error" in value&&typeof value.error==="string"?value.error:"";
        throw new Error(detail||"자소서 제안을 생성하지 못했어요. 다시 시도해 주세요.");
      }
      const result=essayWritingResult.safeParse(value);
      if(!result.success)throw new Error("자소서 제안을 읽을 수 없어요. 다시 시도해 주세요.");
      if(controller.signal.aborted)return;
      if(!result.data.suggestions.length){
        setMessage(result.data.message);
        return;
      }
      setReview({snapshot,items:result.data.suggestions});
      let slots=remaining;
      setSelected(result.data.suggestions.flatMap(item=>{
        const index=essayDestination(draft,item.question);
        if(index===null||(index===-1&&slots===0))return [];
        if(index===-1)slots--;
        return [item.question];
      }));
    }catch(error){
      if(!controller.signal.aborted)setError(error instanceof Error?error.message:"자소서 제안을 생성하지 못했어요.");
    }finally{
      request.current=null;
      if(!controller.signal.aborted)setBusy(false);
    }
  }

  function apply(){
    if(stale||!chosen.length||tooMany)return;
    setDraft(current=>{
      if(current!==draft)return current;
      const essays=[...current.essays];
      for(const {item,index} of chosen){
        if(index===-1)essays.push({question:item.question,text:item.text,usage:"후보"});
        else essays[index]={...essays[index],text:item.text};
      }
      return {...current,essays};
    });
    setReview(null);
    setMessage(`일화 ${chosen.length}개를 편집 화면에 반영했어요. 저장 전 미리보기에서 확인하세요.`);
  }

  return <div className="evidence-ai resume-writing essay-writing">
    <button type="button" className="draft-action" onClick={generate} disabled={!canGenerate||busy} aria-busy={busy}>
      <Sparkles size={14}/> {busy?"AI 자소서 생성 중…":"AI 자소서 문항·일화 생성"}
    </button>
    <small>{!draft.action.trim()&&!draft.result.trim()?"2단계에서 내가 한 행동이나 결과를 입력해 주세요.":
      !canGenerate?"자소서 문항은 경험당 최대 20개까지 추가할 수 있어요.":
      context.resume.length?"2단계 경험 내용과 3단계 이력서 초안을 OpenAI에 보내 문항과 일화를 제안해요.":
      "3단계 이력서 문구가 비어 있어 2단계 경험 내용만 OpenAI에 보내 제안해요."}</small>
    {busy&&<small role="status">경험에 맞는 문항과 일화를 작성하고 있어요.</small>}
    {error&&<p role="alert" className="resume-writing-error">{error}</p>}
    {message&&<p role="status">{message}</p>}
    {review&&<div className="evidence-ai-changes" role="group" aria-label="AI 자소서 제안">
      <strong>AI 자소서 제안</strong>
      <small role="status">{stale?"입력 내용이나 자소서 문항이 바뀌었어요. 새로 생성해 주세요.":
        tooMany?"문항이 20개를 넘어요. 일부 제안의 선택을 해제해 주세요.":"적용할 문항과 일화를 고르세요."}</small>
      {review.items.map(item=>{
        const destination=essayDestination(draft,item.question);
        return <div className="resume-writing-proposal" key={item.question}>
          <label>
            <input type="checkbox" disabled={stale||destination===null||(destination===-1&&remaining===0)}
              checked={selected.includes(item.question)} onChange={event=>{
                const checked=event.currentTarget.checked;
                setSelected(previous=>checked?[...previous,item.question]:previous.filter(question=>question!==item.question));
              }}/>
            <strong>{item.question}</strong>
          </label>
          <small>{destination===null?"이미 일화가 있는 문항":destination===-1?"새 문항":"기존 빈 일화 채우기"}</small>
          <p className="pre">{item.text}</p>
          <details><summary>참고한 입력</summary>
            <ul>{item.grounds.map((ground,index)=><li key={index}><strong>{resumeSources[ground.field]}</strong> · {ground.excerpt}</li>)}</ul>
          </details>
          {item.review&&<small>{item.review}</small>}
        </div>;
      })}
      <div className="evidence-ai-actions">
        <button type="button" className="quiet" onClick={()=>setReview(null)}>닫기</button>
        <button type="button" className="primary" disabled={!chosen.length||stale||tooMany} onClick={apply}>선택한 문항·일화 적용</button>
      </div>
    </div>}
  </div>;
}
