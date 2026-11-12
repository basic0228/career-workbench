"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, CircleHelp, Info, ClipboardList, Columns3, Code2, Copy, FileText, Folder, Layers3, LockKeyhole, Menu, Pencil, Plus, Search, Settings, Sparkles, Trash2, X } from "lucide-react";
import {z} from "zod";
import {useNotify} from "./notifications";
import DocumentManager from "./document-manager";
import VersionEditor from "./version-editor";
import ResumeProfileCard from "./resume-profile";
import ProjectGroupEditor from "./project-group-editor";
import ProjectManagementEditor from "./project-management-editor";
import {formatProjectPeriod} from "../data/project-periods";
import {personalProjectTech,projectKey,type ProjectTechnology} from "../data/project-technologies";
import EvidenceFiles, {fileUrl,uploadEvidenceFile} from "./evidence-files";
import DraftPrerequisite, {focusDraftInput} from "./draft-prerequisite";
import {evidenceFileLimit,isSupportedEvidenceFile} from "../data/evidence-files";
import EvidenceDraft from "./evidence-draft";
import ResumeWriting from "./resume-writing";
import EssayWriting from "./essay-writing";
import ExperienceIntake from "./experience-intake";
import EssayGuide from "./essay-guide";
import AccountMenu, { type WorkbenchAccount } from "./account-menu";
import {documentVersion,versionWording,type DocumentVersion} from "../data/documents";
import {essayDraft,resumeDraft} from "../data/experience-drafts";
import {hasReviewContent,reviewChecklist,reviewSnapshot} from "../data/experience-review";
import {projectGroups,type ProjectGroups} from "../data/project-groups";
import { experience, newExperience, questions, states, usage, versions, type Experience } from "../data/model";

const tracks = { list:"경험 목록", projects:"프로젝트 관리", intake:"경험 후보 찾기", compare:"이력서 비교", essays:"자소서 문항", review:"검증·보강", documents:"문서 만들기" };
type Track = keyof typeof tracks;
const recoverableDraft=experience.extend({
  title:z.string(),group:z.string(),project:z.string(),
  refs:z.array(z.object({label:z.string(),url:z.string()})).max(20),
  essays:z.array(experience.shape.essays.element.extend({question:z.string()})).max(20),
});
const recoveryData=z.object({draft:recoverableDraft,hadFiles:z.boolean()});
type Recovery=z.infer<typeof recoveryData>&{files?:File[]};

const navigation = [
  {id:"intake",icon:Sparkles},
  {id:"review",icon:ClipboardList},
  {id:"list",icon:Folder},
  {id:"projects",icon:Code2},
  {id:"compare",icon:Columns3},
  {id:"essays",icon:BookOpen},
  {id:"documents",icon:FileText},
] as const;
const storyFields = [["background","배경"],["requirements","고객 요구사항"],["problem","문제"],["action","내가 한 행동"],["result","확인 가능한 결과"]] as const;
const isPending = (item: Experience) => item.status !== "근거 확인" || !!item.improve.trim();

function Badge({value}: {value:string}) {
  return <span className={`badge ${["근거 확인","사용 중","재직 중"].includes(value)?"green":value==="진행 중"?"blue":value==="확인 필요"?"amber":""}`}>{value}</span>;
}

