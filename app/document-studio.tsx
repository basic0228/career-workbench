"use client";

import {useNotify} from "./notifications";
import {FirstDocumentProgress} from "./first-document";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,Check,Download,Pencil,Plus,Printer,X} from "lucide-react";
import {applyDocumentOutput,documentKinds,documentOutput,documentSentence,resolveDocument,templates,type DocumentOutput,type DocumentKind,type DocumentVersion,type TemplateKey} from "../data/documents";
import type {Experience} from "../data/model";
import {profileCareerDuration,profileCareerPeriod,profileMonth,resumeProfile,type ResumeProfile} from "../data/resume-profile";
import {documentAnswers,resolveEssaySource,type EssayAnswer} from "../data/document-essays";
import {formatProjectPeriod,type ProjectPeriod} from "../data/project-periods";
import {personalProjectTech,projectKey,type ProjectTechnology} from "../data/project-technologies";
import {paperProjects,projectSkills,savedDocumentData,type PaperExperience,type PaperProjects,type SavedDocument} from "../data/saved-documents";
import DocumentEssayEditor from "./document-essay-editor";
import "./document-studio.css";
import {openDocumentPrint} from "./document-print";

const outputFields=[
  ["name","이름",60],["headline","직무 헤드라인",140],["company","회사명",100],
  ["employment","재직 기간·상태",100],["contact","연락처 또는 링크 (선택)",150],
] as const;

function moved<T>(list:T[],index:number,direction:-1|1) {
  const result=[...list];
  [result[index],result[index+direction]]=[result[index+direction],result[index]];
  return result;
}

function projectSummary(entries:PaperExperience[]) {
  const sentences=entries.map(item=>item.sentence.trim()).filter(Boolean);
  return [...new Set(sentences)].join(" ").slice(0,12000);
}

