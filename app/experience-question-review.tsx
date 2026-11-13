"use client";

import {useEffect,useRef,useState} from "react";
import {ArrowLeft,Check,ClipboardList,Sparkles,X} from "lucide-react";
import {z} from "zod";
import {experience,type Experience} from "../data/model";
import {emptyQuestionAnswers,hasQuestionAnswers,questionAnswers,questionReviewCards,questionReviewPreview,questionReviewSourceKey,type QuestionAnswers,type QuestionPreview} from "../data/experience-question-review";
import "./experience-question-review.css";

const savedDraft=z.object({sourceKey:z.string(),answers:questionAnswers});
const previewResponse=questionReviewPreview.extend({sourceKey:z.string(),revision:z.number().int().nonnegative()});
const responseError=(value:unknown,fallback:string)=>{const parsed=z.object({error:z.string()}).safeParse(value);return parsed.success?parsed.data.error:fallback;};
const fieldNames:Record<string,string>={background:"배경",requirements:"고객 요구사항",problem:"문제",action:"기존 행동",result:"기존 성과 및 결과",...Object.fromEntries(questionReviewCards.map(card=>[card.key,card.title]))};

export default function ExperienceQuestionReview({item,accountKey,onClose,onSaved}:{
  item:Experience;accountKey:string;onClose:()=>void;onSaved:(item:Experience)=>void;
}){
  const sourceKey=questionReviewSourceKey(item);
  const storageKey=`career-workbench:question-review:${accountKey}:${item.id}`;
  const [initial]=useState(()=>{
    try{
      const stored=typeof window!=="undefined"?savedDraft.safeParse(JSON.parse(sessionStorage.getItem(storageKey)??"null")):null;
      if(stored?.success)return {answers:stored.data.answers,recovered:true,stale:stored.data.sourceKey!==sourceKey};
    }catch{}
    return {answers:item.questionReview?.answers??emptyQuestionAnswers(),recovered:false,stale:false};
  });
  const [answers,setAnswers]=useState<QuestionAnswers>(initial.answers);
  const [preview,setPreview]=useState<QuestionPreview|null>(null);
  const [apply,setApply]=useState({action:true,result:true});
  const [consent,setConsent]=useState(false);
  const [generating,setGenerating]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [storageFailed,setStorageFailed]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const request=useRef<AbortController|null>(null);
  const savingRef=useRef(false);
  const answerCount=questionReviewCards.filter(card=>answers[card.key].trim()).length;
  const showingPreview=preview!==null;
  const answersChanged=JSON.stringify(answers)!==JSON.stringify(item.questionReview?.answers??emptyQuestionAnswers());

  useEffect(()=>{
    dialog.current?.showModal();
    return ()=>{const active=request.current;request.current=null;active?.abort();};
  },[]);
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{
      if(!preview&&!saving&&!storageFailed&&!answersChanged)return;
      event.preventDefault();event.returnValue="";
    };
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[preview,saving,storageFailed,answersChanged]);
  useEffect(()=>{
    if(showingPreview){dialog.current?.scrollTo(0,0);dialog.current?.querySelector<HTMLHeadingElement>("#question-preview-title")?.focus();}
  },[showingPreview]);

  function rememberAnswers(value:QuestionAnswers){
    try{sessionStorage.setItem(storageKey,JSON.stringify({sourceKey,answers:value}));setStorageFailed(false);}
    catch{setStorageFailed(true);}
  }

  function close(){
    if(savingRef.current)return;
    if((preview||storageFailed)&&!window.confirm(storageFailed?"답변을 임시저장하지 못했어요. 작성한 내용을 복사한 뒤 닫아 주세요. 닫을까요?":"답변은 이 탭에 임시저장됩니다. 미리보기 문구는 다시 생성해야 해요. 닫을까요?"))return;
    request.current?.abort();dialog.current?.close();onClose();
  }
  function changeAnswer(key:keyof QuestionAnswers,value:string){
    request.current?.abort();request.current=null;setGenerating(false);
    const next={...answers,[key]:value};
    rememberAnswers(next);setAnswers(next);setPreview(null);setConsent(false);setError("");
  }
  async function generate(){
    if(request.current||savingRef.current||!consent||!hasQuestionAnswers(answers))return;
    const controller=new AbortController();request.current=controller;
    rememberAnswers(answers);
    setGenerating(true);setError("");
    try{
      const response=await fetch("/api/experience-question-review",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({id:item.id,revision:item.revision,sourceKey,answers,consentToOpenAI:true}),
      });
      const value=await response.json();
      if(!response.ok)throw Error(responseError(value,"미리보기를 생성하지 못했어요."));
      const result=previewResponse.parse(value);
      if(result.sourceKey!==sourceKey||result.revision!==item.revision)throw Error("경험이 바뀌었어요. 답변을 보관한 뒤 새로고침하고 다시 열어 주세요.");
      if(controller.signal.aborted||request.current!==controller)return;
      setPreview(result);setApply({action:!!result.action.trim(),result:!!result.result.trim()});
    }catch(err){
      if(!controller.signal.aborted)setError(err instanceof z.ZodError?"AI 응답 형식을 확인하지 못했어요. 답변은 그대로 남아 있습니다.":err instanceof Error?err.message:"미리보기를 생성하지 못했어요. 답변은 그대로 남아 있습니다.");
    }finally{
      if(request.current===controller){request.current=null;setGenerating(false);setConsent(false);}
    }
  }
  async function save(){
    if(!preview||savingRef.current)return;
    const action=apply.action?preview.action:item.action;
    const result=apply.result?preview.result:item.result;
    if(((item.action.trim()&&!action.trim())||(item.result.trim()&&!result.trim()))&&!window.confirm("비어 있는 미리보기를 적용하면 기존 문구가 지워집니다. 그대로 저장할까요?"))return;
    savingRef.current=true;setSaving(true);setError("");
    try{
      const response=await fetch("/api/experiences",{method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:item.id,revision:preview.revision,sourceKey:preview.sourceKey,answers,action,result})});
      const value=await response.json();
      if(!response.ok)throw Error(responseError(value,"저장 결과를 확인하지 못했어요. 답변은 이 탭에 보관됩니다."));
      const updated=z.object({item:experience}).parse(value).item;
      if(updated.id!==item.id)throw Error("저장 결과의 경험이 일치하지 않아요. 새로고침 후 확인해 주세요.");
      try{sessionStorage.removeItem(storageKey);}catch{}
      dialog.current?.close();
      onSaved(updated);
    }catch(err){
      setError(err instanceof TypeError?"연결이 끊겨 저장 결과를 확인하지 못했어요. 새로고침 후 해당 경험을 다시 열어 확인해 주세요. 답변은 이 탭에 보관됩니다.":err instanceof Error?err.message:"저장 결과를 확인하지 못했어요. 새로고침 후 확인해 주세요.");
    }finally{savingRef.current=false;setSaving(false);}
  }

  return <dialog ref={dialog} className="question-review-dialog" aria-labelledby="question-review-title" aria-describedby="question-review-description"
    onCancel={event=>{event.preventDefault();close();}}>
    <header className="question-review-header">
      <div><div className="eyebrow">경험 질문 카드 · {preview?"2 / 2":"1 / 2"}</div><h2 id="question-review-title">{item.title}</h2><p>{item.group} · {item.project}</p></div>
      <button type="button" className="icon" aria-label="질문 카드 닫기" disabled={saving} onClick={close}><X size={22}/></button>
    </header>
    <div className="question-review-body">
      <p id="question-review-description" className="question-review-intro">{preview?"AI가 정리한 문구를 확인하고 고친 뒤 적용할 항목을 선택하세요. 저장 전에는 기존 경험이 바뀌지 않습니다.":"직접 한 행동과 실제로 달라진 점을 알려 주세요. 모르는 내용은 비워 두고, 확인된 사실만 적어 주세요."}</p>
      <details className="question-current-context"><summary>현재 경험 내용 확인</summary><dl>{[["background","배경"],["problem","문제"],["action","내가 한 행동"],["result","성과 및 결과"]].map(([key,label])=><div key={key}><dt>{label}</dt><dd>{item[key as "background"|"problem"|"action"|"result"]||"작성된 내용 없음"}</dd></div>)}</dl></details>
      {storageFailed&&<p className="alert" role="alert">이 브라우저에서는 답변을 임시저장하지 못했어요. 닫거나 새로고침하기 전에 답변을 복사해 주세요.</p>}
      {!preview?<>
        {initial.recovered&&<p className="question-draft-notice">{initial.stale?"이전에 작성한 답변을 복원했지만 경험 내용이 바뀌었습니다. 현재 내용과 맞는지 확인해 주세요.":"이 탭에서 작성하던 답변을 복원했어요."}</p>}
        <div className="question-progress"><strong>행동과 결과를 위한 6가지 질문</strong><span>{answerCount} / 6 답변</span></div>
        <div className="question-card-grid">{questionReviewCards.map((card,index)=><section className="question-answer-card" key={card.key}>
          <div className="question-card-number" aria-hidden="true">{String(index+1).padStart(2,"0")}</div>
          <label htmlFor={`review-answer-${card.key}`}><strong>{card.title}</strong><span>{card.prompt}</span></label>
          <textarea id={`review-answer-${card.key}`} rows={4} maxLength={2500} value={answers[card.key]} placeholder={card.placeholder}
            aria-describedby={`review-answer-${card.key}-count`} onChange={event=>changeAnswer(card.key,event.target.value)}/>
          <small id={`review-answer-${card.key}-count`}>{answers[card.key].length.toLocaleString()} / 2,500</small>
        </section>)}</div>
        <p className="question-draft-hint">답변은 이 탭에 임시저장됩니다. 작업실의 다른 기기에는 마지막 단계에서 저장한 답변만 표시됩니다.</p>
        <label className="question-ai-consent"><input type="checkbox" checked={consent} disabled={generating} onChange={event=>setConsent(event.target.checked)}/><span><strong>OpenAI로 보내 AI 문구를 생성하는 데 동의합니다.</strong><small>현재 경험의 제목·프로젝트·기간·배경·요구사항·문제·행동·결과와 위 질문 답변을 전송합니다. 첨부 파일, 링크 원문, 다른 경험은 전송하지 않습니다.</small></span></label>
        <div className="question-review-actions"><button type="button" className="outline" onClick={close}>닫기</button><button type="button" className="primary" disabled={!consent||!hasQuestionAnswers(answers)||generating} onClick={generate}><Sparkles size={16}/>{generating?"AI 분석 중…":"행동·결과 미리보기 생성"}</button></div>
        {generating&&<p role="status" className="question-draft-hint">답변을 정리하고 있어요. 답변을 수정하거나 닫으면 생성을 취소합니다.</p>}
      </>:<>
        <h3 id="question-preview-title" tabIndex={-1} className="question-preview-heading"><ClipboardList size={18}/> 저장 전 문구 미리보기</h3>
        {(["action","result"] as const).map(key=><section className="question-preview-card" key={key}>
          <h4>{key==="action"?"내가 한 행동":"성과 및 결과"}</h4>
          <div className="question-before"><small>현재 문구</small><p>{item[key]||"작성된 내용 없음"}</p></div>
          <label className="field" htmlFor={`question-preview-${key}`}><span>AI 제안 · 직접 수정 가능</span><textarea id={`question-preview-${key}`} rows={4} maxLength={12000} value={preview[key]} disabled={saving}
            placeholder="확인된 정보가 부족해 문구를 제안하지 못했어요. 답변을 보완하거나 기존 문구를 유지하세요."
            onChange={event=>setPreview(previous=>previous?{...previous,[key]:event.target.value}:previous)}/></label>
          <label className="question-apply"><input type="checkbox" checked={apply[key]} disabled={saving} onChange={event=>setApply(previous=>({...previous,[key]:event.target.checked}))}/> 이 문구 적용{!apply[key]&&<small>기존 문구 유지</small>}</label>
        </section>)}
        {!!preview.gaps.length&&<section className="question-gaps"><h4>추가 확인이 필요한 내용</h4><ul>{preview.gaps.map((gap,index)=><li key={index}>{gap}</li>)}</ul><p>확인되지 않은 내용은 성과로 단정하지 않습니다.</p></section>}
        {!!preview.grounds.length&&<details className="question-current-context"><summary>AI가 참고한 답변·기존 내용</summary><ul className="question-grounds">{preview.grounds.map((ground,index)=><li key={index}><strong>{ground.target==="action"?"행동":"성과 및 결과"} · {fieldNames[ground.field]}</strong><p>{ground.excerpt}</p></li>)}</ul></details>}
        <p className="question-draft-hint">저장하면 질문 답변과 선택한 행동·결과 문구만 반영됩니다. 기존 검증 상태, 이력서·자소서 문구와 근거 자료는 유지됩니다.</p>
        <div className="question-review-actions"><button type="button" className="outline" disabled={saving} onClick={()=>{setPreview(null);setConsent(false);setError("");}}><ArrowLeft size={16}/> 답변 수정</button><button type="button" className="primary" disabled={saving} onClick={save}><Check size={16}/>{saving?"저장 중…":"질문 답변과 문구 저장"}</button></div>
      </>}
      {error&&<p className="alert question-review-error" role="alert">{error}</p>}
    </div>
  </dialog>;
}