export default function Workbench({account,legacyLinks}: {
  account?:WorkbenchAccount;legacyLinks?:{saramin:string;wanted:string};
}) {
  const [items,setItems] = useState<Experience[]>([]);
  const [track,setTrack] = useState<Track>("list");
  const [group,setGroup] = useState("");
  const [query,setQuery] = useState("");
  const [status,setStatus] = useState("");
  const [collectionId,setCollectionId] = useState("");
  const [groupSettings,setGroupSettings] = useState<ProjectGroups|null>(null);
  const [groupEditor,setGroupEditor] = useState(false);
  const [projectFocus,setProjectFocus] = useState("");
  const [projectDirty,setProjectDirty] = useState(false);
  const [groupLoadError,setGroupLoadError] = useState(false);
  const [groupLoadAttempt,setGroupLoadAttempt] = useState(0);
  const [selected,setSelected] = useState("");
  const [detailTab,setDetailTab] = useState("story");
  const [deleteExperience,setDeleteExperience]=useState<Experience|null>(null);
  const [draft,setDraft] = useState<Experience|null>(null);
  const [attachmentDraft,setAttachmentDraft]=useState<{files:File[];onSaved?:()=>void;guided?:boolean}|null>(null);
  const [recovery,setRecovery]=useState<Recovery|null>(null);
  const baseline=useRef("");
  const listPosition=useRef({top:0,left:0});
  const tableScroll=useRef<HTMLDivElement>(null);
  const restoreList=useRef(false);
  const recoveryKey=account?"career-workbench:experience-draft:"+account.email:"";
  const dirty=!!draft&&(JSON.stringify(draft)!==baseline.current||!!attachmentDraft?.files.length);

  useEffect(()=>{
    if(!recoveryKey)return;
    try{
      const parsed=recoveryData.safeParse(JSON.parse(sessionStorage.getItem(recoveryKey)??"null"));
      if(parsed.success)setRecovery(parsed.data);
    }catch{}
  },[recoveryKey]);

  useEffect(()=>{
    if(!recoveryKey||!draft||!attachmentDraft?.guided||!dirty)return;
    try{
      sessionStorage.setItem(recoveryKey,JSON.stringify({draft,hadFiles:!!attachmentDraft.files.length}));
    }catch{}
  },[recoveryKey,draft,attachmentDraft,dirty]);

  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  const uploadedDraftFiles=useRef(new WeakMap<File,Experience["refs"][number]>());
  const [preview,setPreview] = useState(false);
  const [omitEssays,setOmitEssays]=useState(false);
  const [openComparisons,setOpenComparisons]=useState<string[]>([]);
  const [documentDirty,setDocumentDirty]=useState(false);
  const [busy,setBusy] = useState(false);
  const [ready,setReady] = useState(false);
  const [loadError,setLoadError] = useState("");
  const [error,setError] = useState("");
  const notify=useNotify();
  const [mode,setMode] = useState<"draft"|"original">("draft");
  const [question,setQuestion] = useState("");
  const [side,setSide] = useState(false);
  const [savedVersions,setSavedVersions] = useState<DocumentVersion[]>([]);
  const [versionEditor,setVersionEditor] = useState<DocumentVersion|null>(null);
  const [deleteVersion,setDeleteVersion] = useState<DocumentVersion|null>(null);
  const [versionsReady,setVersionsReady] = useState(false);
  const [versionsError,setVersionsError] = useState("");

  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/project-groups",{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error();
        return projectGroups.parse(await response.json());
      })
      .then(result=>{if(!controller.signal.aborted)setGroupSettings(result);})
      .catch(()=>{if(!controller.signal.aborted)setGroupLoadError(true);});
    return ()=>controller.abort();
  },[groupLoadAttempt]);

  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/document-versions",{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error();
        return documentVersion.array().parse(await response.json());
      })
      .then(result=>{setSavedVersions(result);setVersionsReady(true);})
      .catch(()=>{if(!controller.signal.aborted)setVersionsError("저장한 버전을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.");});
    return ()=>controller.abort();
  },[]);

  function addVersion() {
    const baseline=savedVersions[0];
    setVersionEditor({
      id:crypto.randomUUID(),kind:"resume",source:"master",title:"",headline:"",summary:"",
      name:baseline?.name??account?.name??"",company:baseline?.company??"",employment:baseline?.employment??"",
      contact:"",experienceIds:[],wording:{},revision:0,
    });
  }
  function acceptVersionDeletion(id:string) {
    setSavedVersions(previous=>previous.filter(version=>version.id!==id));
    setDeleteVersion(null);
    notify("이력서 버전을 삭제했습니다.");
  }
  function acceptVersion(version:DocumentVersion) {
    setSavedVersions(previous=>previous.some(v=>v.id===version.id)?previous.map(v=>v.id===version.id?version:v):[...previous,version]);
    setVersionEditor(null);
    setMode("draft");
    notify("이력서 버전을 저장했습니다.");
  }

  useEffect(()=>{
    let active=true;
    fetch("/api/experiences",{cache:"no-store"})
      .then(async (res)=>{if(!res.ok)throw Error();return await res.json() as Experience[];})
      .then((saved)=>{if(active){setItems(saved);setReady(true);}})
      .catch(()=>{if(active)setLoadError("저장된 기록을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.");});
    return ()=>{active=false;};
  },[]);
  const allGroups=[...new Set([...items.map(i=>i.group),...(groupSettings?.technologies.map(i=>i.group)??[])])];
  const item=items.find(i=>i.id===selected);
  const projectTechByKey=new Map(groupSettings?.technologies.map(entry=>[projectKey(entry),entry.tech]));
  const projectPeriodsByKey=new Map(groupSettings?.periods.map(entry=>[projectKey(entry),formatProjectPeriod(entry)]));
  const itemProjectTech=item&&projectTechByKey.get(projectKey(item));
  const itemDirectTech=item?personalProjectTech(item,itemProjectTech??[]):[];
  const collection=groupSettings?.groups.find(entry=>entry.id===collectionId);
  const visible=items.filter(i=>(!group||group===i.group)&&(!collection||collection.categories.includes(i.group))&&
    (!status||status===i.status)&&(!query||[i.title,i.project,i.group,i.skills,i.tech.join(" "),projectTechByKey.get(projectKey(i))?.join(" "),i.action].join(" ").toLowerCase().includes(query.trim().toLowerCase())));
  const displayed=track==="review"?visible.filter(isPending):visible;

  function go(next:Track, nextGroup="", nextCollection="", initialProject="") {
    if(track==="projects"&&projectDirty&&next!=="projects"&&!window.confirm("프로젝트의 변경사항을 버리고 이동할까요?"))return;
    if(next==="projects"&&track!=="projects")setProjectFocus(initialProject);
    if(track==="documents"&&documentDirty&&!window.confirm("문서의 변경사항을 버리고 이동할까요?"))return;
    setOpenComparisons([]);
    setTrack(next);setGroup(nextGroup);setCollectionId(nextCollection);setSelected("");setQuery("");setStatus("");setQuestion("");setSide(false);
    window.scrollTo(0,0);
  }
  function acceptProjectGroups(value:ProjectGroups) {
    if(collectionId&&!value.groups.some(entry=>entry.id===collectionId))go("list");
    setGroupSettings(value);setGroupEditor(false);notify("프로젝트 그룹 설정을 저장했습니다.");
  }
  useLayoutEffect(()=>{
    if(selected||!restoreList.current)return;
    restoreList.current=false;
    window.scrollTo(0,listPosition.current.top);
    if(tableScroll.current)tableScroll.current.scrollLeft=listPosition.current.left;
  },[selected]);

  function detail(id:string, tab="story") {
    if(!selected)listPosition.current={top:window.scrollY,left:tableScroll.current?.scrollLeft??0};
    setSelected(id);setDetailTab(tab);window.scrollTo(0,0);
  }
  function returnToList(){
    restoreList.current=true;
    setSelected("");
  }
  function edit(value:Experience) {baseline.current=JSON.stringify(value);setDraft(structuredClone(value));setAttachmentDraft(null);setPreview(false);setError("");}
  function clearRecovery(){
    setRecovery(null);
    if(recoveryKey)try{sessionStorage.removeItem(recoveryKey);}catch{}
  }
  function startExperience(group=""){
    if(recovery&&!window.confirm("임시저장한 경험을 지우고 새로 작성할까요?"))return;
    clearRecovery();
    edit(newExperience(group));
    setAttachmentDraft({files:[],guided:true});
  }
  function resumeExperience(){
    if(!recovery)return;
    edit(recovery.draft);
    baseline.current="";
    setAttachmentDraft({files:recovery.files??[],guided:true});
    if(recovery.hadFiles&&!recovery.files?.length)
      notify("임시저장한 내용을 열었어요. 새로 선택했던 파일은 다시 첨부해 주세요.","info");
  }
  function closeExperience(){
    if(!draft||busy)return;
    if(dirty){
      if(attachmentDraft?.guided){
        if(!window.confirm("작성한 내용을 임시저장하고 닫을까요?"))return;
        setRecovery({draft,hadFiles:!!attachmentDraft.files.length,files:attachmentDraft.files});
      }else if(!window.confirm("저장하지 않은 변경사항을 버릴까요?"))return;
    }
    setDraft(null);setAttachmentDraft(null);
  }
  async function copy(value:string) {
    try {await navigator.clipboard.writeText(value);notify("문장을 복사했습니다.");}
    catch {notify("자동 복사에 실패했어요. 문장을 선택해 직접 복사해 주세요.","error");}
  }
  function reviewDraft(action:"preview"|"next"|"skip") {
    if(!draft)return false;
    if(draft.refs.length+(attachmentDraft?.files.length??0)>20){
      setError("근거 링크와 파일을 합쳐 20개까지 연결할 수 있어요.");return false;
    }
    const parsed=experience.safeParse(action==="preview"?draft:{...draft,essays:[]});
    if(!parsed.success){setError("필수 입력값, 글자 수와 근거 링크 형식을 확인해 주세요.");return false;}
    setDraft(action==="preview"?parsed.data:{...parsed.data,essays:draft.essays});
    setOmitEssays(action==="skip");
    setError("");setPreview(action!=="next");
    return true;
  }
  async function save() {
    if (!draft || !preview || busy) return;
    setBusy(true);setError("");
    try {
      const refs=[...draft.refs];
      const pending=attachmentDraft?.files.filter(file=>{
        const cached=uploadedDraftFiles.current.get(file);
        return !cached||!refs.some(ref=>ref.url===cached.url);
      })??[];
      if(refs.length+pending.length>20)throw Error("근거 링크와 파일을 합쳐 20개까지 연결할 수 있어요. 편집으로 돌아가 근거를 정리해 주세요.");
      for(const file of pending){
        let ref=uploadedDraftFiles.current.get(file);
        if(!ref){
          const uploaded=await uploadEvidenceFile(file);
          ref={label:uploaded.name,url:fileUrl(uploaded.id)};
          uploadedDraftFiles.current.set(file,ref);
        }
        refs.push(ref);
      }
      const res=await fetch("/api/experiences",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...draft,refs,essays:omitEssays?[]:draft.essays})});
      const response=await res.json();
      if(!res.ok) throw Error((response as {error?:string}).error||"저장하지 못했습니다.");
      const value=experience.parse(response);
      setItems(prev=>prev.some(i=>i.id===value.id)?prev.map(i=>i.id===value.id?value:i):[value,...prev]);
      if(attachmentDraft?.guided)clearRecovery();
      if(attachmentDraft?.onSaved){attachmentDraft.onSaved();go("list");}
      setAttachmentDraft(null);
      setDraft(null);notify("경험을 저장했습니다.");detail(value.id);
    } catch (err) {setError(err instanceof Error?err.message:"저장하지 못했습니다.");}
    finally {setBusy(false);}
  }

  return <div className="shell">
    {side&&<button className="side-screen" aria-label="메뉴 닫기" onClick={()=>setSide(false)}/>}
    <aside id="workbench-sidebar" className={`sidebar ${side?"open":""}`}>
      <button className="brand" onClick={()=>go("list")}><span className="brand-icon"><Layers3 size={22}/></span><span>경력 작업실<small>CAREER WORKBENCH</small></span></button>
      <div className="nav-label">작업 공간</div>
      <nav aria-label="작업 공간">{navigation.filter(({id})=>id!=="intake"||!!legacyLinks).map(({id,icon:Icon})=><button key={id} onClick={()=>go(id)} className={track===id&&!group&&!collection?"active":""}><Icon size={18}/>{tracks[id]}{track===id&&!group&&!collection&&<ChevronRight size={15} className="nav-arrow"/>}</button>)}</nav>
      <div className="nav-label projects-label">
        <span>프로젝트</span>
        <button type="button" className="icon project-group-settings" title="프로젝트 그룹 설정" aria-label="프로젝트 그룹 설정"
          disabled={!groupSettings} onClick={()=>{setSide(false);setGroupEditor(true);}}><Settings size={17}/></button>
      </div>
      <nav aria-label="프로젝트">{allGroups.map((g,i)=><button key={g} className={group===g?"active":""} onClick={()=>go("list",g)}><span className={`dot tone${i%5}`}/>{g}</button>)}
        {groupSettings?.groups.map(entry=><button key={entry.id} className={collectionId===entry.id?"active":""}
          onClick={()=>go("list","",entry.id)}><Layers3 size={17}/><span>{entry.name} 모아보기</span></button>)}
        {groupLoadError&&<button type="button" onClick={()=>{setGroupLoadError(false);setGroupLoadAttempt(value=>value+1);}}>프로젝트 설정 다시 불러오기</button>}
      </nav>
      <div className="side-foot"><LockKeyhole size={16}/><span>개인 작업 공간<small>본인만 열람 가능</small></span></div>
    </aside>
    <main className="main">
      <header className="top"><div className="crumb"><button className="icon mobile-menu" aria-label="메뉴" aria-expanded={side} aria-controls="workbench-sidebar" onClick={()=>setSide(true)}><Menu size={22}/></button><span>작업 공간</span><ChevronRight size={14}/><strong>{item?"경험 상세":collection?.name??tracks[track]}</strong></div>
        <div className="top-actions"><div className="top-private"><LockKeyhole size={14}/> 비공개</div>
          {account&&<AccountMenu account={account}/>}
        </div></header>
      <div className="page">
      {track==="list"&&recovery&&!draft&&<div className="experience-recovery">
        <span>임시저장 · <strong>{recovery.draft.title.trim()||"제목 없는 경험"}</strong></span>
        <button type="button" className="quiet" disabled={!ready} onClick={resumeExperience}>이어서 작성 <ArrowRight size={14}/></button>
      </div>}
      {loadError&&<p className="alert" role="alert">{loadError}</p>}
      {versionsError&&(track==="compare"||track==="documents")&&<p className="alert" role="alert">{versionsError}</p>}
      {legacyLinks&&<div hidden={track!=="intake"}><ExperienceIntake items={items} ready={ready} active={track==="intake"} onBatchSaved={value=>setItems(previous=>previous.some(item=>item.id===value.id)?previous.map(item=>item.id===value.id?value:item):[value,...previous])} onApply={(value,files,onSaved)=>{
        edit(value);setAttachmentDraft({files,onSaved});
      }}/></div>}
      {track==="intake"?null:track==="projects"?
        (groupSettings&&ready?<ProjectManagementEditor settings={groupSettings} items={items} initialProject={projectFocus}
          onDirtyChange={setProjectDirty} onSave={(value,moved)=>{
            setGroupSettings(value);
            const byId=new Map(moved.map(item=>[item.id,item]));
            if(byId.size)setItems(previous=>previous.map(item=>byId.get(item.id)??item));
            notify(moved.length?`프로젝트 정보를 저장하고 경험 ${moved.length}개를 옮겼습니다.`:"프로젝트 정보를 저장했습니다.");
          }}/>:<div className="panel"><h1>프로젝트 관리</h1>
          {groupLoadError?<button type="button" className="outline" onClick={()=>{setGroupLoadError(false);setGroupLoadAttempt(value=>value+1);}}>프로젝트 설정 다시 불러오기</button>
            :<p role="status">{loadError?"경험 데이터를 새로고침해 주세요.":"프로젝트를 불러오는 중이에요."}</p>}</div>)
        :track==="documents"?<DocumentManager items={items} projectTechnologies={groupSettings?.technologies} projectPeriods={groupSettings?.periods} ready={ready} versionsReady={versionsReady} saved={savedVersions} onDirtyChange={setDocumentDirty} onManage={()=>go("compare")}/>:item ? <>
        <button className="quiet back" onClick={returnToList}><ArrowLeft size={16}/> {tracks[track]}로 돌아가기</button>
        <div className="detail-head"><div><div className="eyebrow">EXPERIENCE / {item.id.length<5?item.id:"NEW"}</div><h1>{item.title}</h1><p>{item.project} <span className="separator">·</span> {projectPeriodsByKey.get(projectKey(item))||"프로젝트 기간 확인 필요"}</p></div><div className="experience-detail-actions">
          <button className="primary" disabled={!ready} onClick={()=>edit(item)}><Pencil size={16}/> 경험 수정</button>
          <button type="button" className="icon version-delete" title="경험 삭제" aria-label="경험 삭제" disabled={!ready} onClick={()=>setDeleteExperience(item)}><Trash2 size={18}/></button>
        </div></div>
        <div className="details-meta"><Badge value={item.status}/><span>마지막 수정 {item.updated}</span></div>
        <div className="details-meta"><strong>프로젝트 사용 기술</strong>
          {itemProjectTech?.length?itemProjectTech.map(tech=><span key={tech} className="tag">{tech}</span>):<span>{itemProjectTech?"등록된 기술 없음":"확인 필요"}</span>}
          <button type="button" className="quiet" disabled={!groupSettings||!ready} onClick={()=>go("projects","","",projectKey(item))}><Settings size={14}/> 프로젝트 정보 관리</button>
        </div>
        {itemDirectTech.length>0&&<div className="details-meta"><strong>직접 사용한 기술</strong>
          {itemDirectTech.map(tech=><span key={tech} className="tag">{tech}</span>)}
        </div>}
        <div className="tabbar" aria-label="상세 항목">{[["story","경험과 근거"],["resume","이력서 문장"],["essay","자소서 일화"]].map(([key,label])=><button key={key} className={key===detailTab?"active":""} onClick={()=>setDetailTab(key)}>{label}</button>)}</div>
        {detailTab==="story"&&<div className="detail-grid"><section className="panel steps"><h2>경험의 흐름</h2>{storyFields.map(([key,label],i)=><div className="step" key={key}><span>{String(i+1).padStart(2,"0")}</span><div><h3>{label}</h3><p>{item[key]||"확인 필요"}</p></div></div>)}</section>
          <div className="stack"><section className="panel"><h2><FileText size={18}/> 근거와 위치</h2><p className="pre">{item.location||"확인 필요"}</p>{item.refs.map((r,i)=><a key={i} className="reference" href={r.url} target="_blank" rel="noreferrer">{r.label}<ArrowUpRight size={15}/></a>)}</section>
          <section className="panel"><h2><CircleHelp size={18}/> 보강할 내용</h2><p className="pre">{item.improve||"등록된 보강 항목이 없습니다."}</p></section></div></div>}
        {detailTab==="resume"&&<><section className="panel master-line"><h2>기본 문장</h2><p className="pre">{item.resume||"문장 확인 필요"}</p>{item.resume&&<button className="outline" onClick={()=>copy(item.resume)}><Copy size={15}/> 복사</button>}</section><div className="version-grid">{savedVersions.map(version=>{
          const wording=versionWording(version,item);
          if(!wording)return null;
          return <section className="panel" key={version.id}><h2>{version.title}</h2>{wording.usage&&<Badge value={wording.usage}/>}
            <h3>재사용 초안</h3><p className="pre">{wording.draft||"초안 미작성"}</p>
            {wording.draft&&<button className="quiet" onClick={()=>copy(wording.draft)}><Copy size={15}/> 초안 복사</button>}
            <h3>실제 사용 문구</h3><p className="pre">{wording.original||"확인 필요"}</p>
          </section>;
        })}</div></>}
        {detailTab==="essay"&&<div className="stack">{item.essays.length?item.essays.map((e,i)=><section className="panel" key={i}><div className="section-line"><h2>{e.question}</h2><Badge value={e.usage}/></div><p className="pre">{e.text||"일화 미작성"}</p>{e.text&&<button className="outline" onClick={()=>copy(e.text)}><Copy size={15}/> 일화 복사</button>}</section>):<Empty>연결된 자소서 문항이 없습니다. 경험 수정에서 문항과 일화를 추가할 수 있습니다.</Empty>}</div>}
      </> : <>
        {track==="list"&&!group&&!collection?<section className="hero"><div className="hero-inner"><div className="eyebrow"><span/> CAREER WORKSPACE</div><h1>경력 작업실</h1><p>프로젝트 근거부터 직무별 이력서와 자기소개서까지.</p><div className="hero-actions"><button className="primary" onClick={()=>go("compare")}>이력서 비교하기 <ArrowRight size={16}/></button><button className="outline" disabled={!ready} onClick={()=>startExperience()}><Plus size={16}/> 경험 추가</button></div></div><HeroArt/></section>:<div className="section-head"><div><div className="eyebrow">{track==="list"?"PROJECT ARCHIVE":track==="compare"?"RESUME VERSIONS":track==="essays"?"COVER LETTER":"EVIDENCE REVIEW"}</div><h1>{group||(collection?.name??tracks[track])}</h1><p>{track==="compare"?"같은 경험의 직무별 표현과 실제 사용 문구를 나란히 확인하세요.":track==="essays"?"문항별로 일화를 찾아 활용 상태를 추적하세요.":track==="review"?"진행 중인 기능과 근거를 더 확인할 항목을 모았습니다.":collection?collection.categories.join(" · "):"프로젝트의 경험과 근거를 확인하세요."}</p></div>{track==="list"&&<button className="primary" disabled={!ready} onClick={()=>startExperience(group||(collection?.categories.length===1?collection.categories[0]:""))}><Plus size={17}/> 경험 추가</button>}{track==="compare"&&<button className="primary" disabled={!ready||!versionsReady} onClick={addVersion}><Plus size={17}/> 버전 추가</button>}</div>}
        {track==="list"&&!group&&!collection&&<div className="metrics">
          <button onClick={()=>document.getElementById("experience-list")?.scrollIntoView({behavior:"smooth"})}><span className="metric-icon violet"><Folder size={20}/></span><span><small>등록 경험</small><strong>{items.length}<em>건</em></strong></span><ArrowDown size={15} className="metric-arrow"/></button>
          <button onClick={()=>go("compare")}><span className="metric-icon cyan"><Columns3 size={20}/></span><span><small>이력서 버전</small><strong>{versionsReady?savedVersions.length:"–"}<em>종</em></strong></span><ArrowUpRight size={15} className="metric-arrow"/></button>
          <button onClick={()=>go("review")}><span className="metric-icon gold"><ClipboardList size={20}/></span><span><small>검증·보강 항목</small><strong>{items.filter(isPending).length}<em>건</em></strong></span><ArrowUpRight size={15} className="metric-arrow"/></button>
        </div>}
        {track==="compare"&&<>
          <ResumeProfileCard legacy={!!legacyLinks}/>
          <div className="version-grid four">{savedVersions.map(v=>{
            const preset=versions.find(entry=>entry.key===v.id);
            const title=preset&&v.revision===0?preset.title:v.title;
            const lastWord=title.match(/[^\s·]+$/u)?.[0]??title;
            const trailingWord=Array.from(lastWord).length<=5?lastWord:"";
            return <article className="panel" key={v.id}><div className="eyebrow">{preset?.platform??"내 버전"}</div>
              <h2 className="version-card-heading" aria-label={title}>
                {title.slice(0,title.length-trailingWord.length)}<wbr/><span className="version-title-end">
                  {trailingWord&&<span className="version-title-word">{trailingWord}</span>}
                  <span className="version-actions">
                    <button type="button" className="icon" title="버전 편집" aria-label={v.title+" 편집"} disabled={!ready} onClick={()=>setVersionEditor(v)}><Pencil size={17}/></button>
                    <button type="button" className="icon version-delete" title="버전 삭제" aria-label={v.title+" 삭제"} onClick={()=>setDeleteVersion(v)}><Trash2 size={17}/></button>
                  </span>
                </span>
              </h2>
              <p>{preset&&v.revision===0?preset.focus:v.headline||v.experienceIds.length+"개 경험"}</p>
            </article>;
          })}</div>
          {versionsReady&&!savedVersions.length&&<Empty>등록된 버전이 없습니다. 기본 문장을 활용해 새 버전을 추가할 수 있습니다.</Empty>}
          <div className="comparison-note"><div>기존 플랫폼 문구는 직접 확인 후 기록하세요. 원본이 비어 있으면 <strong>확인 필요</strong>로 표시됩니다.</div>{legacyLinks&&<div className="source-links"><a href={legacyLinks.saramin} target="_blank" rel="noreferrer">사람인 원본 <ArrowUpRight size={14}/></a><a href={legacyLinks.wanted} target="_blank" rel="noreferrer">원티드 원본 <ArrowUpRight size={14}/></a></div>}</div>
          <div className="tabbar"><button className={mode==="draft"?"active":""} onClick={()=>setMode("draft")}>재사용 초안</button><button className={mode==="original"?"active":""} onClick={()=>setMode("original")}>실제 사용 문구</button></div>
        </>}
        {track==="essays"&&<EssayGuide/>}
        <section className="panel table-panel" id="experience-list">
          <div className="table-bar"><div><h2>{track==="compare"?"버전별 표현":track==="essays"?"문항별 활용 현황":track==="review"?"검증 대기 및 보강":"프로젝트 경험"} <span className="counter">{track==="essays"?displayed.flatMap(i=>i.essays).filter(e=>!question||e.question===question).length:displayed.length}</span></h2></div>
            <div className="filters"><label className="search"><Search size={17}/><input aria-label="경험 검색" value={query} onChange={e=>setQuery(e.target.value)} placeholder="경험 검색"/></label>
              {track==="essays"?<select aria-label="자소서 문항" value={question} onChange={e=>setQuestion(e.target.value)}><option value="">전체 문항</option>{[...new Set([...questions,...items.flatMap(i=>i.essays.map(e=>e.question))])].map(q=><option key={q}>{q}</option>)}</select>:<select aria-label="검증 상태" value={status} onChange={e=>setStatus(e.target.value)}><option value="">모든 상태</option>{states.map(s=><option key={s}>{s}</option>)}</select>}
            </div></div>
          {track==="compare"&&displayed.length>0&&<div className="mobile-comparison">
            {displayed.map(item=><details className="mobile-compare-item" key={item.id} open={openComparisons.includes(item.id)}
              onToggle={event=>{
                const open=event.currentTarget.open;
                setOpenComparisons(current=>open===current.includes(item.id)?current:open?[...current,item.id]:current.filter(id=>id!==item.id));
              }}>
              <summary><span>{item.title}<small>{item.group}</small></span><ChevronRight size={17} aria-hidden="true"/></summary>
              <div className="mobile-compare-content">
                <button className="quiet" type="button" onClick={()=>detail(item.id,"resume")}>경험 상세 <ChevronRight size={14}/></button>
                <MobileSentence title="기본 문장" sentence={item.resume} empty="문장 없음" copy={copy}/>
                {savedVersions.map(version=>{
                  const wording=versionWording(version,item);
                  return <MobileSentence key={version.id} title={version.title} sentence={wording?.[mode]}
                    empty={!wording?"미포함":mode==="original"?"확인 필요":"문장 없음"} usage={wording?.usage} copy={copy}/>;
                })}
              </div>
            </details>)}
          </div>}
          <div className={track==="compare"&&displayed.length?"table-scroll desktop-comparison":"table-scroll"} ref={tableScroll} tabIndex={0} aria-label="경험 표">
          {track==="compare" ? <table className="compare-table" style={{minWidth:375+savedVersions.length*185}}>
            <thead><tr><th>경험</th><th>기본 문장</th>{savedVersions.map(v=><th key={v.id}>{v.title}</th>)}</tr></thead>
            <tbody>{displayed.map(i=><tr key={i.id}>
              <td><button className="title-button" onClick={()=>detail(i.id,"resume")}>{i.title}</button><small>{i.group}</small></td>
              <td><p className="pre">{i.resume||"—"}</p>{i.resume&&<button className="icon" aria-label="기본 문장 복사" onClick={()=>copy(i.resume)}><Copy size={15}/></button>}</td>
              {savedVersions.map(v=>{
                const wording=versionWording(v,i);
                if(!wording)return <td key={v.id}><small>미포함</small></td>;
                const sentence=wording[mode];
                return <td key={v.id}><p className="pre">{sentence||(mode==="original"?"확인 필요":"—")}</p>
                  <div className="cell-actions">{wording.usage&&<Badge value={wording.usage}/>}
                    {sentence&&<button className="icon" aria-label={v.title+" 문장 복사"} onClick={()=>copy(sentence)}><Copy size={15}/></button>}
                  </div></td>;
              })}
            </tr>)}</tbody></table>
          : track==="essays" ? <table><thead><tr><th>문항</th><th>연결 경험</th><th>활용 여부</th><th>일화</th></tr></thead><tbody>{displayed.flatMap(i=>i.essays.filter(e=>!question||e.question===question).map((e,index)=><tr key={i.id+index}><td>{e.question}</td><td><button className="title-button" onClick={()=>detail(i.id,"essay")}>{i.title}</button><small>{i.group}</small></td><td><Badge value={e.usage}/></td><td><button className="quiet" onClick={()=>detail(i.id,"essay")}>일화 보기 <ChevronRight size={15}/></button></td></tr>))}</tbody></table>
          : <table><thead><tr><th>경험</th><th>프로젝트</th><th>검증 상태</th><th>{track==="review"?"보강할 내용":"마지막 수정"}</th><th aria-label="상세"/></tr></thead>
            <tbody>{displayed.map(i=><tr key={i.id}><td><button className="title-button" onClick={()=>detail(i.id)}>{i.title}</button><small>{i.skills||projectPeriodsByKey.get(projectKey(i))}</small></td><td><span className="project-cell"><span className={`dot tone${allGroups.indexOf(i.group)%5}`}/>{i.group}</span></td><td><Badge value={i.status}/></td><td className={track==="review"?"review-note":"date-cell"}>{track==="review"?i.improve||"진행 상태 확인":i.updated}</td><td><button className="icon" aria-label={i.title+" 상세"} onClick={()=>detail(i.id)}><ChevronRight size={17}/></button></td></tr>)}</tbody></table>}
          {(!displayed.length||(track==="essays"&&!displayed.some(i=>i.essays.some(e=>!question||e.question===question))))&&<Empty>{query.trim()||status||question?<><p>조건에 맞는 기록이 없어요.</p>
            <button className="quiet" type="button" onClick={()=>{setQuery("");setStatus("");setQuestion("");}}>검색·필터 초기화</button>
          </>:track==="review"?"검증하거나 보강할 경험이 없어요.":track==="essays"?"등록한 자소서 일화가 없어요.":"표시할 경험이 없어요."}</Empty>}
          </div>
        </section>
      </>}
      <footer>CAREER WORKBENCH <span>·</span> 개인 경력 아카이브</footer>
      </div>
    </main>
    {draft&&<Editor draft={draft} setDraft={setDraft} preview={preview} omitEssays={omitEssays} onReview={reviewDraft} onBack={()=>{setPreview(false);setError("");}} onClose={closeExperience} onSave={save} busy={busy} error={error} groups={allGroups} experiences={items} managedProjects={groupSettings?.technologies??[]} projectTech={projectTechByKey.get(projectKey(draft))} projectPeriod={projectPeriodsByKey.get(projectKey(draft))} activeVersions={savedVersions} pendingFiles={attachmentDraft?.files} guided={attachmentDraft?.guided} onSelectPending={files=>setAttachmentDraft(previous=>previous?{...previous,files}:null)}
      onRemovePending={file=>setAttachmentDraft(previous=>previous?{...previous,files:previous.files.filter(item=>item!==file)}:null)}/>}
    {versionEditor&&<VersionEditor initial={versionEditor} items={items} versions={savedVersions} onClose={()=>setVersionEditor(null)} onSave={acceptVersion}/>}
    {deleteVersion&&<RecordDelete record={deleteVersion} kind="version" onClose={()=>setDeleteVersion(null)} onDelete={acceptVersionDeletion}/>}
    {deleteExperience&&<RecordDelete record={deleteExperience} kind="experience" onClose={()=>setDeleteExperience(null)} onDelete={id=>{
      setItems(previous=>previous.filter(item=>item.id!==id));
      setDeleteExperience(null);
      if(recovery?.draft.id===id)clearRecovery();
      returnToList();
      notify("경험을 삭제했어요.");
    }}/>}
    {groupEditor&&groupSettings&&<ProjectGroupEditor initial={groupSettings} categories={allGroups}
      onClose={()=>setGroupEditor(false)} onSave={acceptProjectGroups}/>}
  </div>;
}