export default function DocumentStudio({items,projectTechnologies,projectPeriods,ready,saved,initialDocument,initialKind,seedExperienceId,accountName,startEditing,onEditingChange,onDocumentSaved,onDirtyChange}:{
  items:Experience[];projectTechnologies?:ProjectTechnology[];projectPeriods?:ProjectPeriod[];ready:boolean;saved:DocumentVersion[];
  initialDocument:SavedDocument|null;initialKind?:DocumentKind;seedExperienceId?:string;accountName?:string|null;startEditing:boolean;onEditingChange:(editing:boolean)=>void;onDocumentSaved:(document:SavedDocument)=>void;onDirtyChange:(dirty:boolean)=>void;
}) {
  const [kind,setKind]=useState<DocumentKind>(initialDocument?.output.kind??initialKind??"resume");
  const [selected,setSelected]=useState(initialDocument?.version.id??(seedExperienceId?"basic":saved[0]?.id??"basic"));
  const [template,setTemplate]=useState<TemplateKey>(initialDocument?.template??"classic");
  const [documentId]=useState(()=>initialDocument?.id??crypto.randomUUID());
  const [documentTitle,setDocumentTitle]=useState(initialDocument?.title??"");
  const [profileAsOf]=useState(()=>initialDocument?.profileAsOf||new Date().toISOString());
  const [outputs,setOutputs]=useState<DocumentOutput[]>([]);
  const [loaded,setLoaded]=useState(!!initialDocument);
  const [profile,setProfile]=useState<ResumeProfile|null>(initialDocument?.profile??null);
  const [profileError,setProfileError]=useState(false);
  const [draft,setDraft]=useState<DocumentOutput|null>(null);
  const [reviewed,setReviewed]=useState(false);
  const [sentences,setSentences]=useState<Record<string,string>>({});
  const editScroll=useRef(0);
  const [sourceSelection,setSourceSelection]=useState<string[]>([]);
  const [pickExperience,setPickExperience]=useState("");
  const [busy,setBusy]=useState(false);
  const [pdfBusy,setPdfBusy]=useState(false);
  const paperRef=useRef<HTMLDivElement>(null);
  const [error,setError]=useState("");
  const notify=useNotify();
  const editorRef=useRef<HTMLFormElement>(null);
  const previewRef=useRef<HTMLDivElement>(null);
  const editing=!!draft;
  const started=useRef(false);
  const editBaseline=useRef({title:documentTitle,initialTitle:documentTitle,template,output:""});
  const dirty=!!draft&&(JSON.stringify(draft)!==editBaseline.current.output
    ||Object.keys(sentences).length>0||sourceSelection.length>0||documentTitle!==editBaseline.current.initialTitle||template!==editBaseline.current.template);
  useEffect(()=>{
    onDirtyChange(dirty);
    return ()=>onDirtyChange(false);
  },[dirty,onDirtyChange]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  useEffect(()=>{
    onEditingChange(editing);
    return ()=>onEditingChange(false);
  },[editing,onEditingChange]);
  useEffect(()=>{
    if(!editing)return;
    if(reviewed)previewRef.current?.scrollIntoView({block:"start"});
    else if(editScroll.current)window.scrollTo(0,editScroll.current);
    else editorRef.current?.scrollIntoView({block:"start"});
  },[editing,reviewed]);
  const basic:DocumentVersion={id:"basic",kind,source:"master",title:"기본 문구",name:accountName??"",
    headline:"",summary:"",company:"",employment:"",contact:"",experienceIds:seedExperienceId?[seedExperienceId]:[],
    wording:{},revision:0};
  const base=initialDocument?.version??saved.find(version=>version.id===selected)??basic;
  const existing=initialDocument?.output??outputs.find(output=>output.kind===kind&&output.versionId===base.id);
  const current=applyDocumentOutput(base,draft??existing);
  const experienceIds=draft?.experienceIds??current.experienceIds;
  const common=kind==="resume"&&profile?.revision?profile:null;
  const answers=draft?.essayAnswers??documentAnswers(existing);
  const changedSources=answers.flatMap(answer=>answer.sources).filter(source=>resolveEssaySource(source,items).status!=="same").length;
  const name=common?.name??current.name;
  const liveById=new Map(items.map(item=>[item.id,item]));
  const projectTechByKey=new Map(projectTechnologies?.map(item=>[projectKey(item),item.tech]));
  const projectPeriodByKey=new Map(projectPeriods?.map(item=>[projectKey(item),formatProjectPeriod(item)]));
  const projectsLoaded=!!projectTechnologies&&!!projectPeriods;
  const latestVersion=saved.find(version=>version.id===base.id);
  const originals=initialDocument?.experiences??[];
  const listedOriginals=originals.filter(item=>experienceIds.includes(item.id));
  const missingOriginals=ready?listedOriginals.filter(item=>!liveById.has(item.id)):[];
  const sourceChanges=ready?listedOriginals.flatMap(item=>{
    const live=liveById.get(item.id);
    if(!live)return [];
    const key=projectKey(live);
    const confirmed=projectTechByKey.get(key);
    const format=(values:string[])=>values.filter(Boolean).join("\n");
    const make=(field:string,label:string,before:string,after:string,patch:Partial<PaperExperience>)=>
      ({id:item.id+":"+field,selectionKey:["period","projectTech"].includes(field)?JSON.stringify([key,field]):item.id+":"+field,item:item.title,label,before,after,patch});
    const sourceVersion=latestVersion??(base.id==="basic"?basic:undefined);
    const sentence=sourceVersion?documentSentence(sourceVersion,live):item.sentence;
    const changes=[
      make("title","경험 제목",item.title,live.title,{title:live.title}),
      make("sentence","이력서 문구",item.sentence,sentence,{sentence}),
      make("action","수행 내용",item.action,live.action,{action:live.action}),
      make("result","결과",item.result,live.result,{result:live.result}),
    ];
    const sameProject=live.project===item.project&&(item.projectGroup===undefined||item.projectGroup===live.group);
    if(projectsLoaded&&!sameProject){
      changes.push(make("project","연결 프로젝트",[item.projectGroup,item.project].filter(Boolean).join(" · "),
        [live.group,live.project].filter(Boolean).join(" · "),{project:live.project,projectGroup:live.group,
          projectPeriod:projectPeriodByKey.get(key),projectTech:confirmed??[],tech:personalProjectTech(live,confirmed??[])}));
    }
    if(projectsLoaded&&sameProject){
      const period=projectPeriodByKey.get(key)??"";
      const latestTech=confirmed??[];
      const personalTech=personalProjectTech(live,latestTech);
      changes.push(
        make("period","프로젝트 기간",item.projectPeriod??"",period,{projectPeriod:period||undefined}),
        make("projectTech","프로젝트 기술",format(item.projectTech??item.tech??[]),format(latestTech),{projectTech:latestTech}),
        make("tech","직접 사용한 기술",format(item.tech??[]),format(personalTech),{tech:personalTech}),
      );
    }
    return changes.filter(change=>change.before!==change.after);
  }):[];
  const savedSnapshots=originals.map(item=>{
    const live=liveById.get(item.id);
    const snapshot={...item,tech:item.tech??live?.tech??[]};
    for(const change of sourceChanges){
      if(change.id.startsWith(item.id+":")&&sourceSelection.includes(change.selectionKey))Object.assign(snapshot,change.patch);
    }
    return snapshot;
  });
  const savedIds=new Set(savedSnapshots.map(item=>item.id));
  const legacyProjects=new Set(savedSnapshots.filter(item=>item.projectGroup===undefined).map(item=>item.project));
  const liveSnapshots=resolveDocument({...current,experienceIds},items).flatMap(([,entries])=>
    entries.filter(item=>!savedIds.has(item.id)).map(item=>{
      const confirmed=projectTechByKey.get(projectKey(item))??[];
      return {
        id:item.id,title:item.title,project:item.project,period:"",action:item.action,result:item.result,
        projectGroup:legacyProjects.has(item.project)?undefined:item.group,projectTech:confirmed,
        projectPeriod:projectPeriodByKey.get(projectKey(item)),
        sentence:documentSentence(current,item),tech:personalProjectTech(item,confirmed),
      };
    }));
  const waitingForProjectInfo=!projectsLoaded&&liveSnapshots.length>0;
  const projects=paperProjects(experienceIds,[...savedSnapshots,...liveSnapshots].map(item=>
    sentences[item.id]===undefined?item:{...item,sentence:sentences[item.id]}));
  const addableExperiences=items.filter(item=>!experienceIds.includes(item.id));
  const count=projects.reduce((total,[,entries])=>total+entries.length,0);

  useEffect(()=>{
    if(initialDocument)return;
    const controller=new AbortController();
    fetch("/api/document-outputs",{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error();
        return documentOutput.array().parse(await response.json());
      })
      .then(result=>{setOutputs(result);setLoaded(true);})
      .catch(()=>{if(!controller.signal.aborted)setError("저장한 출력 설정을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.");});
    return ()=>controller.abort();
  },[]);

  useEffect(()=>{
    if(initialDocument)return;
    const controller=new AbortController();
    fetch("/api/resume-profile",{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error();
        return resumeProfile.parse(await response.json());
      })
      .then(value=>{if(!controller.signal.aborted)setProfile(value);})
      .catch(()=>{if(!controller.signal.aborted)setProfileError(true);});
    return ()=>controller.abort();
  },[]);

  function editOutput() {
    const {name,headline,summary,company,employment,contact}=current;
    const initial:DocumentOutput={kind,versionId:base.id,name,headline,summary,company,employment,contact,
      experienceIds:projects.flatMap(([,entries])=>entries.map(item=>item.id)),selfIntroduction:"",essayAnswers:documentAnswers(existing),projectSummaries:existing?.projectSummaries,revision:0};
    const initialTitle=documentTitle.trim()||((base.id==="basic"?"":base.title+" ")+documentKinds[kind]).slice(0,100);
    editBaseline.current={title:documentTitle,initialTitle,template,output:JSON.stringify(initial)};
    editScroll.current=0;setDraft(initial);setPickExperience("");
    setDocumentTitle(initialTitle);
    setReviewed(false);setError("");
  }
  function update<K extends keyof DocumentOutput>(key:K,value:DocumentOutput[K]) {
    setDraft(previous=>previous&&{...previous,[key]:value});
  }
  function review(event:FormEvent) {
    event.preventDefault();
    if(waitingForProjectInfo){setError("프로젝트 정보를 불러온 뒤 다시 시도해 주세요.");return;}
    if(!count){setError("문서에 포함할 경험을 하나 이상 추가해 주세요.");return;}
    const exceeded=draft?.essayAnswers?.find(answer=>answer.characterLimit>0&&Array.from(answer.text).length>answer.characterLimit);
    if(exceeded){setError("‘"+exceeded.question+"’의 글자 수 제한을 확인해 주세요.");return;}
    const parsed=documentOutput.safeParse(draft);
    if(!parsed.success||!documentTitle.trim()){setError("문서명과 문항·답변 입력값을 확인해 주세요.");return;}
    editScroll.current=window.scrollY;setDraft(parsed.data);setReviewed(true);setError("");
  }
  async function saveOutput() {
    if(!draft||!reviewed||busy||waitingForProjectInfo)return;
    setBusy(true);setError("");
    try{
      const experienceIds=projects.flatMap(([,entries])=>entries.map(item=>item.id));
      const document=savedDocumentData.parse({
        id:documentId,title:documentTitle,version:{...current,experienceIds},
        output:{...draft,experienceIds},template,profile:common,profileAsOf,experiences:projects.flatMap(([,entries])=>entries),
        revision:initialDocument?.revision??0,createdAt:initialDocument?.createdAt??"",updatedAt:initialDocument?.updatedAt??"",
      });
      const response=await fetch("/api/saved-documents",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(document)});
      const data=await response.json();
      if(!response.ok)throw Error((data as {error?:string}).error??"문서를 저장하지 못했습니다.");
      const output=savedDocumentData.parse(data);
      setDraft(null);setReviewed(false);setSentences({});setSourceSelection([]);onDocumentSaved(output);
    } catch(err){setError(err instanceof Error?err.message:"문서를 저장하지 못했습니다.");}
    finally{setBusy(false);}
  }
  function cancelEdit() {
    if(dirty&&!window.confirm("문서의 변경사항을 버릴까요?"))return;
    setDocumentTitle(editBaseline.current.title);setTemplate(editBaseline.current.template);
    setDraft(null);setReviewed(false);setSentences({});setSourceSelection([]);setError("");
  }
  function moveProject(index:number,direction:-1|1) {
    update("experienceIds",moved(projects,index,direction).flatMap(([,entries])=>entries.map(item=>item.id)));
  }
  function moveExperience(project:string,index:number,direction:-1|1) {
    update("experienceIds",projects.flatMap(([,entries,key])=>(key===project?moved(entries,index,direction):entries).map(item=>item.id)));
  }

  const exportTitle=[name,documentKinds[kind],documentTitle.trim()||current.title].join(" - ");
  const canEdit=ready&&loaded&&(kind!=="resume"||!!profile||profileError||!!initialDocument);
  const availableForOutput=canEdit&&!!count&&!waitingForProjectInfo;
  const exportDisabled=!availableForOutput||!!(draft&&!reviewed);
  useEffect(()=>{
    if(startEditing&&canEdit&&!started.current){started.current=true;editOutput();}
  },[startEditing,canEdit]);
  function print() {
    const article=paperRef.current?.querySelector<HTMLElement>(".print-document");
    if(!article)return;
    setError("");
    if(!openDocumentPrint(article,exportTitle))notify("인쇄 탭이 차단됐어요. 브라우저에서 팝업을 허용하거나 이 화면에서 Ctrl+P를 눌러 주세요.","error");
  }
  async function savePdf() {
    const article=paperRef.current?.querySelector<HTMLElement>(".print-document");
    if(!article||pdfBusy)return;
    setPdfBusy(true);setError("");
    try{
      const {downloadDocumentPdf}=await import("./document-export");
      await downloadDocumentPdf(article,template,exportTitle);
      notify("PDF 다운로드를 시작했어요.");
    }catch(err){
      notify(err instanceof Error?err.message:"PDF를 만들지 못했어요.","error");
    }finally{setPdfBusy(false);}
  }

  return <section className="document-studio">
    <div className="studio-grid">
      {!initialDocument&&!draft&&<div className="panel studio-start">
        <h2>새 {documentKinds[kind]}</h2>
        <label className="field"><span>문서명</span><input maxLength={100} value={documentTitle}
          placeholder={current.title+" "+documentKinds[kind]} onChange={event=>setDocumentTitle(event.target.value)}/></label>
        <label className="field"><span>문구 프리셋</span><select value={current.id} onChange={event=>setSelected(event.target.value)}>
          <option value="basic">기본 문구</option>
          {saved.map(version=><option key={version.id} value={version.id}>{version.title}</option>)}
        </select></label>
        <button type="button" className="primary" disabled={!canEdit} onClick={editOutput}>내용 편집 <ArrowRight size={15}/></button>
      </div>}
      <div className={"studio-work"+(draft&&!reviewed?" studio-composing":"")} hidden={!initialDocument&&!draft}>
        {waitingForProjectInfo&&<p className="studio-hint">프로젝트 정보를 불러오면 문서를 저장하거나 출력할 수 있어요.</p>}
        {error&&<p className="alert" role="alert">{error}</p>}
        {kind==="resume"&&profileError&&<p className="alert" role="alert">이력서 공통 정보를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</p>}
        {ready&&!draft&&changedSources>0&&<p className="output-notice">연결된 일화 {changedSources}건의 원본을 문서 편집에서 확인해 주세요.</p>}
        {initialDocument&&ready&&!draft&&(sourceChanges.length>0||missingOriginals.length>0)&&
          <div className="output-notice">
            {sourceChanges.length>0&&<>원본 변경 {sourceChanges.length}건 <button type="button" className="quiet" disabled={!canEdit} onClick={editOutput}>변경점 검토</button></>}
            {missingOriginals.length>0&&<p>원본을 찾을 수 없는 경험 {missingOriginals.length}건은 저장 당시 내용으로 표시해요.</p>}
          </div>}
        {draft&&<form hidden={reviewed} className="panel output-editor" ref={editorRef} onSubmit={review}>
          {seedExperienceId&&<FirstDocumentProgress step={4}/>}
          <h2>{documentTitle} <small>· {documentKinds[kind]}</small></h2>
          <p role="status">{dirty?"저장 전 변경 있음":initialDocument?.revision?"저장한 문서":"새 문서"}</p>
          {sourceChanges.length>0&&<section className="document-source-changes" aria-label="원본 변경점">
            <h3>원본 변경 {sourceChanges.length}건</h3>
            <p className="studio-hint">반영할 항목을 선택한 뒤 미리보기에서 확인하세요.</p>
            {sourceChanges.map(change=><details key={change.id}>
              <summary>{change.item} · {change.label}{sourceSelection.includes(change.selectionKey)?" · 반영 선택됨":""}</summary>
              <dl><dt>저장한 내용</dt><dd>{change.before||"비어 있음"}</dd><dt>현재 원본</dt><dd>{change.after||"비어 있음"}</dd></dl>
              <label><input type="checkbox" checked={sourceSelection.includes(change.selectionKey)} onChange={event=>{
                const checked=event.target.checked;
                setSourceSelection(previous=>checked?[...previous,change.selectionKey]:previous.filter(id=>id!==change.selectionKey));
              }}/> {change.selectionKey===change.id?"이 변경 반영":"이 프로젝트에 반영"}</label>
            </details>)}
          </section>}
          <label className="field"><span>문서명</span><input required maxLength={100} value={documentTitle} placeholder="예: A회사 백엔드 지원 이력서" onChange={event=>setDocumentTitle(event.target.value)}/></label>
          <h3>기본 정보·재직 이력</h3>
          {common&&<p className="studio-hint">{common.name}{common.careers.length?" · 공통 재직 이력 사용":""} · 공통 정보는 내 문서에서 편집할 수 있어요.</p>}
          <div className="form-grid">{outputFields.filter(([key])=>!common||key==="headline").map(([key,label,max])=><label className="field" key={key}>
            <span>{label}</span><input required={key==="name"} maxLength={max} value={draft[key]} onChange={event=>update(key,event.target.value)}/>
          </label>)}</div>
          <h3>요약·기술</h3>
          {projectSkills(projects.flatMap(([,entries])=>entries)).length>0&&<SkillTags skills={projectSkills(projects.flatMap(([,entries])=>entries))} label="포함된 프로젝트 기술"/>}
          <label className="field"><span>경력 요약</span><textarea rows={3} maxLength={1600} value={draft.summary} onChange={event=>update("summary",event.target.value)}/></label>
          <div className="output-order-title"><h3>프로젝트·경험</h3><button className="quiet" type="button" onClick={()=>update("experienceIds",[...base.experienceIds.filter(id=>experienceIds.includes(id)),...experienceIds.filter(id=>!base.experienceIds.includes(id))])}>기본 순서</button></div>
          {addableExperiences.length>0&&<div className="document-experience-picker">
            <label className="field"><span>문서에 포함할 경험</span>
              <select value={pickExperience} disabled={experienceIds.length>=100} onChange={event=>setPickExperience(event.target.value)}>
                <option value="">경험 선택</option>
                {addableExperiences.map(item=><option key={item.id} value={item.id}>{item.project} · {item.title}</option>)}
              </select>
            </label>
            <button className="outline" type="button" disabled={!pickExperience||experienceIds.length>=100} onClick={()=>{
              update("experienceIds",[...experienceIds,pickExperience]);setPickExperience("");setError("");
            }}><Plus size={15}/> 추가</button>
          </div>}
          {!count&&<p className="studio-hint">{items.length?"경험을 하나 이상 추가해 주세요.":"경험 목록에 기록을 추가한 뒤 문서에 담을 수 있어요."}</p>}
          <ol className="output-order">{projects.map(([project,entries,key],projectIndex)=><li key={key}>
            <div className="output-order-row"><strong>{project}</strong>
              <button className="icon" type="button" aria-label={project+" 위로"} disabled={projectIndex===0} onClick={()=>moveProject(projectIndex,-1)}><ArrowUp size={15}/></button>
              <button className="icon" type="button" aria-label={project+" 아래로"} disabled={projectIndex===projects.length-1} onClick={()=>moveProject(projectIndex,1)}><ArrowDown size={15}/></button>
            </div>
            {kind==="resume"&&<div className="studio-project-summary">
              <label className="field"><span>핵심 수행 업무</span>
                <textarea rows={3} maxLength={12000} value={draft.projectSummaries?.[key]??projectSummary(entries)}
                  onChange={event=>update("projectSummaries",{...draft.projectSummaries,[key]:event.target.value})}/>
              </label>
              {draft.projectSummaries?.[key]!==undefined&&<button type="button" className="quiet" onClick={()=>{
                const summaries={...draft.projectSummaries};
                delete summaries[key];
                update("projectSummaries",summaries);
              }}>근거 경험 문구로 되돌리기</button>}
            </div>}
            <details className="studio-project-edit"><summary>{kind==="resume"?"근거 경험 관리":"경험과 문구 편집"} · {entries.length}건</summary>
            <ol>{entries.map((item,index)=><li key={item.id}><div className="output-order-row"><span>{item.title}</span>
              {entries.length>1&&<><button className="icon" type="button" aria-label={item.title+" 위로"} disabled={index===0} onClick={()=>moveExperience(key,index,-1)}><ArrowUp size={15}/></button>
                <button className="icon" type="button" aria-label={item.title+" 아래로"} disabled={index===entries.length-1} onClick={()=>moveExperience(key,index,1)}><ArrowDown size={15}/></button></>}
              <button className="icon" type="button" aria-label={item.title+" 문서에서 제외"}
                onClick={()=>update("experienceIds",experienceIds.filter(id=>id!==item.id))}><X size={15}/></button>
              </div>
              <label className="field"><span>{kind==="resume"?"프로젝트 문구의 재료":"이 문서에 출력할 문구"}</span><textarea rows={3} maxLength={12000} value={item.sentence}
                onChange={event=>setSentences(previous=>({...previous,[item.id]:event.target.value}))}/></label>
              {liveById.has(item.id)&&<details className="studio-wording-options"><summary>기본·직무별 문구 비교</summary>
                {[{id:"master",title:"기본 문구",sentence:liveById.get(item.id)!.resume},
                  ...saved.filter(version=>version.experienceIds.includes(item.id)).map(version=>({id:version.id,title:version.title,sentence:documentSentence(version,liveById.get(item.id)!)}))]
                  .filter(option=>option.sentence.trim()).map(option=><div key={option.id}>
                    <strong>{option.title}</strong><p>{option.sentence}</p><button type="button" className="quiet"
                      onClick={()=>setSentences(previous=>({...previous,[item.id]:option.sentence}))}>이 문구 사용</button>
                  </div>)}
              </details>}
            </li>)}</ol>
            {experienceIds.length<100&&addableExperiences.some(item=>item.project===project&&
              (entries[0].projectGroup===undefined||item.group===entries[0].projectGroup))&&
              <label className="field"><span>이 프로젝트에 경험 추가</span><select value="" onChange={event=>{
                if(event.target.value)update("experienceIds",[...experienceIds,event.target.value]);
              }}>
                <option value="">경험 선택</option>
                {addableExperiences.filter(item=>item.project===project&&(entries[0].projectGroup===undefined||item.group===entries[0].projectGroup))
                  .map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
              </select></label>}
            </details>
          </li>)}</ol>
          {kind==="resume"&&<DocumentEssayEditor answers={draft.essayAnswers??[]} items={items} includedIds={draft.experienceIds}
            onChange={value=>update("essayAnswers",value)}/>}
          <div className="action-split"><button type="button" className="outline" onClick={cancelEdit}>취소</button>
            <button type="submit" className="primary">저장 전 미리보기 <ArrowRight size={15} aria-hidden="true"/></button></div>
        </form>}
        <div className="studio-live-preview">
          <div className="studio-preview-settings" hidden={!!draft&&!reviewed}>
            <label className="field"><span>미리보기 템플릿</span><select value={template} disabled={busy} onChange={event=>{
              if(initialDocument&&!draft)editOutput();
              setTemplate(event.target.value as TemplateKey);
            }}>
              {templates.map(option=><option key={option.key} value={option.key}>{option.name}</option>)}
            </select></label>
          </div>
        <div className={reviewed?"studio-previewbar reviewing":"studio-previewbar"} ref={previewRef}><div><strong>{reviewed?"저장 전 미리보기":documentTitle.trim()||"출력 미리보기"}</strong><small>{documentKinds[kind]} · {count}개 경험 · A4{draft?" · 편집 중":initialDocument?" · 저장한 내용":""}</small></div>
          {!draft&&<button className="outline" disabled={!canEdit} onClick={editOutput}><Pencil size={15}/> 문서 편집</button>}
          {reviewed&&<div className="action-split">
            <div className="action-side">
              <button type="button" className="outline" disabled={busy} onClick={()=>setReviewed(false)}><ArrowLeft size={15} aria-hidden="true"/> 편집으로</button>
              <button type="button" className="quiet" disabled={busy} onClick={cancelEdit}>취소</button>
            </div>
            <button type="button" className="primary" disabled={busy} onClick={saveOutput}><Check size={16} aria-hidden="true"/>{busy?"저장 중":"문서 저장"}</button>
          </div>}
          {(!draft||reviewed)&&<div className="studio-export-actions">
            <button type="button" className="outline" onClick={print} disabled={exportDisabled}><Printer size={16}/> 인쇄</button>
            <button type="button" className="primary" onClick={savePdf} disabled={exportDisabled||pdfBusy}><Download size={16}/> {pdfBusy?"PDF 만드는 중…":"PDF 다운로드"}</button>
          </div>}
        </div>
        <div className="studio-paper-area" ref={paperRef}>
          <DocumentPaper version={current} kind={kind} template={template} projects={projects} common={common} profileAsOf={profileAsOf} answers={answers} projectSummaries={(draft??existing)?.projectSummaries}/>
        </div>
        </div>
      </div>
    </div>
  </section>;
}

function DocumentPaper({version,kind,template,projects,common,profileAsOf,answers,projectSummaries}:{
  version:DocumentVersion;kind:DocumentKind;template:TemplateKey;projects:PaperProjects;
  common:ResumeProfile|null;profileAsOf:string;answers:EssayAnswer[];projectSummaries?:DocumentOutput["projectSummaries"];
}) {
  const contacts=(common?[common.email,common.phone,common.portfolio]:[version.contact]).filter(Boolean);
  const isResume=kind==="resume";
  const isDeveloper=template==="project";
  const compact=isResume;
  const skills=isResume?documentSkills(projects.flatMap(([,entries])=>entries)):[];
  const overview=version.summary&&<section className="doc-section doc-summary">
    <h3>{template==="modern"?"간단 소개":"경력 요약"}</h3><p>{version.summary}</p>
  </section>;
  const skillSection=skills.length>0&&<section className="doc-section doc-skills">
    <h3>{isDeveloper?"기술 스택":"보유 기술"}</h3><SkillTags skills={skills}/>
  </section>;
  const employment=common?.careers.length?<EmploymentSection profile={common} asOf={profileAsOf}/>:
    (version.company||version.employment)&&<section className="doc-section">
      <h3>경력 사항</h3>
      <p className="doc-company"><strong>{version.company}</strong><span>{version.employment}</span></p>
    </section>;
  return <article className={`print-document template-${template} paper-${kind}`} aria-label={`${documentKinds[kind]} 미리보기`}>
    <header className="doc-header">
      <div className="doc-kicker">{documentKinds[kind]}</div>
      <h2>{common?.name??version.name}</h2>
      {version.headline&&<p>{version.headline}</p>}
      {contacts.length>0&&<small className="doc-contacts">{contacts.map((contact,index)=><span key={index}>{contact}</span>)}</small>}
    </header>
    <div className="doc-body">
      {overview}
      {skillSection}
      {employment}
      {common&&<ResumeCredentials profile={common}/>}
      <section className="doc-section">
        <h3>{compact?"주요 프로젝트":"프로젝트별 수행 내용"}</h3>
        {projects.map(([project,entries,key],index)=>{
          const periods=[...new Set(entries.map(item=>item.period.split("\n")[0]).filter(Boolean))];
          const confirmedPeriod=entries.find(item=>item.projectPeriod)?.projectPeriod;
          const groupPeriod=confirmedPeriod??(compact||periods.length===1?periods.join(" · "):"");
          return <section className="doc-project" key={key}>
            <div className={template==="scan"?"doc-scan-project-head":"doc-project-head"}>
              {template==="scan"&&<span className="doc-scan-number" aria-hidden="true">{String(index+1).padStart(2,"0")}</span>}
              <div className="doc-project-meta"><h4>{project}</h4>
                {groupPeriod&&<p className="doc-period">{groupPeriod}</p>}
              </div>
            </div>
            {(!compact||entries.some(item=>item.projectTech!==undefined))&&<SkillTags skills={projectSkills(entries)} label="프로젝트 사용 기술"/>}
            {compact?
              <p className="doc-project-summary">{projectSummaries?.[key]??projectSummary(entries)}</p>
            :<>
              {entries.map(item=>{
                const sentence=item.sentence;
                const action=item.action.trim();
                const showAction=action&&action.replace(/[.。]$/,"")!==sentence.trim().replace(/[.。]$/,"");
                return <div className="doc-entry" key={item.id}>
                  <div className="doc-entry-title"><strong>{item.title}</strong>{item.period&&!groupPeriod&&<small>{item.period.split("\n")[0]}</small>}</div>
                  <p className="doc-entry-summary">{sentence}</p>
                  {(showAction||item.result)&&<dl className="doc-entry-details">
                    {showAction&&<div><dt>수행 내용</dt><dd>{action}</dd></div>}
                    {item.result&&<div><dt>결과</dt><dd>{item.result}</dd></div>}
                  </dl>}
                </div>;
              })}
            </>}
          </section>;
        })}
        {!projects.length&&<p>문서에 포함할 경험을 선택해 주세요.</p>}
      </section>
      {isResume&&<section className={`doc-section${answers.some(answer=>answer.text.trim())?"":" doc-empty-section"}`}><h3>자기소개서</h3>
        {answers.filter(answer=>answer.text.trim()).map(answer=><div className="doc-essay-answer" key={answer.id}>
          <h4>{answer.question}</h4><p>{answer.text}</p>
        </div>)}
        {!answers.some(answer=>answer.text.trim())&&<p>문서 편집에서 경험 일화를 가져오거나 자기소개서를 작성할 수 있어요.</p>}
      </section>}
    </div>
  </article>;
}

function documentSkills(entries:PaperExperience[]) {
  return [...new Set(entries.flatMap(item=>item.tech??[]))];
}

function SkillTags({skills,label}:{skills:string[];label?:string}) {
  if(!skills.length)return null;
  return <ul className="doc-skill-tags" role="list" aria-label={label}>
    {skills.map(skill=><li key={skill}>{skill}</li>)}
  </ul>;
}

function EmploymentSection({profile,asOf}:{profile:ResumeProfile;asOf:string}){
  const careers=[...profile.careers].sort((a,b)=>Number(b.current)-Number(a.current)||b.start.localeCompare(a.start));
  const totalCareer=profileCareerDuration(careers,new Date(asOf));
  return <section className="doc-section doc-employment">
      <h3>경력 사항</h3>
      {totalCareer&&<p className="doc-total-career"><strong>총 경력</strong> {totalCareer}</p>}
      {careers.map((career,index)=><div className="doc-career" key={index}>
        <p className="doc-company"><strong>{career.company}</strong><span>{profileCareerPeriod(career)}{career.current?" · 재직 중":""}</span></p>
        {(career.position||career.role)&&<p>{[career.position,career.role].filter(Boolean).join(" · ")}</p>}
        {career.responsibilities&&<p>{career.responsibilities}</p>}
      </div>)}
    </section>;
}

function ResumeCredentials({profile}:{profile:ResumeProfile}){
  const education=[profile.education.school,profile.education.major,profile.education.gpa&&"학점 "+profile.education.gpa].filter(Boolean).join(" · ");
  return <>
    {education&&<section className="doc-section"><h3>최종학력</h3><p>{education}</p></section>}
    {([{title:"자격",entries:profile.certificates.map(entry=>[entry.name,entry.issuer,profileMonth(entry.earned)])},
       {title:"어학",entries:profile.languages.map(entry=>[entry.language,entry.test,entry.score,profileMonth(entry.earned)])},
       {title:"수상",entries:profile.awards.map(entry=>[entry.name,entry.issuer,profileMonth(entry.earned)])}])
      .filter(section=>section.entries.length>0).map(section=><section className="doc-section" key={section.title}>
        <h3>{section.title}</h3>
        {section.entries.map((entry,index)=><p key={index}>{entry.filter(Boolean).join(" · ")}</p>)}
      </section>)}
  </>;
}
