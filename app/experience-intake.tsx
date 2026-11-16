"use client";

import {useNotify} from "./notifications";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowRight,FileUp,MessageCircle,Sparkles,Trash2} from "lucide-react";
import {
  intakeAccept,intakeAnalysis,intakeBatches,intakeBytes,intakeExtension,intakeTotalBytes,intakeTotalFileCount,
  mergeIntakeExperience,sameIntakeExperience,
  intakeRefinement,makeIntakeDraft,type IntakeCandidate,type IntakeTechnology,type IntakeTurn,
} from "../data/experience-intake";
import EvidenceFiles, {fileUrl,uploadEvidenceFile} from "./evidence-files";
import {prepareIntakeFiles} from "./intake-files";
import {projectCatalog,type ProjectTechnology} from "../data/project-technologies";
import {experience,type Experience} from "../data/model";
import "./experience-intake.css";

const endpoint="/api/experience-intake";
const defaultQuestion="이 작업에서 직접 담당한 범위나 근거로 추가할 내용을 알려주세요.";
type CandidateState={
  candidate:IntakeCandidate; turns:Array<IntakeTurn&{reply:string}>;
  checked:IntakeTechnology[]; saved:boolean;
};
type AnalysisFailure={indices:number[];reason:string};
type BatchRow={index:number;projectChoice:string;projectSearch:string;draft:Experience;target:string;error:string};
const titleKey=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
type IntakeProps={
  items:Experience[];ready:boolean;active:boolean;
  projectTechnologies:ProjectTechnology[];
  onBatchSaved:(item:Experience)=>void;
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

export default function ExperienceIntake({items,ready,active,onApply,onBatchSaved,projectTechnologies}:IntakeProps){
  const notify=useNotify();
  const [availability,setAvailability]=useState<boolean|null>(null);
  const [files,setFiles]=useState<File[]>([]);
  const references=useRef(new WeakMap<File,{label:string;url:string}>());
  const [showLink,setShowLink]=useState(false);
  const [link,setLink]=useState({title:"",url:"",content:""});
  const [summary,setSummary]=useState("");
  const [failedAnalysis,setFailedAnalysis]=useState<AnalysisFailure[]>([]);
  const [candidates,setCandidates]=useState<CandidateState[]|null>(null);
  const [picked,setPicked]=useState<number[]>([]);
  const [batch,setBatch]=useState<BatchRow[]|null>(null);
  const [batchAttach,setBatchAttach]=useState(true);
  const [selected,setSelected]=useState(0);
  const [target,setTarget]=useState("");
  const [singleProject,setSingleProject]=useState("");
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
  const eligible=candidates?.flatMap((item,index)=>item.saved?[]:[index])??[];
  const batchRows=batch??[];
  const catalog=projectCatalog(items,projectTechnologies);
  const canAnalyze=availability===true;

  function selectFiles(newFiles:File[]){
    if(candidates)return;
    const selectedFiles=[...files];
    const skipped:string[]=[];
    let bytes=usedBytes;
    for(const file of newFiles){
      if(selectedFiles.some(existing=>existing.name===file.name&&existing.size===file.size&&existing.lastModified===file.lastModified))continue;
      const extension=intakeExtension(file.name);
      const reason=!file.size?"빈 파일":
        !intakeAccept.split(",").includes("."+extension)?(extension==="hwp"?"PDF로 변환해 주세요":"지원하지 않는 형식"):
        file.size>intakeBytes?"파일당 8MB 초과":
        selectedFiles.length>=intakeTotalFileCount?"30개 한도 초과":
        bytes+file.size>intakeTotalBytes?"합계 64MB 초과":"";
      if(reason){skipped.push(file.name+" ("+reason+")");continue;}
      if(file.name.length>200){
        const shortFile=new File([file],file.name.slice(0,199-extension.length)+"."+extension,{type:file.type,lastModified:file.lastModified});
        const ref=references.current.get(file);
        if(ref)references.current.set(shortFile,ref);
        selectedFiles.push(shortFile);
      }else selectedFiles.push(file);
      bytes+=file.size;
    }
    setFiles(selectedFiles);
    setError(skipped.length?"추가하지 못한 자료 · "+skipped.join(", "):"");
  }

  async function run(label:string,work:(signal:AbortSignal)=>Promise<void>){
    if(task.current)return;
    const controller=new AbortController();
    task.current=controller;setBusy(label);setError("");
    try{await work(controller.signal);}
    catch(error){if(!controller.signal.aborted)setError(error instanceof Error?error.message:"요청을 완료하지 못했어요.");}
    finally{if(task.current===controller){task.current=null;setBusy("");}}
  }

  function selectStored(ref:{label:string;url:string}){
    if(files.length>=intakeTotalFileCount)return false;
    void run("보관함 파일을 불러오는 중…",async signal=>{
      const response=await fetch(ref.url,{signal,cache:"no-store"});
      if(!response.ok)throw Error("보관함 파일을 읽을 수 없어요.");
      const size=Number(response.headers.get("content-length"));
      if(size>intakeBytes)throw Error("분석할 파일 하나는 8MB까지 사용할 수 있어요.");
      if(usedBytes+size>intakeTotalBytes)throw Error("분석 자료는 합계 64MB까지 사용할 수 있어요.");
      const blob=await response.blob();
      if(signal.aborted)return;
      const file=new File([blob],ref.label,{type:blob.type});
      references.current.set(file,ref);
      selectFiles([file]);
    });
    return true;
  }

  function addLink(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const label=link.title.trim(),content=link.content.trim();
    let url:URL;
    try{url=new URL(link.url.trim());}catch{setError("링크 주소를 확인해 주세요.");return;}
    if(!["https:","http:"].includes(url.protocol)||url.username||url.password||url.href.length>2048){
      setError("사용할 수 있는 HTTP 또는 HTTPS 링크를 입력해 주세요.");return;
    }
    if(!label||!content){setError("자료 이름과 분석할 본문을 입력해 주세요.");return;}
    if(files.some(file=>references.current.get(file)?.url===url.href)){setError("이미 추가한 링크예요.");return;}
    const file=new File([content],label.replace(/[\u0000-\u001f\u007f/\\]/g,"-")+".txt",{type:"text/plain"});
    if(files.length>=intakeTotalFileCount||usedBytes+file.size>intakeTotalBytes){setError("분석 자료는 최대 30개, 합계 64MB까지 사용할 수 있어요.");return;}
    references.current.set(file,{label,url:url.href});
    selectFiles([file]);setLink({title:"",url:"",content:""});setShowLink(false);
  }

  async function analyze(retry=false){
    if(!files.length||!canAnalyze)return;
    const batches=retry?failedAnalysis.map(entry=>entry.indices):intakeBatches(files);
    await run("자료를 분석하는 중…",async signal=>{
      const failures:AnalysisFailure[]=[];
      const notes:string[]=[];
      const collected=retry?[...(candidates??[])]:[];
      let successful=0;
      for(const [index,indices] of batches.entries()){
        if(signal.aborted)return;
        setBusy(`자료를 분석하는 중… ${index+1}/${batches.length}묶음`);
        const form=new FormData();
        const metadata:Array<{name:string;truncated:boolean}>=[];
        const readable:number[]=[];
        for(const fileIndex of indices){
          try{
            const prepared=await prepareIntakeFiles([files[fileIndex]]);
            const source=prepared.form.get("file");
            if(source===null)throw Error("분석할 내용을 읽지 못했어요.");
            form.append("file",source);
            metadata.push(prepared.metadata[0]);
            readable.push(fileIndex);
          }catch(error){
            failures.push({indices:[fileIndex],reason:error instanceof Error?error.message:"파일을 읽지 못했어요."});
          }
          if(signal.aborted)return;
        }
        if(!readable.length)continue;
        form.append("metadata",JSON.stringify(metadata));
        try{
          const result=intakeAnalysis.parse(await send(form,signal));
          if(result.candidates.some(candidate=>candidate.sources.some(source=>source.file>=readable.length)))
            throw Error("후보의 근거 자료 번호를 확인할 수 없어요.");
          const clipped=metadata.filter(file=>file.truncated).map(file=>file.name);
          if(result.message)notes.push(result.message);
          if(clipped.length)notes.push("일부만 분석한 자료: "+clipped.join(", "));
          for(const candidate of result.candidates){
            const mapped={...candidate,sources:candidate.sources.map(source=>({...source,file:readable[source.file]}))};
            const match=collected.findIndex(entry=>!entry.saved&&!entry.turns.length&&sameIntakeExperience(entry.candidate,mapped));
            if(match===-1)collected.push({candidate:mapped,turns:[],checked:[],saved:false});
            else collected[match]={...collected[match],candidate:mergeIntakeExperience(collected[match].candidate,mapped)};
          }
          successful++;
        }catch(error){
          if(signal.aborted)return;
          failures.push({indices:readable,reason:error instanceof Error?error.message:"분석하지 못했어요."});
        }
      }
      if(signal.aborted)return;
      setFailedAnalysis(failures);
      setSummary([...new Set([...(retry&&summary?[summary]:[]),...notes])].join("\n"));
      if(successful&&collected.length)notify(`경험 후보 ${collected.length}개를 모았어요.`);
      if(!retry){setPicked([]);setBatch(null);setSelected(0);setTarget("");setSingleProject("");setAttach(false);setAnswer("");}
      setCandidates(collected);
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
        candidate:{...current.candidate,sources:current.candidate.sources.slice(0,8)},turns:[...current.turns,turn],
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
    const project=targetItem?undefined:catalog.get(singleProject);
    if(project){draft.project=project.project;draft.group=project.group;}
    const refs=new Map(draft.refs.map(ref=>[ref.url,ref]));
    const newFiles:File[]=[];
    if(attach)for(const file of sourceFiles){
      const ref=references.current.get(file);
      if(ref){if(!refs.has(ref.url))refs.set(ref.url,ref);}
      else newFiles.push(file);
    }
    if(refs.size+newFiles.length>20){setError("기존 근거와 첨부를 합쳐 20개까지 연결할 수 있어요.");return;}
    onApply({...draft,refs:[...refs.values()]},newFiles,()=>update(selected,state=>({...state,saved:true})));
  }

  function prepareBatch(){
    if(!candidates)return;
    setBatch(eligible.filter(index=>picked.includes(index)).map(index=>{
      const state=candidates[index];
      const draft=makeIntakeDraft(state.candidate,files.map(file=>file.name),state.checked);
      const matches=[...catalog].filter(([,entry])=>entry.project===draft.project);
      const existing=matches.length===1?matches[0]:undefined;
      if(existing)draft.group=existing[1].group;
      return {index,draft,projectChoice:existing?.[0]??"",projectSearch:"",target:"",error:""};
    }));
    setError("");
  }

  function changeRow(index:number,patch:Partial<BatchRow>){
    setBatch(previous=>previous?.map(row=>row.index===index?{...row,...patch}:row)??null);
  }

  async function saveBatch(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!candidates||!batch?.length||!ready)return;
    const targets=batch.map(row=>row.target).filter(Boolean);
    if(new Set(targets).size!==targets.length){setError("같은 기존 경험은 한 번에 하나의 후보만 반영할 수 있어요.");return;}
    await run("선택한 경험을 저장하는 중…",async signal=>{
      let saved=0;
      for(const row of batch){
        if(signal.aborted)return;
        try{
          const state=candidates[row.index];
          const existing=items.find(item=>item.id===row.target);
          if(row.target&&!existing)throw Error("반영할 기존 경험을 다시 선택해 주세요.");
          const draft=existing?makeIntakeDraft(state.candidate,files.map(file=>file.name),state.checked,existing):row.draft;
          const parsed=experience.safeParse(draft);
          if(!parsed.success)throw Error("제목, 프로젝트 또는 입력 길이를 확인해 주세요.");
          const value=parsed.data;
          if(batchAttach){
            const refs=new Map(value.refs.map(ref=>[ref.url,ref]));
            const sources=[...new Set(state.candidate.sources.map(source=>files[source.file]).filter(Boolean))];
            const pending=sources.filter(file=>!references.current.has(file));
            for(const file of sources){
              const ref=references.current.get(file);
              if(ref&&!refs.has(ref.url))refs.set(ref.url,ref);
            }
            if(refs.size+pending.length>20)throw Error("근거는 경험당 최대 20개까지 연결할 수 있어요.");
            for(const file of pending){
              const uploaded=await uploadEvidenceFile(file,signal);
              const ref={label:uploaded.name,url:fileUrl(uploaded.id)};
              references.current.set(file,ref);
              refs.set(ref.url,ref);
            }
            value.refs=[...refs.values()];
          }
          const response=await fetch("/api/experiences",{
            method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(value),signal,
          }).catch(()=>null);
          let committed=response?.ok?experience.parse(await response.json()):null;
          if(!committed){
            const error=await response?.json().catch(()=>null) as {error?:string}|null|undefined;
            const latest=await fetch("/api/experiences",{signal,cache:"no-store"}).then(result=>result.ok?result.json():[]).catch(()=>[]) as Experience[];
            const match=latest.find(item=>item.id===value.id&&item.revision===value.revision+1);
            if(match&&JSON.stringify({...match,updated:value.updated,revision:value.revision})===JSON.stringify(value))committed=match;
            if(!committed)throw Error(error?.error??"저장하지 못했어요. 다시 시도해 주세요.");
          }
          onBatchSaved(committed);
          update(row.index,state=>({...state,saved:true}));
          setPicked(previous=>previous.filter(index=>index!==row.index));
          setBatch(previous=>previous?.filter(item=>item.index!==row.index)??null);
          saved++;
        }catch(error){
          if(signal.aborted)return;
          changeRow(row.index,{error:error instanceof Error?error.message:"저장하지 못했어요."});
        }
      }
      if(saved)notify(`경험 ${saved}개를 저장했어요.`);
      if(saved===batch.length)setBatch(null);
    });
  }

  return <section className="intake" aria-labelledby="intake-title">
    <div className="section-head"><div><h1 id="intake-title">경험 후보 찾기</h1>
      <p>주간보고, 요구사항 추적표, 화면설계서, 일정표에서 경험 후보를 찾아요.</p></div>
    </div>
    <div className="intake-grid">
      <section className="panel intake-panel">
        <h2>분석할 자료</h2>
        {!candidates&&<label className="intake-picker"><FileUp size={20}/><span>파일 선택</span>
          <input type="file" aria-label="분석할 파일" accept={intakeAccept} multiple disabled={!!busy}
            onChange={event=>{selectFiles(Array.from(event.target.files??[]));event.target.value="";}}/>
        </label>}
        {!candidates&&<>
          <EvidenceFiles selectionOnly disabled={!!busy} full={files.length>=intakeTotalFileCount}
            linked={files.flatMap(file=>references.current.get(file)?.url??[])}
            onAttach={selectStored} onAddLink={()=>setShowLink(previous=>!previous)}/>
          {showLink&&<form onSubmit={addLink}>
            <p className="intake-muted">링크에서 분석할 본문을 복사해 붙여넣으세요. 링크는 근거로 연결할 수 있어요.</p>
            <label className="field"><span>자료 이름</span><input required maxLength={180} value={link.title}
              onChange={event=>setLink({...link,title:event.target.value})}/></label>
            <label className="field"><span>링크 주소</span><input required type="url" maxLength={2048} value={link.url}
              onChange={event=>setLink({...link,url:event.target.value})}/></label>
            <label className="field"><span>분석할 본문</span><textarea required rows={5} maxLength={100000} value={link.content}
              onChange={event=>setLink({...link,content:event.target.value})}/></label>
            <button type="submit" className="outline" disabled={!!busy}>분석 자료에 추가</button>
          </form>}
        </>}
        <p className="intake-muted">XLS·XLSX, DOCX, PPTX, PDF, 이미지, 텍스트 · 최대 30개, 합계 64MB · 파일당 8MB</p>
        <ul className="intake-files">{files.map((file,index)=><li key={index}>
          <span>{file.name}<small>{Math.ceil(file.size/1024)} KB</small></span>
          {!candidates&&<button className="icon" type="button" aria-label={file.name+" 제거"} disabled={!!busy}
            onClick={()=>{setFiles(previous=>previous.filter((_,i)=>i!==index));setError("");}}><Trash2 size={15}/></button>}
        </li>)}</ul>
        {availability===false&&<p className="intake-muted" role="status">관리자가 OpenAI 분석을 연결한 뒤 사용할 수 있어요.</p>}
        {!candidates&&<>
          <p className="intake-muted">PDF·이미지 원본 또는 문서에서 추출한 텍스트가 OpenAI에 전송돼요.</p>
          <button type="button" className="primary" disabled={!files.length||!canAnalyze||!!busy} onClick={()=>void analyze()}>
            <Sparkles size={16}/> OpenAI로 분석
          </button>
        </>}
        {candidates&&<><h2 className="intake-candidate-heading">경험 후보 {candidates.length}개</h2>
          {!!eligible.length&&<div className="intake-batch-actions">
            <label className="intake-check"><input type="checkbox" disabled={!!busy||!!batch}
              checked={eligible.every(index=>picked.includes(index))} onChange={event=>setPicked(event.target.checked?eligible:[])}/> 전체 선택</label>
            <button type="button" className="outline" disabled={!picked.length||!ready||!!busy||!!batch} onClick={prepareBatch}>
              선택한 {picked.length}개 미리보기
            </button>
          </div>}
          <div className="intake-candidate-list">{candidates.map((state,index)=><div className="intake-candidate-row" key={index}>
            <input type="checkbox" aria-label={state.candidate.title+" 선택"} checked={picked.includes(index)}
              disabled={!!busy||!!batch||state.saved} onChange={event=>setPicked(event.target.checked?[...picked,index]:picked.filter(value=>value!==index))}/>
            <button type="button"
            className={selected===index?"active":""} aria-pressed={selected===index} disabled={!!busy||!!batch} onClick={()=>{
              setSelected(index);setTarget("");setSingleProject("");setAttach(false);setAnswer("");setError("");
            }}>
              <strong>{state.candidate.title}</strong><small>{state.saved?"저장됨":state.candidate.project||"프로젝트 확인 필요"}</small>
          </button></div>)}</div>
          {failedAnalysis.length>0&&<div className="intake-analysis-failures">
            <p className="alert" role="alert">{failedAnalysis.length}묶음을 분석하지 못했어요.</p>
            <ul>{failedAnalysis.map(entry=><li key={entry.indices[0]}>
              <strong>{entry.indices.map(index=>files[index].name).join(", ")}</strong><br/>{entry.reason}
            </li>)}</ul>
            <button type="button" className="outline" disabled={!!busy||!!batch||!canAnalyze}
              onClick={()=>void analyze(true)}>실패한 자료만 다시 분석</button>
          </div>}
          <button type="button" className="quiet" disabled={!!busy} onClick={()=>{
            setFailedAnalysis([]);setPicked([]);setBatch(null);setCandidates(null);setSummary("");setFiles([]);setError("");setAnswer("");
          }}>새 자료 분석</button>
        </>}
      </section>
      <section className="panel intake-panel intake-work">
        {busy&&<p className="intake-status" role="status">{busy}</p>}
        {error&&<p className="alert" role="alert">{error}</p>}
        {summary&&<p className="intake-summary">{summary}</p>}
        {batch?<form onSubmit={saveBatch}>
          <h2>경험 저장 전 미리보기</h2>
          <label className="intake-check"><input type="checkbox" checked={batchAttach} disabled={!!busy}
            onChange={event=>setBatchAttach(event.target.checked)}/> 근거 파일·링크도 연결</label>
          {batchRows.map(row=>{
            const possible=items.filter(item=>titleKey(item.title)===titleKey(row.draft.title));
            const projectOptions=[...catalog].filter(([key,entry])=>key===row.projectChoice||
              (entry.project+" "+entry.group).toLowerCase().includes(row.projectSearch.trim().toLowerCase()));
            const repeats=batchRows.some(other=>other.index!==row.index&&!other.target&&titleKey(other.draft.title)===titleKey(row.draft.title));
            const state=candidates?.[row.index];
            const names=[...new Set(state?.candidate.sources.map(source=>files[source.file]?.name).filter(Boolean))];
            return <fieldset className="intake-batch-row" key={row.index} disabled={!!busy}>
              <legend>{state?.candidate.title}</legend>
              {(possible.length>0||repeats)&&<p className="intake-muted"><strong>중복 가능</strong>{possible.length>0&&" · "+possible.map(item=>item.title).join(", ")}</p>}
              <label className="field"><span>저장 방식</span><select value={row.target}
                onChange={event=>changeRow(row.index,{target:event.target.value,error:""})}>
                <option value="">새 경험으로 추가</option>
                {items.map(item=><option key={item.id} value={item.id}>{item.project} · {item.title}</option>)}
              </select></label>
              {!row.target&&<>
                <label className="field"><span>제목</span><input required maxLength={300} value={row.draft.title}
                  onChange={event=>changeRow(row.index,{draft:{...row.draft,title:event.target.value},error:""})}/></label>
                <label className="field"><span>기존 프로젝트 검색</span><input value={row.projectSearch} placeholder="프로젝트명 또는 분류"
                  onChange={event=>changeRow(row.index,{projectSearch:event.target.value})}/></label>
                <label className="field"><span>프로젝트 선택</span><select value={row.projectChoice}
                  onChange={event=>{
                    const key=event.target.value;
                    const project=catalog.get(key);
                    changeRow(row.index,{projectChoice:key,error:"",draft:{...row.draft,
                      project:project?.project??state?.candidate.project??"",group:project?.group??state?.candidate.project??""}});
                  }}>
                  <option value="">새 프로젝트명 입력</option>
                  {projectOptions.map(([key,entry])=><option key={key} value={key}>{entry.project}{entry.group!==entry.project?" · "+entry.group:""}</option>)}
                </select></label>
                {!row.projectChoice&&<label className="field"><span>새 프로젝트명</span><input required maxLength={300} value={row.draft.project}
                  onChange={event=>changeRow(row.index,{draft:{...row.draft,project:event.target.value,group:event.target.value},error:""})}/></label>}
              </>}
              {!!names.length&&<p className="intake-muted">근거 · {names.join(", ")}</p>}
              {row.error&&<p className="alert" role="alert">{row.error}</p>}
              <button type="button" className="quiet" onClick={()=>{setPicked(previous=>previous.filter(index=>index!==row.index));setBatch(previous=>previous&&previous.length>1?previous.filter(item=>item.index!==row.index):null);}}>제외</button>
            </fieldset>;
          })}
          <div className="intake-batch-actions">
            <button type="button" className="quiet" disabled={!!busy} onClick={()=>{setBatch(null);setError("");}}>후보 목록으로</button>
            <button type="submit" className="primary" disabled={!!busy||!batch.length}>{batch.some(row=>row.error)?"남은 ":"선택한 "}{batch.length}개 저장</button>
          </div>
        </form>:!current||!candidate?<div className="intake-empty"><MessageCircle size={23}/><p>{candidates?(failedAnalysis.length?"분석에 실패한 자료를 다시 시도할 수 있어요.":"이 자료에서 경험 후보를 찾지 못했어요."):"파일을 분석하면 경험 후보와 확인할 질문이 여기에 나타나요."}</p></div>:<>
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
            <p className="studio-hint">선택한 기술은 프로젝트 기술 관리에도 검토 후보로 표시돼요.</p>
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
            {current.saved?<span className="badge green">저장됨</span>:<>
              <label className="field"><span>저장할 경험</span><select value={target} disabled={!!busy} onChange={event=>setTarget(event.target.value)}>
                <option value="">새 경험으로 추가</option>
                {projectMatch.length>0&&<optgroup label="같은 프로젝트">{projectMatch.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>}
                <optgroup label="기존 경험">{items.filter(item=>!projectMatch.includes(item)).map(item=><option key={item.id} value={item.id}>{item.project} · {item.title}</option>)}</optgroup>
              </select></label>
              {!targetItem&&catalog.size>0&&<label className="field"><span>연결할 프로젝트</span>
                <select value={singleProject} disabled={!!busy} onChange={event=>setSingleProject(event.target.value)}>
                  <option value="">후보의 프로젝트명 사용</option>
                  {[...catalog].map(([key,entry])=><option key={key} value={key}>{entry.project}{entry.group!==entry.project?" · "+entry.group:""}</option>)}
                </select>
              </label>}
              {targetItem&&<p className="intake-muted">기존 항목에 내용을 덧붙이고 검증 상태를 ‘확인 필요’로 표시해요.</p>}
              <label className="intake-check"><input type="checkbox" checked={attach} disabled={!!busy} onChange={event=>setAttach(event.target.checked)}/>
                저장할 때 근거 파일·링크도 연결 ({sourceFiles.length}개)</label>
              <button type="button" className="primary" disabled={!ready||!!busy} onClick={reviewDraft}>편집에서 검토 <ArrowRight size={16}/></button>
            </>}
          </section>
        </>}
      </section>
    </div>
  </section>;
}