function MobileSentence({title,sentence,empty,usage,copy}:{
  title:string;sentence?:string;empty:string;usage?:string|null;copy:(value:string)=>void;
}){
  return <section className="mobile-compare-sentence">
    <div><h3>{title}</h3>{usage&&<Badge value={usage}/>}
      {sentence&&<button type="button" className="icon" aria-label={title+" 복사"} onClick={()=>copy(sentence)}><Copy size={15}/></button>}
    </div>
    <p className="pre">{sentence||empty}</p>
  </section>;
}

function Empty({children}:{children:ReactNode}) {return <div className="empty">{children}</div>;}

function RecordDelete({record,kind,onClose,onDelete}:{
  record:Pick<Experience,"id"|"title"|"revision">;kind:"experience"|"version";onClose:()=>void;onDelete:(id:string)=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{dialog.current?.showModal();},[]);

  const deletingExperience=kind==="experience";
  const label=deletingExperience?"경험":"이력서 버전";
  const failure=label+"을 삭제하지 못했어요.";

  async function remove() {
    if(busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch(deletingExperience?"/api/experiences":"/api/document-versions",{
        method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:record.id,revision:record.revision}),
      });
      const result=await response.json();
      if(!response.ok)throw Error((result as {error?:string}).error??failure);
      onDelete(record.id);
    }catch(err){setError(err instanceof Error?err.message:failure);}
    finally{setBusy(false);}
  }

  return <dialog ref={dialog} className="editor" aria-labelledby="record-delete-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="editor-head"><div><h2 id="record-delete-title">{label} 삭제</h2><p>{record.title}</p></div></div>
    <div className="editor-body">
      <p>{deletingExperience?"이 경험과 연결된 이력서 문장·자소서 일화를 작업실 목록에서 제거합니다. 이미 저장한 문서와 업로드한 근거 파일은 보존됩니다.":"이 버전을 비교표와 문서 만들기에서 제거합니다. 경험과 기본 문장은 그대로 사용할 수 있습니다."}</p>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button type="button" className="outline" disabled={busy} onClick={onClose}>취소</button>
        <button type="button" className="primary version-delete-confirm" disabled={busy} onClick={remove}><Trash2 size={15}/> {busy?"삭제 중":deletingExperience?"경험 삭제":"버전 삭제"}</button>
      </div>
    </div>
  </dialog>;
}

