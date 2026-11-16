"use client";

import {useEffect,useRef,useState,type FormEvent,type KeyboardEvent} from "react";
import {ArrowLeft,ArrowRight,CalendarDays,Check,Code2,Folder,Link2,Plus,Search} from "lucide-react";
import {z} from "zod";
import {experience,technologies,type Experience} from "../data/model";
import {projectCategoryLimit,projectGroupLimit,projectGroups,type ProjectGroups} from "../data/project-groups";
import {formatProjectPeriod,projectPeriod,type ProjectPeriod} from "../data/project-periods";
import "./project-management.css";
import {projectCatalog,projectIdentity,projectKey,type ProjectTechnology} from "../data/project-technologies";

const sections=[
  {id:"period",label:"기간",icon:CalendarDays},
  {id:"tech",label:"기술",icon:Code2},
  {id:"experiences",label:"경험",icon:Link2},
  {id:"groups",label:"그룹",icon:Folder},
] as const;
type Section=typeof sections[number]["id"];

export default function ProjectManagementEditor({settings,items,initialProject,onManageGroups,onDirtyChange,onSave}:{
  settings:ProjectGroups;items:Experience[];initialProject:string;onManageGroups:()=>void;onDirtyChange:(dirty:boolean)=>void;onSave:(value:ProjectGroups,moved:Experience[])=>void;
}){
  const tabs=useRef<HTMLDivElement>(null);
  const previewHeading=useRef<HTMLHeadingElement>(null);
  const [section,setSection]=useState<Section>("period");
  const [projectQuery,setProjectQuery]=useState("");
  const catalog=projectCatalog(items,settings.technologies);
  const [selected,setSelected]=useState(()=>catalog.has(initialProject)?initialProject:catalog.keys().next().value??"");
  const periods=new Map(settings.periods.map(period=>[projectKey(period),period]));
  const [dates,setDates]=useState(()=>periodInputs(periods.get(selected)));
  const [confirmedPeriod,setConfirmedPeriod]=useState<ProjectPeriod|null>(null);
  const [choices,setChoices]=useState<ProjectTechnology["tech"]>(()=>catalog.get(selected)?.confirmed??[]);
  const [query,setQuery]=useState("");
  const [experienceQuery,setExperienceQuery]=useState("");
  const [moving,setMoving]=useState<string[]>([]);
  const [newProject,setNewProject]=useState<{group:string;project:string}|null>(null);
  const [collection,setCollection]=useState("");
  const [addingCollection,setAddingCollection]=useState(false);
  const [collectionName,setCollectionName]=useState("");
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const existingProject=newProject?undefined:catalog.get(selected);
  const current=newProject??existingProject;
  const memberships=settings.groups.filter(group=>group.categories.includes(current?.group.trim()??""));
  const eligibleCollections=settings.groups.filter(group=>!memberships.includes(group)&&group.categories.length<projectCategoryLimit);
  const selectedCollection=eligibleCollections.find(group=>group.id===collection);
  const connected=newProject?[]:items.filter(item=>projectKey(item)===selected);
  const periodReferences=[...new Set(connected.map(item=>item.period.trim()).filter(Boolean))];
  const selectedExperiences=items.filter(item=>moving.includes(item.id));
  const available=items.filter(item=>(newProject||projectKey(item)!==selected)
    &&[item.title,item.group,item.project].some(text=>text.toLowerCase().includes(experienceQuery.trim().toLowerCase())));
  const shownProjects=[...catalog].filter(([,item])=>
    (item.group+" "+item.project).toLowerCase().includes(projectQuery.trim().toLowerCase()));
  const savedDates=periodInputs(periods.get(selected));
  const savedChoices=catalog.get(selected)?.confirmed??[];
  const dirty=!!selectedCollection||addingCollection||!!newProject||moving.length>0||JSON.stringify(savedDates)!==JSON.stringify(dates)
    ||choices.length!==savedChoices.length||choices.some(tech=>!savedChoices.includes(tech));
  const options=[...new Set([...choices,...(existingProject?.candidates??[]),...technologies])]
    .filter(tech=>tech.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(()=>{
    onDirtyChange(dirty||busy);
    return ()=>onDirtyChange(false);
  },[dirty,busy,onDirtyChange]);
  useEffect(()=>{if(preview)previewHeading.current?.focus();},[preview]);

  function resetProject(key:string){
    setSelected(key);
    setNewProject(null);
    setDates(periodInputs(periods.get(key)));
    setChoices(catalog.get(key)?.confirmed??[]);
    setQuery("");setExperienceQuery("");setMoving([]);setError("");
    setCollection("");setAddingCollection(false);setCollectionName("");
    setPreview(false);
  }

  function changeProject(key:string){
    if(busy||key===selected&&!newProject)return;
    if(dirty&&!window.confirm("저장하지 않은 프로젝트 변경사항을 버릴까요?"))return;
    resetProject(key);
  }

  function startNewProject(){
    if(busy||dirty&&!window.confirm("저장하지 않은 프로젝트 변경사항을 버릴까요?"))return;
    resetProject(selected);
    setDates(periodInputs(undefined));setChoices([]);
    setSection("period");
    setNewProject({group:"",project:""});
  }

  function onTabKey(event:KeyboardEvent<HTMLButtonElement>,index:number){
    const offsets:Record<string,number>={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:sections.length-1};
    if(!Object.hasOwn(offsets,event.key))return;
    event.preventDefault();
    const next=sections[(offsets[event.key]+sections.length)%sections.length].id;
    setSection(next);
    tabs.current?.querySelector<HTMLButtonElement>("#project-tab-"+next)?.focus();
  }

  function review(event:FormEvent){
    event.preventDefault();
    if(!current)return;
    const identity=projectIdentity.safeParse(current);
    if(!identity.success){setError("프로젝트 분류와 이름을 입력해 주세요.");return;}
    if(newProject&&catalog.has(projectKey(identity.data))){setError("이미 등록된 프로젝트입니다. 목록에서 선택해 주세요.");return;}
    if(addingCollection){
      const name=collectionName.trim().toLowerCase();
      if(!name||settings.groups.length>=projectGroupLimit||settings.groups.some(group=>group.name.toLowerCase()===name)){
        setSection("groups");setError("사용할 수 있는 새 모아보기 그룹 이름을 입력해 주세요.");return;
      }
    }
    const start=dates.start.trim();
    const end=dates.end.trim();
    if(start||end||dates.ongoing){
      const parsed=projectPeriod.safeParse({group:current.group,project:current.project,start,end:dates.ongoing?null:end});
      if(!parsed.success){setSection("period");setError("시작일과 종료일을 YYYY.MM 또는 YYYY.MM.DD로 입력하고, 날짜 순서를 확인해 주세요.");return;}
      setConfirmedPeriod(parsed.data);
    }else setConfirmedPeriod(null);
    setError("");setPreview(true);
  }

  async function save(){
    if(!current||busy)return;
    setBusy(true);setError("");
    try{
      const identity=projectIdentity.parse(current);
      const key=projectKey(identity);
      const row={...identity,tech:choices};
      const values=settings.technologies.filter(item=>projectKey(item)!==key);
      const remainingPeriods=settings.periods.filter(item=>projectKey(item)!==key);
      const mapping=selectedExperiences.length?{...identity,experiences:selectedExperiences.map(({id,revision})=>({id,revision}))}:undefined;
      const groups=addingCollection
        ?[...settings.groups,{id:crypto.randomUUID(),name:collectionName.trim(),categories:[identity.group]}]
        :settings.groups.map(group=>group.id===selectedCollection?.id
          ?{...group,categories:[...group.categories,identity.group]}:group);
      const response=await fetch("/api/project-groups",{
        method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...settings,groups,technologies:[...values,row],periods:confirmedPeriod?[...remainingPeriods,confirmedPeriod]:remainingPeriods,mapping}),
      });
      const result=await response.json();
      if(!response.ok)throw Error((result as {error?:string}).error??"프로젝트 정보를 저장하지 못했어요.");
      const {moved,...savedSettings}=projectGroups.extend({moved:z.array(experience).default([])}).parse(result);
      onSave(savedSettings,moved);
      setSelected(key);setNewProject(null);setPreview(false);setMoving([]);setProjectQuery("");
      setDates(periodInputs(confirmedPeriod??undefined));
      setCollection("");setAddingCollection(false);setCollectionName("");
    }catch(err){setError(err instanceof Error?err.message:"프로젝트 정보를 저장하지 못했어요.");}
    finally{setBusy(false);}
  }

  return <section aria-labelledby="project-management-title">
    <div className="section-head project-workspace-head">
      <div><h1 id="project-management-title">프로젝트 관리</h1>
        <p>프로젝트별 참여 기간, 사용 기술, 연결된 경험을 관리하세요.</p></div>
      <div className="studio-new-actions">
        <button type="button" className="outline" disabled={busy||dirty} onClick={onManageGroups}>그룹 설정</button>
        <button type="button" className="primary" disabled={busy||!!newProject} onClick={startNewProject}><Plus size={17}/> 프로젝트 추가</button>
      </div>
    </div>
    <div className="project-workspace">
      <aside className="panel project-directory" aria-label="프로젝트 목록">
        <h2>프로젝트 <span className="counter">{catalog.size}</span></h2>
        <label className="search"><Search size={16}/><input aria-label="프로젝트 검색" placeholder="프로젝트 검색" value={projectQuery}
          onChange={event=>setProjectQuery(event.target.value)}/></label>
        <div className="project-directory-list">
          {shownProjects.map(([key,item])=><button type="button" key={key} aria-current={!newProject&&key===selected?"true":undefined}
            disabled={busy} onClick={()=>changeProject(key)}><strong>{item.project}</strong>
            {item.group!==item.project&&<small>{item.group}</small>}</button>)}
          {!shownProjects.length&&<p>{catalog.size?"검색 결과가 없어요.":"등록된 프로젝트가 없어요."}</p>}
        </div>
      </aside>
      <label className="field project-mobile-picker"><span>프로젝트 선택</span>
        <select value={newProject?"":selected} disabled={busy||!catalog.size} onChange={event=>changeProject(event.target.value)}>
          {(!catalog.size||newProject)&&<option value="" disabled>{newProject?"새 프로젝트 작성 중":"등록된 프로젝트 없음"}</option>}
          {[...catalog].map(([key,item])=><option key={key} value={key}>{item.project}</option>)}
        </select>
      </label>
      <div className="panel project-workspace-content">
        {!current?<p>프로젝트를 추가하면 기간, 기술, 경험을 연결할 수 있어요.</p>:preview?
          <div className="project-preview">
            <h2 ref={previewHeading} tabIndex={-1}>저장 전 미리보기</h2>
            <dl className="preview-list">
              <div><dt>프로젝트</dt><dd>{current.project} <small>· {current.group}</small></dd></div>
              <div><dt>모아보기 그룹</dt><dd>{[
                ...memberships.map(group=>group.name),
                addingCollection?collectionName.trim():selectedCollection?.name,
              ].filter(Boolean).join(" · ")||"선택한 그룹 없음"}</dd></div>
              <div><dt>참여 기간</dt><dd>{formatProjectPeriod(confirmedPeriod??undefined)||"등록할 기간 없음"}</dd></div>
              <div><dt>사용 기술</dt><dd>{choices.join(" · ")||"등록할 기술 없음"}</dd></div>
              <div><dt>연결할 경험 {selectedExperiences.length}개</dt><dd>{selectedExperiences.length
                ?<ul>{selectedExperiences.map(item=><li key={item.id}>{item.title} <small>· 기존 프로젝트 {item.project}</small></li>)}</ul>
                :"경험 연결 변경 없음"}</dd></div>
            </dl>
            {error&&<p className="alert" role="alert">{error}</p>}
            <div className="action-split project-workspace-actions">
              <button type="button" className="outline" disabled={busy} onClick={()=>{setPreview(false);setError("");}}><ArrowLeft size={16}/> 편집으로</button>
              <button type="button" className="primary" disabled={busy} onClick={save}><Check size={16}/> {busy?"저장 중":"프로젝트 정보 저장"}</button>
            </div>
          </div>
        :<form onSubmit={review}>
          <header className="project-info-heading">
            <h2>{newProject?"새 프로젝트":current.project}</h2>
            {!newProject&&current.group!==current.project&&<p>{current.group}</p>}
          </header>
          {newProject&&<div className="form-grid project-identity-fields">
            <label className="field"><span>프로젝트 분류</span><input list="management-project-groups" maxLength={300} required
              value={newProject.group} onChange={event=>setNewProject({...newProject,group:event.target.value})}/></label>
            <label className="field"><span>프로젝트명</span><input maxLength={300} required
              value={newProject.project} onChange={event=>setNewProject({...newProject,project:event.target.value})}/></label>
            <datalist id="management-project-groups">{[...new Set([...catalog.values()].map(item=>item.group))]
              .map(group=><option key={group} value={group}/>)}</datalist>
          </div>}
          <div className="project-tabs" role="tablist" aria-label="프로젝트 관리 항목" ref={tabs}>
            {sections.map(({id,label,icon:Icon},index)=><button key={id} type="button" id={"project-tab-"+id}
              role="tab" aria-controls={"project-panel-"+id} aria-selected={section===id} tabIndex={section===id?0:-1}
              onKeyDown={event=>onTabKey(event,index)} onClick={()=>setSection(id)}>
              <Icon size={16} aria-hidden="true"/>{label}{id==="tech"&&<small>{choices.length}</small>}
              {id==="experiences"&&<small>{connected.length+moving.length}</small>}
            </button>)}
          </div>
          <section className="project-tab-content" id="project-panel-period" role="tabpanel" aria-labelledby="project-tab-period" hidden={section!=="period"}>
            <h3>참여 기간</h3>
            <div className="form-grid">
              <label className="field"><span>시작일</span><input maxLength={10} placeholder="예: 2025.10 또는 2025.10.01" value={dates.start}
                onChange={event=>setDates({...dates,start:event.target.value})}/></label>
              <label className="field"><span>종료일</span><input maxLength={10} placeholder="예: 2026.06 또는 2026.06.30" disabled={dates.ongoing}
                value={dates.ongoing?"":dates.end} onChange={event=>setDates({...dates,end:event.target.value})}/></label>
            </div>
            <label className="project-check"><input type="checkbox" checked={dates.ongoing}
              onChange={event=>setDates({...dates,ongoing:event.target.checked})}/> 참여 중</label>
            {periodReferences.length>0&&<details className="project-reference"><summary>기존 경험 기간 참고</summary>
              <ul>{periodReferences.map(period=><li key={period}>{period}</li>)}</ul>
            </details>}
          </section>
          <section className="project-tab-content" id="project-panel-tech" role="tabpanel" aria-labelledby="project-tab-tech" hidden={section!=="tech"}>
            <h3>사용 기술</h3>
            {choices.length>0&&<div className="project-selected-tags">{choices.map(tech=><span className="tag" key={tech}>{tech}</span>)}</div>}
            <label className="search"><Search size={16}/><input aria-label="기술 검색" placeholder="기술 검색" value={query}
              onChange={event=>setQuery(event.target.value)}/></label>
            <div className="project-skill-grid">
              {options.map(tech=><label className="project-check" key={tech}><input type="checkbox" checked={choices.includes(tech)} onChange={event=>{
                const checked=event.target.checked;
                setChoices(previous=>checked?[...previous,tech]:previous.filter(value=>value!==tech));
              }}/>{tech}</label>)}
            </div>
            {!options.length&&<p>검색 결과가 없어요.</p>}
          </section>
          <section className="project-tab-content" id="project-panel-experiences" role="tabpanel" aria-labelledby="project-tab-experiences" hidden={section!=="experiences"}>
            <h3>연결된 경험 <span className="counter">{connected.length}</span></h3>
            {connected.length?<ul className="project-linked-list">{connected.map(item=><li key={item.id}><Link2 size={15} aria-hidden="true"/>{item.title}</li>)}</ul>
              :<p>연결된 경험이 없어요.</p>}
            <details className="project-reference project-mapping">
              <summary>다른 프로젝트에서 가져오기{moving.length>0&&<small> · {moving.length}개 선택</small>}</summary>
              <p>선택한 경험을 이 프로젝트로 옮깁니다.</p>
              <label className="search"><Search size={16}/><input aria-label="경험 검색" placeholder="경험 또는 프로젝트 검색" value={experienceQuery}
                onChange={event=>setExperienceQuery(event.target.value)}/></label>
              <div className="project-experience-options">
                {available.map(item=><label key={item.id}><input type="checkbox" checked={moving.includes(item.id)} onChange={event=>{
                  const checked=event.target.checked;
                  setMoving(previous=>checked?[...previous,item.id]:previous.filter(id=>id!==item.id));
                }}/><span>{item.title}<small>{item.group} · {item.project}</small></span></label>)}
                {!available.length&&<p>가져올 경험이 없어요.</p>}
              </div>
            </details>
          </section>
          <section className="project-tab-content project-collection" id="project-panel-groups" role="tabpanel" aria-labelledby="project-tab-groups" hidden={section!=="groups"}>
            <div className="project-collection-summary">
              <h3>모아보기 그룹</h3>
              {memberships.length>0&&<div className="project-selected-tags">
                {memberships.map(group=><span className="tag" key={group.id}>{group.name}</span>)}
              </div>}
            </div>
            <div className="project-collection-controls">
              {addingCollection?<label className="field"><span>새 그룹 이름</span>
                <input maxLength={60} placeholder="예: 해외 ODA" value={collectionName}
                  onChange={event=>setCollectionName(event.target.value)}/>
              </label>:<label className="field"><span>기존 그룹 선택</span>
                <select value={selectedCollection?.id??""} onChange={event=>setCollection(event.target.value)}>
                  <option value="">{eligibleCollections.length?"연결할 그룹 선택":"선택할 그룹 없음"}</option>
                  {eligibleCollections.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
              </label>}
              <button type="button" className="outline" disabled={!addingCollection&&settings.groups.length>=projectGroupLimit}
                onClick={()=>{setAddingCollection(!addingCollection);setCollection("");setCollectionName("");setError("");}}>
                {!addingCollection&&<Plus size={16} aria-hidden="true"/>}{addingCollection?"그룹 추가 취소":"그룹 추가"}
              </button>
            </div>
            <small>저장하면 같은 프로젝트 분류에 속한 경험이 프로젝트 메뉴의 모아보기에 표시돼요.</small>
          </section>
          {error&&<p className="alert" role="alert">{error}</p>}
          {dirty&&<div className="action-split project-workspace-actions">
            <button type="button" className="outline" onClick={()=>resetProject(selected)}>변경 취소</button>
            <button type="submit" className="primary">저장 전 미리보기 <ArrowRight size={16}/></button>
          </div>}
        </form>}
      </div>
    </div>
  </section>;
}

function periodInputs(period:ProjectPeriod|undefined){
  return {start:period?.start.replaceAll("-",".")??"",end:period?.end?.replaceAll("-",".")??"",ongoing:period?.end===null};
}
