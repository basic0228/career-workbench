"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowRight,FileUp,MessageCircle,Sparkles,Trash2} from "lucide-react";
import {
  intakeAccept,intakeAnalysis,intakeBinaryTypes,intakeBytes,intakeExtension,intakeFileCount,
  intakeRefinement,makeIntakeDraft,type IntakeCandidate,type IntakeTechnology,type IntakeTurn,
} from "../data/experience-intake";
import type {Experience} from "../data/model";
import "./experience-intake.css";

const endpoint="/api/experience-intake";
const defaultQuestion="이 작업에서 직접 담당한 범위나 근거로 추가할 내용을 알려주세요.";
type CandidateState={
  candidate:IntakeCandidate; turns:Array<IntakeTurn&{reply:string}>;
  checked:IntakeTechnology[]; saved:boolean;
};
type IntakeProps={
  items:Experience[];ready:boolean;active:boolean;
  onApply:(draft:Experience,files:File[],onSaved:()=>void)=>void;
};

async function send(body:BodyInit,signal:AbortSignal,json=false){
  const headers=new Headers();
  if(json)headers.set("Content-Type","application/json");
  const response=await fetch(endpoint,{method:"POST",body,signal,headers});
  const result=await response.json() as unknown;
  if(!response.ok)throw Error((result as {error?:string})?.error??"요청을 완료하지 못했어요.");
  return result;
}