function HeroArt() {
  return <svg className="hero-art" viewBox="0 0 375 236" fill="none" aria-hidden="true">
    <defs><pattern id="dots" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.2" fill="#B1A9EF"/></pattern><linearGradient id="paper" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#F6F2FF"/></linearGradient></defs>
    <circle cx="239" cy="116" r="113" fill="#E2DBFD"/><circle cx="239" cy="116" r="86" stroke="#C8BDF6" strokeDasharray="4 6"/>
    <path d="M30 130h74v77H30zM275 17h83v65h-83z" fill="url(#dots)" opacity=".65"/>
    <g transform="translate(201 51) rotate(12)"><rect width="114" height="139" rx="13" fill="#B3A4F0"/><path d="M20 28h74m-74 16h53m-53 17h68m-68 17h48" stroke="#E8E0FF" strokeWidth="4" strokeLinecap="round"/></g>
    <g transform="translate(117 43) rotate(-8)"><rect x="2" y="6" width="144" height="152" rx="14" fill="#BBB0EA" opacity=".4"/><rect width="144" height="152" rx="14" fill="url(#paper)" stroke="#D4CAF7"/><rect x="17" y="19" width="29" height="29" rx="8" fill="#6B55D9"/><path d="M25 26h13v15H25zm3 5h7m-7 4h7" stroke="#fff" strokeWidth="1.3"/><path d="M57 26h64m-64 12h46M18 65h104M18 78h85" stroke="#B5A8E7" strokeWidth="4" strokeLinecap="round"/><rect x="17" y="96" width="110" height="37" rx="8" fill="#ECE7FA"/><path d="m26 116 4 4 7-8m10 4h66" stroke="#765EDC" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"/></g>
    <rect x="279" y="151" width="61" height="47" rx="11" fill="#6650D1"/><path d="M293 165h32m-16 0v19m-16-10h32m-32-9v19h32v-19" stroke="white" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="M83 73v19m-9-9h19m246 26v16m-8-8h16" stroke="#8D7AE0" strokeWidth="2" strokeLinecap="round"/><circle cx="104" cy="189" r="5" fill="#8D7AE0"/>
  </svg>;
}

const experienceExamples={
  title:"예: 외부 API 연계 실패 처리 개선",
  group:"예: 우즈베키스탄 국회",
  project:"예: 의사중계 포털 구축",
  skills:"예: 인터페이스 설계, 장애 대응, 협력사 조율",
  background:"예: 회의 자료를 외부 시스템으로 전달하는 기능을 개발했습니다.",
  requirements:"예: 연계가 실패해도 운영자가 상태를 확인하고 재처리할 수 있어야 했습니다.",
  problem:"예: 오류 원인이 이력에 남지 않아 재처리 대상을 구분하기 어려웠습니다.",
  action:"예: 실패 응답을 유형별로 분류하고, 요청 ID와 처리 상태를 이력에 남겼습니다.",
  result:"예: 통합 테스트에서 실패 이력 조회와 재처리 시나리오를 확인했습니다.",
  resume:"예: 외부 API 실패 이력과 재처리 흐름을 구현해 운영자가 요청 상태를 확인할 수 있도록 개발.",
} satisfies Partial<Record<keyof Experience,string>>;

function Editor({draft,setDraft,preview,omitEssays,onReview,onBack,onClose,onSave,busy,error,groups,experiences,managedProjects,projectTech,projectPeriod,activeVersions,pendingFiles,guided=false,onSelectPending,onRemovePending}:{
  draft:Experience;setDraft:(item:Experience|((previous:Experience|null)=>Experience|null))=>void;preview:boolean;omitEssays:boolean;onReview:(action:"preview"|"next"|"skip")=>boolean;
  onBack:()=>void;onClose:()=>void;onSave:()=>void;busy:boolean;error:string;groups:string[];experiences:Experience[];managedProjects:ProjectTechnology[];projectTech?:ProjectTechnology["tech"];projectPeriod?:string;activeVersions:DocumentVersion[];
  pendingFiles?:File[];guided?:boolean;onSelectPending:(files:File[])=>void;onRemovePending:(file:File)=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [step,setStep]=useState(guided?1:2);
  const editingExisting=!guided&&experiences.some(item=>item.id===draft.id);
  const separated=guided||editingExisting;
  const sections=["근거 준비","경험 작성","이력서 문장과 버전","자기소개서 작성"];
  const evidenceStep=step===1;
  const resumeStep=step===3;
  const essayStep=step===4;
  const storyStep=step===2;
  const legacyVersions=versions.flatMap(preset=>{
    const active=activeVersions.find(version=>version.id===preset.key);
    return active?[{key:preset.key,title:active.title}]:[];
  });
  const latestDraft=useRef(draft);
  const reviewRequest=useRef<AbortController|null>(null);
  const [geminiAvailable,setGeminiAvailable]=useState(false);
  const [checking,setChecking]=useState(false);
  const notify=useNotify();
  const hasDraftSource=!!(draft.action.trim()||draft.result.trim());
  const resumeHasRoom=!draft.resume.trim()||legacyVersions.some(version=>!draft.variants[version.key].draft.trim());
  const essayHasRoom=!draft.essays.length||draft.essays.some(entry=>!entry.text.trim());
  const attachmentCount=draft.refs.length+(pendingFiles?.length??0);
  const canReview=hasReviewContent(reviewSnapshot(draft));
  const draftInputHint="행동이나 결과를 하나 이상 입력하면 채울 수 있어요.";
  const directTech=personalProjectTech(draft,projectTech??[]);
  const projectNames=[...new Set([...experiences,...managedProjects].filter(item=>item.group.trim()===draft.group.trim()).map(item=>item.project))];
  useEffect(()=>{latestDraft.current=draft;},[draft]);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/experience-review",{cache:"no-store",signal:controller.signal})
      .then(async response=>response.ok?await response.json() as {gemini?:boolean}:null)
      .then(result=>{if(!controller.signal.aborted)setGeminiAvailable(result?.gemini===true);})
      .catch(()=>{});
    return ()=>{controller.abort();reviewRequest.current?.abort();};
  },[]);
  useEffect(()=>{
    if(preview||essayStep)reviewRequest.current?.abort();
  },[preview,essayStep]);

  async function suggestReview(useGemini:boolean) {
    if(reviewRequest.current)return;
    const snapshot=reviewSnapshot(draft);
    if(!hasReviewContent(snapshot)){
      notify("검토할 경험을 먼저 입력해 주세요.","info");
      return;
    }
    const request=new AbortController();
    reviewRequest.current=request;
    setChecking(true);
    try{
      let suggestion=reviewChecklist(snapshot);
      if(useGemini){
        const response=await fetch("/api/experience-review",{
          method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(snapshot),signal:request.signal,
        });
        const result=await response.json() as {text?:string;error?:string};
        if(!response.ok||!result.text)throw Error(result.error??"Gemini 검토를 완료하지 못했습니다.");
        suggestion=result.text;
      }
      if(request.signal.aborted)return;
      const current=latestDraft.current;
      if(JSON.stringify(reviewSnapshot(current))!==JSON.stringify(snapshot)){
        notify("경험 내용이 바뀌었어요. 다시 검토해 주세요.","info");
        return;
      }
      const existing=current.improve.trim();
      const additions=suggestion.split("\n").filter(line=>line.trim()&&!existing.split("\n").includes(line));
      const combined=[existing,additions.join("\n")].filter(Boolean).join("\n");
      if(combined.length>12000){notify("보강 메모를 줄인 뒤 다시 검토해 주세요.","error");return;}
      if(!additions.length){notify("새로 추가할 보강 항목이 없어요.","info");return;}
      setDraft(previous=>previous?{...previous,improve:combined}:previous);
      notify("보강 제안을 입력칸에 추가했어요.");
    } catch(err){
      if(!request.signal.aborted)notify(err instanceof Error?err.message:"검토를 완료하지 못했어요.","error");
    } finally {
      if(reviewRequest.current===request){reviewRequest.current=null;setChecking(false);}
    }
  }
  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{if(dialog.current)dialog.current.scrollTop=0;},[preview,step]);
  const set=<K extends keyof Experience>(key:K,value:Experience[K])=>{
    const next={...draft,[key]:value};
    if(projectKey(next)!==projectKey(draft))next.directTech=[];
    setDraft(next);
  };
  function fillResume() {
    const base=resumeDraft(draft);
    if(!base)return;
    const next=structuredClone(draft.variants);
    let added=0;
    for(const version of legacyVersions){
      if(next[version.key].draft.trim())continue;
      const text=resumeDraft(draft,version.key);
      if(text){next[version.key].draft=text.slice(0,12000);added++;}
    }
    if(!draft.resume.trim()||added)setDraft({...draft,resume:draft.resume.trim()?draft.resume:base.slice(0,12000),variants:next});
    notify("빈 이력서 초안을 채웠어요.");
  }
  function fillEssay() {
    const text=essayDraft(draft);
    if(!text)return;
    if(!draft.essays.length){
      set("essays",[{question:"직무 역량",usage:"후보",text:text.slice(0,12000)}]);
      notify("직무 역량 문항에 일화 초안을 추가했어요.");
    }else if(draft.essays.some(entry=>!entry.text.trim())){
      set("essays",draft.essays.map(entry=>entry.text.trim()?entry:{...entry,text:text.slice(0,12000)}));
      notify("빈 일화 초안을 채웠어요.");
    }
  }
  const text=(key:"title"|"group"|"project"|"skills"|"background"|"requirements"|"problem"|"action"|"result"|"resume",label:string,multi=false,required=false)=>
    <label className="field" key={key}><span>{label}{required&&" *"}</span>{multi?<textarea id={"experience-"+key} rows={3} value={draft[key]} placeholder={experienceExamples[key]} onChange={e=>set(key,e.target.value)}/>:
      <input id={"experience-"+key} required={required} maxLength={300} list={key==="group"?"project-groups":key==="project"?"experience-projects":undefined} value={draft[key]} placeholder={experienceExamples[key]} onChange={e=>set(key,e.target.value)}/>}</label>;
  function selectPendingFiles(selected:File[]){
    const files=[...(pendingFiles??[])];
    for(const file of selected){
      if(!file.size||file.size>evidenceFileLimit||!isSupportedEvidenceFile(file.name)){
        notify("지원하는 형식의 15MB 이하 파일을 선택해 주세요.","error");return;
      }
      if(!files.some(item=>item.name===file.name&&item.size===file.size&&item.lastModified===file.lastModified))files.push(file);
    }
    if(files.length+draft.refs.length>20){notify("근거 링크와 파일은 최대 20개까지 연결할 수 있어요.","error");return;}
    onSelectPending(files);
  }
  const evidenceFields=
      <section className="evidence-editor" aria-labelledby="evidence-heading">
        <div className="experience-section-head">
          <h3 id="evidence-heading">첨부와 링크</h3>
          <details className="evidence-guide">
            <summary><CircleHelp size={14} aria-hidden="true"/> 근거 자료 예시</summary>
            <ul>
              <li><strong>요구사항·범위</strong> — 요구사항 정의서, 이슈 티켓, 회의록</li>
              <li><strong>내가 한 일</strong> — 직접 작성한 API 명세, PR·커밋, 작업 이력</li>
              <li><strong>결과·검증</strong> — 테스트 결과, 검수 기록, 배포 이력, 측정표</li>
            </ul>
            <p>보관이 허용된 파일을 올리거나 공유 링크를 연결하세요. 사내 자료는 문서명과 페이지·시트만 적어도 됩니다.</p>
          </details>
        </div>
        <div className="evidence-attachments">
          <h4 id="experience-attachments" tabIndex={-1}>근거 자료 <small>{attachmentCount}개</small></h4>
          <EvidenceFiles linked={draft.refs.map(ref=>ref.url)} full={attachmentCount>=20}
            onSelectFiles={guided?selectPendingFiles:undefined}
            onAddLink={()=>set("refs",[...draft.refs,{label:"",url:""}])} onAttach={file=>{
              const current=latestDraft.current;
              if(current.refs.length+(pendingFiles?.length??0)>=20||current.refs.some(ref=>ref.url===file.url))return false;
              setDraft(previous=>previous&&previous.refs.length+(pendingFiles?.length??0)<20&&!previous.refs.some(ref=>ref.url===file.url)?{...previous,refs:[...previous.refs,file]}:previous);
              return true;
            }}/>
          {guided&&<small className="attachment-step-hint">파일당 최대 15MB</small>}
          <div className="evidence-linked">{pendingFiles?.map((file,index)=><div className="evidence-linked-file" key={"pending-"+index}>
            <FileText size={16}/><span>{file.name}</span>
            <button type="button" className="icon" aria-label={file.name+" 연결 해제"} onClick={()=>onRemovePending(file)}><X size={16}/></button>
          </div>)}{draft.refs.map((ref,index)=>{
            const uploaded=/^https?:\/\/[^/]+\/api\/evidence-files\/\d{13}-[a-f0-9-]{36}$/.test(ref.url);
            const remove=()=>set("refs",draft.refs.filter((_,j)=>index!==j));
            const update=(value:Partial<typeof ref>)=>set("refs",draft.refs.map((entry,j)=>index===j?{...entry,...value}:entry));
            return uploaded?<div className="evidence-linked-file" key={index}>
              <FileText size={16}/><a href={ref.url} target="_blank" rel="noreferrer">{ref.label}</a>
              <button type="button" className="icon" aria-label={ref.label+" 연결 해제"} onClick={remove}><X size={16}/></button>
            </div>:<div className="form-grid removable" key={index}>
              <label className="field"><span>자료 이름</span><input required value={ref.label} placeholder="예: 검색 API 테스트 결과" onChange={event=>update({label:event.target.value})}/></label>
              <label className="field"><span>링크 주소</span><input type="url" required value={ref.url} placeholder="https://… 문서·PR·이슈 링크" onChange={event=>update({url:event.target.value})}/></label>
              <button type="button" className="icon" aria-label={`${index+1}번 링크 제거`} onClick={remove}><X size={16}/></button>
            </div>;
          })}</div>
        </div>
        <div className="field">
          <label htmlFor="evidence-location">근거 위치</label>
          <textarea id="evidence-location" rows={3} value={draft.location}
            maxLength={12000} placeholder="예: 통합테스트 결과.xlsx · 검색 시트 12–18행"
            onChange={e=>set("location",e.target.value)}/>
        </div>
        <EvidenceDraft key={JSON.stringify([pendingFiles?.map(file=>[file.name,file.size,file.lastModified]),draft.refs])}
          draft={draft} pendingFiles={pendingFiles} setDraft={setDraft} review={false}/>
      </section>;
  return <dialog ref={dialog} className={editingExisting?"editor experience-edit-dialog":"editor"} aria-labelledby="editor-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="experience-editor-top">
      <div className="editor-head">
        <div>
          <div className="eyebrow">{preview?"저장 전 확인":guided?`경험 추가 · ${step} / 4`:"경험 편집"}</div>
          <h2 id="editor-title">{preview?"저장 전 미리보기":separated?sections[step-1]:"경험 추가"}</h2>
          {editingExisting&&!preview&&<p>{draft.title}</p>}
        </div>
        <button type="button" className="icon" disabled={busy} aria-label="닫기" onClick={onClose}><X size={22}/></button>
      </div>
      {editingExisting&&!preview&&<nav className="experience-editor-sections" aria-label="경험 편집 영역">
        {["근거","경험","이력서","자소서"].map((label,index)=><button key={label} type="button"
          aria-current={step===index+1?"step":undefined} onClick={()=>setStep(index+1)}>{label}</button>)}
      </nav>}
    </div>
    {preview?<div className="editor-body">
      <div className="preview-intro"><h3>{draft.title}</h3><p>{draft.group} · {draft.project} · {projectPeriod||"프로젝트 기간 확인 필요"}</p><p>{draft.skills}</p>{!!projectTech?.length&&<p>프로젝트 사용 기술 · {projectTech.join(" · ")}</p>}{directTech.length>0&&<p>직접 사용한 기술 · {directTech.join(" · ")}</p>}<Badge value={draft.status}/></div>
      <dl className="preview-list">{[...storyFields,["location","근거 위치"],["resume","이력서 기본 문장"],["improve","보강할 내용"]].map(([key,label])=><div key={key}><dt>{label}</dt><dd>{String(draft[key as keyof Experience]||"—")}</dd></div>)}
      <div><dt>근거 링크</dt><dd>{draft.refs.map(r=>r.label+" · "+r.url).join("\n")||"—"}</dd></div>
      {!!pendingFiles?.length&&<div><dt>함께 저장할 근거 파일</dt><dd>{pendingFiles.map(file=>file.name).join("\n")}</dd></div>}
      {legacyVersions.map(v=><div key={v.key}><dt>{v.title} · {draft.variants[v.key].usage}</dt><dd>재사용 초안 {draft.variants[v.key].draft||"—"}<br/>실제 사용 문구 {draft.variants[v.key].original||"확인 필요"}</dd></div>)}
      {!omitEssays&&draft.essays.map((e,i)=><div key={i}><dt>{e.question} · {e.usage}</dt><dd>{e.text||"—"}</dd></div>)}</dl>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button className="outline" type="button" disabled={busy} onClick={onBack}><ArrowLeft size={16} aria-hidden="true"/> 편집으로</button>
        <div className="action-side">
          <button className="primary" type="button" disabled={busy} onClick={onSave}><Check size={16} aria-hidden="true"/> {busy?"저장 중":"작업실에 저장"}</button>
        </div>
      </div>
    </div>:<form className="editor-body" onSubmit={event=>{
      event.preventDefault();
      if(guided&&evidenceStep){
        if(!experience.shape.refs.safeParse(draft.refs).success){
          notify("근거 링크의 이름과 http 또는 https 주소를 확인해 주세요.","error");return;
        }
        setStep(2);return;
      }
      const action=guided&&!essayStep?"next":"preview";
      if(onReview(action)){
        if(action==="next")setStep(step+1);
      }else if(editingExisting){
        const parsed=experience.safeParse(draft);
        if(!parsed.success){
          const field=parsed.error.issues[0]?.path[0];
          setStep(field==="refs"||field==="location"?1:field==="resume"||field==="variants"?3:field==="essays"?4:2);
        }
      }
    }}>
      {evidenceStep&&evidenceFields}
      {storyStep&&<>
      <div className="form-grid">{text("title","경험 제목",false,true)}{text("group","프로젝트 분류",false,true)}{text("project","사업·프로젝트명",false,true)}{text("skills","핵심 역량")}<label className="field"><span>검증 상태</span><select value={draft.status} onChange={e=>set("status",e.target.value as Experience["status"])}>{states.map(s=><option key={s}>{s}</option>)}</select></label></div>
      <datalist id="project-groups">{groups.map(g=><option key={g} value={g}/>)}</datalist>
      <datalist id="experience-projects">{projectNames.map(name=><option key={name} value={name}/>)}</datalist>
      <fieldset className="tech-field">
        <legend>프로젝트 기간 및 사용 기술</legend>
        <p className="studio-hint">{projectPeriod||"프로젝트 기간 확인 필요"}</p>
        {projectTech?.length?<div className="details-meta">{projectTech.map(tech=><span className="tag" key={tech}>{tech}</span>)}</div>
          :<small>프로젝트 관리에서 이 프로젝트의 기술을 등록할 수 있어요.</small>}
        {!!projectTech?.length&&<details className="tech-more"><summary>내가 직접 사용한 기술 <small>{directTech.length?directTech.length+"개 선택":"선택 사항"}</small></summary>
          <div className="tech-options">{projectTech.map(tech=><label key={tech}><input type="checkbox" checked={directTech.includes(tech)}
            onChange={event=>set("directTech",event.target.checked?[...(draft.directTech??[]),tech]:(draft.directTech??[]).filter(value=>value!==tech))}/>{tech}</label>)}</div>
        </details>}
      </fieldset>
      <section className="experience-story" aria-labelledby="experience-story-title">
        <div className="experience-section-head">
          <h3 id="experience-story-title">경험 내용</h3>
          {separated?<button className="quiet evidence-shortcut" type="button" onClick={()=>setStep(1)}>
            <FileText size={14}/> 근거 편집 {attachmentCount>0&&<small>{attachmentCount}개</small>}
          </button>:<button className="quiet evidence-shortcut" type="button" onClick={()=>focusDraftInput("experience-attachments")}>
            <FileText size={14}/> 근거 추가 <ArrowDown size={13}/>
          </button>}
        </div>
        <div className="form-grid experience-story-fields">{storyFields.map(([key,label])=>text(key,label,true))}</div>
      </section>
      {!separated&&evidenceFields}
      <section className="evidence-editor" aria-labelledby="evidence-review-heading">
        <h3 id="evidence-review-heading">보강 검토</h3>
        <div className="field evidence-review-field">
          <label htmlFor="evidence-improve">보강할 내용</label>
          <textarea id="evidence-improve" rows={3} value={draft.improve}
            placeholder="검토 버튼을 눌러 보강할 내용을 제안받으세요."
            onChange={e=>set("improve",e.target.value)}/>
          {geminiAvailable&&<small id="gemini-review-note">Gemini 검토를 선택하면 입력한 경험 설명이 Google로 전송됩니다.</small>}
          <EvidenceDraft draft={draft} pendingFiles={pendingFiles} setDraft={setDraft} review secondaryActions={<>
            <button className="quiet" type="button" disabled={checking||!canReview}
              aria-describedby={canReview?undefined:"ai-review-prerequisite"} onClick={()=>suggestReview(false)}>기본 검토</button>
            {geminiAvailable&&<button className="quiet" type="button" disabled={checking||!canReview}
              aria-describedby={canReview?"gemini-review-note":"ai-review-prerequisite"} onClick={()=>suggestReview(true)}>Gemini 검토</button>}
          </>}/>
          {checking&&<small className="evidence-review-status" role="status">검토 중…</small>}
        </div>

      </section>
      </>}
      {(!separated||resumeStep)&&<section className="experience-output">
        <div className="editor-draft-heading">{!resumeStep&&<h3>이력서 문장과 버전</h3>}
          <div className="editor-draft-tools">
            <button className="draft-action" type="button" disabled={!hasDraftSource||!resumeHasRoom} aria-describedby={!hasDraftSource||!resumeHasRoom?"resume-draft-prerequisite":undefined} onClick={fillResume}><Sparkles size={14}/> 이력서 초안 채우기</button>
            <DraftFillHelp label="이력서 초안 채우기 안내">
              <p><strong>어떤 내용으로 채우나요?</strong> ‘내가 한 행동’과 ‘확인 가능한 결과’를 조합해 빈 기본 문장과 버전별 재사용 초안을 채워요.</p>
              <p>통합본과 원티드는 입력한 기본 문장을 우선 사용해요. 백엔드 버전은 행동·결과를, Vue·Spring 버전은 고객 요구사항·행동·결과를 사용해요.</p>
            </DraftFillHelp>
          </div>
        </div>
        {(!hasDraftSource||!resumeHasRoom)&&<DraftPrerequisite id="resume-draft-prerequisite"
          message={!resumeHasRoom?"채울 빈 이력서 문장이 없어요.":draftInputHint}
          target={resumeHasRoom&&!resumeStep?"experience-action":undefined} label="행동 입력"/>}
        <ResumeWriting draft={draft} versions={legacyVersions} directTech={directTech} setDraft={setDraft}/>
        {text("resume","기본 문장",true)}
        {legacyVersions.map(v=>{const data=draft.variants[v.key];const update=(value:Partial<typeof data>)=>set("variants",{...draft.variants,[v.key]:{...data,...value}});
        return <details key={v.key}><summary>{v.title} <Badge value={data.usage}/></summary><label className="field"><span>활용 상태</span><select value={data.usage} onChange={e=>update({usage:e.target.value as typeof data.usage})}>{usage.map(s=><option key={s}>{s}</option>)}</select></label><label className="field"><span>재사용 초안</span><textarea rows={3} value={data.draft} placeholder="예: 외부 API 연계와 실패 이력 관리 기능 개발." onChange={e=>update({draft:e.target.value})}/></label><label className="field"><span>실제 사용 문구</span><textarea rows={3} value={data.original} placeholder="제출한 이력서에 적은 문장을 그대로 붙여 넣으세요." onChange={e=>update({original:e.target.value})}/></label></details>;})}
      </section>}
      {(!separated||essayStep)&&<section className={essayStep?"experience-essay-step":"experience-output"}>
        <div className="editor-draft-heading">{!editingExisting&&<h3>자기소개서 문항과 일화</h3>}
          <div className="editor-draft-tools">
            <button className="draft-action" type="button" disabled={!hasDraftSource||!essayHasRoom} aria-describedby={!hasDraftSource||!essayHasRoom?"essay-draft-prerequisite":undefined} onClick={fillEssay}><Sparkles size={14}/> 자소서 초안 채우기</button>
            <DraftFillHelp label="자소서 초안 채우기 안내">
              <p><strong>어떤 내용으로 채우나요?</strong> 문제 → 고객 요구사항 → 배경 순으로 확인해 처음 값이 있는 항목을 ‘상황’으로 쓰고, 입력한 행동과 결과를 이어 붙여요.</p>
              <p>빈 일화에 같은 초안을 채워요. 문항이 없으면 ‘직무 역량’ 후보를 추가해요.</p>
            </DraftFillHelp>
          </div>
        </div>
        {(!hasDraftSource||!essayHasRoom)&&<DraftPrerequisite id="essay-draft-prerequisite"
          message={!essayHasRoom?"채울 빈 일화가 없어요. 문항을 추가하면 다시 채울 수 있어요.":draftInputHint}
          target={essayHasRoom?(essayStep?undefined:"experience-action"):draft.essays.length<20?"experience-add-question":undefined}
          label={essayHasRoom?"행동 입력":"문항 추가로 이동"}/>}
        <EssayWriting draft={draft} versions={legacyVersions} directTech={directTech} setDraft={setDraft}/>
        <EssayGuide/><datalist id="essay-questions">{questions.map(q=><option key={q} value={q}/>)}</datalist>
        {draft.essays.map((e,i)=>{const update=(value:Partial<typeof e>)=>set("essays",draft.essays.map((q,j)=>j===i?{...q,...value}:q));
        return <div className="essay-editor" key={i}><div className="form-grid removable"><label className="field"><span>문항</span><input required list="essay-questions" placeholder="예: 기술적 문제 해결" value={e.question} onChange={ev=>update({question:ev.target.value})}/></label><label className="field"><span>활용 여부</span><select value={e.usage} onChange={ev=>update({usage:ev.target.value as typeof e.usage})}>{usage.map(s=><option key={s}>{s}</option>)}</select></label><button type="button" className="icon" aria-label="문항 제거" onClick={()=>set("essays",draft.essays.filter((_,j)=>j!==i))}><X size={17}/></button></div><label className="field"><span>일화</span><textarea rows={4} placeholder="예: 어떤 문제가 있었고, 내가 무엇을 바꿨으며, 어떤 결과를 확인했나요?" value={e.text} onChange={ev=>update({text:ev.target.value})}/></label></div>;})}
        <button id="experience-add-question" className="outline" type="button" disabled={draft.essays.length>=20} onClick={()=>set("essays",[...draft.essays,{question:"",usage:"후보",text:""}])}><Plus size={16}/> 문항 추가</button>
      </section>}
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button className="outline" type="button"
          aria-label={guided&&!evidenceStep?(essayStep?"이력서 문장과 버전으로 돌아가기":resumeStep?"경험 작성으로 돌아가기":"근거 준비로 돌아가기"):undefined}
          onClick={guided&&!evidenceStep?()=>setStep(step-1):onClose}>
          {guided&&!evidenceStep?<><ArrowLeft size={15} aria-hidden="true"/> 이전</>:"취소"}
        </button>
        <div className="action-side">
          {guided&&(resumeStep||essayStep)&&<button className="quiet step-skip" type="button"
            aria-label={draft.essays.length?"자소서 제외하고 저장":undefined}
            onClick={event=>{
              if(essayStep||event.currentTarget.form?.reportValidity())onReview("skip");
            }}>
            {draft.essays.length?"자소서 제외":"자소서는 나중에"}
          </button>}
          <button className="primary" type="submit">
            {guided?(evidenceStep?(attachmentCount||draft.location.trim()?"경험 작성":"건너뛰기"):essayStep?"미리보기":resumeStep?"자소서 작성":"이력서 작성"):"저장 전 미리보기"}
            <ArrowRight size={16} aria-hidden="true"/>
          </button>
        </div>
      </div>
    </form>}
  </dialog>;
}