export default function ExperienceIntake({items,ready,active,onApply}:IntakeProps){
  const [availability,setAvailability]=useState<boolean|null>(null);
  const [files,setFiles]=useState<File[]>([]);
  const [summary,setSummary]=useState("");
  const [candidates,setCandidates]=useState<CandidateState[]|null>(null);
  const [selected,setSelected]=useState(0);
  const [target,setTarget]=useState("");
  const [attach,setAttach]=useState(false);
  const [answer,setAnswer]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState("");
  const task=useRef<AbortController|null>(null);
  useEffect(()=>()=>task.current?.abort(),[]);
  useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();
    fetch(endpoint,{cache:"no-store",signal:controller.signal})
      .then(async response=>response.ok&&((await response.json()) as {available?:boolean}).available===true)
      .then(value=>{if(!controller.signal.aborted)setAvailability(value);})
      .catch(()=>{if(!controller.signal.aborted)setAvailability(false);});
    return ()=>controller.abort();
  },[active]);

  const current=candidates?.[selected];
  const candidate=current?.candidate;
  const targetItem=items.find(item=>item.id===target);
  const projectMatch=items.filter(item=>candidate?.project&&[item.project,item.group].some(name=>name.toLowerCase()===candidate.project.toLowerCase()));
  const sourceFiles=candidate?[...new Set(candidate.sources.map(source=>source.file))].map(index=>files[index]).filter(Boolean):[];
  const usedBytes=files.reduce((sum,file)=>sum+file.size,0);
  const canAnalyze=availability===true;

  function selectFiles(newFiles:File[]){
    if(candidates||task.current)return;
    const selectedFiles=newFiles.filter(file=>!files.some(existing=>existing.name===file.name&&existing.size===file.size&&existing.lastModified===file.lastModified));
    if(selectedFiles.some(file=>!file.size||file.name.length>200||!intakeAccept.split(",").includes("."+intakeExtension(file.name)))){
      setError("지원 형식을 확인해 주세요. 구형 XLS·HWP 파일은 XLSX 또는 PDF로 내보낸 뒤 올릴 수 있어요.");
      return;
    }
    if(files.length+selectedFiles.length>intakeFileCount||usedBytes+selectedFiles.reduce((sum,file)=>sum+file.size,0)>intakeBytes){
      setError("파일은 최대 5개, 합계 8MB까지 올릴 수 있어요.");
      return;
    }
    setFiles([...files,...selectedFiles]);
    setError("");
  }

  async function run(label:string,work:(signal:AbortSignal)=>Promise<void>){
    if(task.current)return;
    const controller=new AbortController();
    task.current=controller;setBusy(label);setError("");
    try{await work(controller.signal);}
    catch(error){if(!controller.signal.aborted)setError(error instanceof Error?error.message:"요청을 완료하지 못했어요.");}
    finally{if(task.current===controller){task.current=null;setBusy("");}}
  }

  async function analyze(){
    if(!files.length||!canAnalyze)return;
    await run("자료를 분석하는 중…",async signal=>{
      const form=new FormData();
      const metadata:Array<{name:string;truncated:boolean}>=[];
      for(const file of files){
        if(intakeBinaryTypes[intakeExtension(file.name)]){
          form.append("file",file);
          metadata.push({name:file.name,truncated:false});
          continue;
        }
        let extracted;
        try{extracted=await (await import("./intake-office")).extractIntakeText(file);}
        catch(error){throw Error(file.name+" · "+(error instanceof Error?error.message:"파일을 읽을 수 없어요."));}
        if(!extracted.text)throw Error(file.name+"에서 텍스트를 읽을 수 없어요. PDF로 내보내 다시 올려 주세요.");
        form.append("file",extracted.text);
        metadata.push({name:file.name,truncated:extracted.truncated});
      }
      form.append("metadata",JSON.stringify(metadata));
      const result=intakeAnalysis.parse(await send(form,signal));
      const clipped=metadata.filter(file=>file.truncated).map(file=>file.name);
      setSummary([result.message,clipped.length?"일부만 분석한 자료: "+clipped.join(", "):""].filter(Boolean).join("\n"));
      setCandidates(result.candidates.map(candidate=>({candidate,turns:[],checked:[],saved:false})));
      setSelected(0);setTarget("");setAttach(false);setAnswer("");
    });
  }

  function update(index:number,mutate:(state:CandidateState)=>CandidateState){
    setCandidates(previous=>previous?.map((state,i)=>i===index?mutate(state):state)??null);
  }

  async function refine(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!current||!answer.trim()||current.turns.length>=8||!canAnalyze)return;
    const turn={question:current.candidate.question||defaultQuestion,answer:answer.trim()};
    await run("답변을 반영하는 중…",async signal=>{
      const result=intakeRefinement.parse(await send(JSON.stringify({
        candidate:current.candidate,turns:[...current.turns,turn],
      }),signal,true));
      update(selected,state=>({
        ...state,candidate:{...result.candidate,sources:state.candidate.sources},
        checked:state.checked.filter(tech=>result.candidate.tech.includes(tech)),
        turns:[...state.turns,{...turn,reply:result.message}],
      }));
      setAnswer("");
    });
  }

  function reviewDraft(){
    if(!current||!candidate||!ready||current.saved)return;
    const draft=makeIntakeDraft(candidate,files.map(file=>file.name),current.checked,targetItem);
    if(attach&&draft.refs.length+sourceFiles.length>20){setError("기존 근거와 첨부를 합쳐 20개까지 연결할 수 있어요.");return;}
    onApply(draft,attach?sourceFiles:[],()=>update(selected,state=>({...state,saved:true})));
  }

  return <section className="intake" aria-labelledby="intake-title">
    <div className="section-head"><div><h1 id="intake-title">자료로 경험 정리</h1>
      <p>주간보고, 요구사항 추적표, 화면설계서, 일정표에서 경험 후보를 찾아요.</p></div>
    </div>
    <div className="intake-grid">
      <section className="panel intake-panel">
        <h2>분석할 자료</h2>
        {!candidates&&<label className="intake-picker"><FileUp size={20}/><span>파일 선택</span>
          <input type="file" aria-label="분석할 파일" accept={intakeAccept} multiple disabled={!!busy}
            onChange={event=>{selectFiles(Array.from(event.target.files??[]));event.target.value="";}}/>
        </label>}
        <p className="intake-muted">XLSX, DOCX, PPTX, PDF, 이미지, 텍스트 · 최대 5개, 합계 8MB</p>
        <ul className="intake-files">{files.map((file,index)=><li key={index}>
          <span>{file.name}<small>{Math.ceil(file.size/1024)} KB</small></span>
          {!candidates&&<button className="icon" type="button" aria-label={file.name+" 제거"} disabled={!!busy}
            onClick={()=>{setFiles(previous=>previous.filter((_,i)=>i!==index));setError("");}}><Trash2 size={15}/></button>}
        </li>)}</ul>
        {availability===false&&<p className="intake-muted" role="status">관리자가 OpenAI 분석을 연결한 뒤 사용할 수 있어요.</p>}
        {!candidates&&<>
          <p className="intake-muted">분석을 누르면 PDF·이미지 원본 또는 문서에서 추출한 텍스트가 OpenAI에 전송됩니다.</p>
          <button type="button" className="primary" disabled={!files.length||!canAnalyze||!!busy} onClick={()=>void analyze()}>
            <Sparkles size={16}/> OpenAI로 분석
          </button>
        </>}
        {candidates&&<><h2 className="intake-candidate-heading">경험 후보 {candidates.length}개</h2>
          <div className="intake-candidate-list">{candidates.map((state,index)=><button key={index} type="button"
            className={selected===index?"active":""} aria-pressed={selected===index} disabled={!!busy} onClick={()=>{
              setSelected(index);setTarget("");setAttach(false);setAnswer("");setError("");
            }}>
              <strong>{state.candidate.title}</strong><small>{state.saved?"저장됨":state.candidate.project||"프로젝트 확인 필요"}</small>
          </button>)}</div>
          <button type="button" className="quiet" disabled={!!busy} onClick={()=>{
            setCandidates(null);setSummary("");setFiles([]);setError("");setAnswer("");
          }}>새 자료 분석</button>
        </>}
      </section>
      <section className="panel intake-panel intake-work">
        {busy&&<p className="intake-status" role="status">{busy}</p>}
        {error&&<p className="alert" role="alert">{error}</p>}
        {summary&&<p className="intake-summary">{summary}</p>}
        {!current||!candidate?<div className="intake-empty"><MessageCircle size={23}/><p>{candidates?"이 자료에서 경험 후보를 찾지 못했어요.":"파일을 분석하면 경험 후보와 확인할 질문이 여기에 나타나요."}</p></div>:<>
          <div className="intake-title"><h2>{candidate.title}</h2><p>{[candidate.project,candidate.period].filter(Boolean).join(" · ")}</p></div>
          <dl className="intake-fields">
            {([["핵심 역량",candidate.skills],["배경",candidate.background],["요구사항",candidate.requirements],["문제",candidate.problem],
              ["본인 행동",candidate.action],["결과",candidate.result],["이력서 초안",candidate.resume],["확인 필요",candidate.improve]] as const)
              .filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          <h3>찾은 근거</h3>
          <ul className="intake-sources">{candidate.sources.map((source,index)=><li key={index}>
            <strong>{files[source.file]?.name}</strong>{source.position&&<small>{source.position}</small>}
            {source.excerpt&&<p>{source.excerpt}</p>}
          </li>)}</ul>
          {candidate.tech.length>0&&<fieldset className="tech-field"><legend>내가 실제 사용한 기술 선택</legend>
            <div className="tech-options">{candidate.tech.map(tech=><label key={tech}><input type="checkbox" checked={current.checked.includes(tech)}
              disabled={!!busy||current.saved} onChange={event=>{
                const checked=event.target.checked;
                update(selected,state=>({...state,checked:checked?[...state.checked,tech]:state.checked.filter(item=>item!==tech)}));
              }}/>{tech}</label>)}</div></fieldset>}
          <section className="intake-conversation" aria-label="AI와 경험 보강">
            <h3><MessageCircle size={16}/> 확인 질문</h3>
            {current.turns.map((turn,index)=><div className="intake-turn" key={index}>
              <p>{turn.question}</p><p className="intake-answer">{turn.answer}</p>{turn.reply&&<p className="intake-muted">{turn.reply}</p>}
            </div>)}
            {!current.saved&&current.turns.length<8&&<form onSubmit={refine}>
              <p>{candidate.question||defaultQuestion}</p>
              <label className="field"><span>내 답변</span><textarea rows={3} maxLength={1800} required value={answer}
                placeholder="예: 설계는 팀에서 했고, 저는 재처리 API 구현과 통합 테스트를 맡았어요."
                disabled={!!busy} onChange={event=>setAnswer(event.target.value)}/></label>
              <button type="submit" className="outline" disabled={!answer.trim()||!canAnalyze||!!busy}>답변 반영</button>
            </form>}
          </section>
          <section className="intake-destination">
            <h3>경험에 반영</h3>
            {current.saved?<p role="status">이 후보를 저장했어요.</p>:<>
              <label className="field"><span>저장할 경험</span><select value={target} disabled={!!busy} onChange={event=>setTarget(event.target.value)}>
                <option value="">새 경험으로 추가</option>
                {projectMatch.length>0&&<optgroup label="같은 프로젝트">{projectMatch.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>}
                <optgroup label="기존 경험">{items.filter(item=>!projectMatch.includes(item)).map(item=><option key={item.id} value={item.id}>{item.project} · {item.title}</option>)}</optgroup>
              </select></label>
              {targetItem&&<p className="intake-muted">기존 항목에 내용을 덧붙이고 검증 상태를 ‘확인 필요’로 표시해요.</p>}
              <label className="intake-check"><input type="checkbox" checked={attach} disabled={!!busy} onChange={event=>setAttach(event.target.checked)}/>
                저장할 때 근거 원본 파일도 연결 ({sourceFiles.length}개)</label>
              <button type="button" className="primary" disabled={!ready||!!busy} onClick={reviewDraft}>편집에서 검토 <ArrowRight size={16}/></button>
            </>}
          </section>
        </>}
      </section>
    </div>
  </section>;
}