function DraftFillHelp({label,children}:{label:string;children:ReactNode}){
  const id=useId();
  const anchor=useRef<HTMLDivElement>(null);
  const [mode,setMode]=useState<"hover"|"pinned"|null>(null);
  const open=mode!==null;

  useEffect(()=>{
    if(!open)return;
    function dismissOutside(event:PointerEvent){
      if(event.target instanceof Node&&!anchor.current?.contains(event.target))setMode(null);
    }
    function dismissOnEscape(event:KeyboardEvent){
      if(event.key!=="Escape")return;
      event.preventDefault();
      setMode(null);
    }
    document.addEventListener("pointerdown",dismissOutside,true);
    document.addEventListener("keydown",dismissOnEscape,true);
    return ()=>{
      document.removeEventListener("pointerdown",dismissOutside,true);
      document.removeEventListener("keydown",dismissOnEscape,true);
    };
  },[open]);

  return <div ref={anchor} className="draft-fill-help"
    onPointerEnter={event=>{if(event.pointerType==="mouse")setMode(current=>current??"hover");}}
    onPointerLeave={()=>setMode(current=>current==="hover"?null:current)}>
    <button type="button" className="icon draft-fill-info" aria-label={label}
      aria-expanded={open} aria-controls={id} aria-describedby={open?id:undefined}
      onClick={()=>setMode(current=>current==="pinned"?null:"pinned")}><Info size={17}/></button>
    <div id={id} className="draft-fill-popover" hidden={!open}>
      {children}
      <p>행동이나 결과가 있어야 작동해요. 입력값을 규칙으로 조합하며, AI나 첨부 근거는 사용하지 않아요. 기존 문구는 유지되고 미리보기 후 직접 저장해요.</p>
    </div>
  </div>;
}
