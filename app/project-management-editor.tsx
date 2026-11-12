"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowLeft,ArrowRight,Check,Plus,X} from "lucide-react";
import {z} from "zod";
import {experience,technologies,type Experience} from "../data/model";
import {projectGroups,type ProjectGroups} from "../data/project-groups";
import {formatProjectPeriod,projectPeriod,type ProjectPeriod} from "../data/project-periods";
import {projectCatalog,projectIdentity,projectKey,type ProjectTechnology} from "../data/project-technologies";

export default function ProjectManagementEditor({settings,items,initialProject,onClose,onSave}:{
  settings:ProjectGroups;items:Experience[];initialProject:string;onClose:()=>void;onSave:(value:ProjectGroups,moved:Experience[])=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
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
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const existingProject=newProject?undefined:catalog.get(selected);
  const current=newProject??existingProject;
  const connected=newProject?[]:items.filter(item=>projectKey(item)===selected);
  const periodReferences=[...new Set(connected.map(item=>item.period.trim()).filter(Boolean))];
  const selectedExperiences=items.filter(item=>moving.includes(item.id));
  const available=items.filter(item=>(newProject||projectKey(item)!==selected)
    &&[item.title,item.group,item.project].some(text=>text.toLowerCase().includes(experienceQuery.trim().toLowerCase())));
  const options=[...new Set([...choices,...(existingProject?.candidates??[]),...technologies])]
    .filter(tech=>tech.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{if(dialog.current)dialog.current.scrollTop=0;},[preview]);

  function changeProject(key:string){
    setSelected(key);
    setDates(periodInputs(periods.get(key)));
    setChoices(catalog.get(key)?.confirmed??[]);
    setQuery("");setExperienceQuery("");setMoving([]);setError("");
  }

  function startNewProject(){
    changeProject(selected);
    setDates(periodInputs(undefined));setChoices([]);
    setNewProject({group:"",project:""});
  }

  function review(event:FormEvent){
    event.preventDefault();
    if(!current)return;
    const identity=projectIdentity.safeParse(current);
    if(!identity.success){setError("프로젝트 그룹과 이름을 입력해 주세요.");return;}
    if(newProject&&catalog.has(projectKey(identity.data))){setError("이미 등록된 프로젝트입니다. 목록에서 선택해 주세요.");return;}
    const start=dates.start.trim();
    const end=dates.end.trim();
    if(start||end||dates.ongoing){
      const parsed=projectPeriod.safeParse({group:current.group,project:current.project,start,end:dates.ongoing?null:end});
      if(!parsed.success){setError("시작일과 종료일을 YYYY.MM 또는 YYYY.MM.DD로 입력하고, 날짜 순서를 확인해 주세요.");return;}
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
      const response=await fetch("/api/project-groups",{
        method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...settings,technologies:[...values,row],periods:confirmedPeriod?[...remainingPeriods,confirmedPeriod]:remainingPeriods,mapping}),
      });
      const result=await response.json();
      if(!response.ok)throw Error((result as {error?:string}).error??"프로젝트 정보를 저장하지 못했어요.");
      const {moved,...savedSettings}=projectGroups.extend({moved:z.array(experience).default([])}).parse(result);
      onSave(savedSettings,moved);
    }catch(err){setError(err instanceof Error?err.message:"프로젝트 정보를 저장하지 못했어요.");}
    finally{setBusy(false);}
  }

  return <dialog ref={dialog} className="editor project-group-editor" aria-labelledby="project-management-title"
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="editor-head"><h2 id="project-management-title">{preview?"프로젝트 정보 미리보기":"프로젝트 관리"}</h2>
      <button type="button" className="icon" aria-label="닫기" disabled={busy} onClick={onClose}><X size={22}/></button>
    </div>
    {preview&&current?<div className="editor-body">
      <dl className="preview-list"><div><dt>{current.group} · {current.project}</dt>
        <dd>{formatProjectPeriod(confirmedPeriod??undefined)||"등록할 기간 없음"}</dd></div>
        <div><dt>프로젝트 사용 기술</dt><dd>{choices.join(" · ")||"등록할 기술 없음"}</dd></div>
        <div><dt>연결할 경험 {selectedExperiences.length}개</dt><dd>{selectedExperiences.length
          ?<ul>{selectedExperiences.map(item=><li key={item.id}>{item.title} <small>· 기존 프로젝트 {item.project}</small></li>)}</ul>
          :"경험 연결 변경 없음"}</dd></div></dl>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button type="button" className="outline" disabled={busy} onClick={()=>setPreview(false)}><ArrowLeft size={16}/> 편집으로</button>
        <button type="button" className="primary" disabled={busy} onClick={save}><Check size={16}/> {busy?"저장 중":"프로젝트 정보 저장"}</button>
      </div>
    </div>:<form className="editor-body" onSubmit={review}>
      {newProject?<div>
        <button type="button" className="quiet" onClick={()=>{setNewProject(null);changeProject(selected);}}><ArrowLeft size={15}/> 프로젝트 선택</button>
        <div className="form-grid">
          <label className="field"><span>프로젝트 그룹</span><input list="management-project-groups" maxLength={300} required
            value={newProject.group} onChange={event=>setNewProject({...newProject,group:event.target.value})}/></label>
          <label className="field"><span>프로젝트명</span><input maxLength={300} required
            value={newProject.project} onChange={event=>setNewProject({...newProject,project:event.target.value})}/></label>
        </div>
        <datalist id="management-project-groups">{[...new Set([...catalog.values()].map(item=>item.group))]
          .map(group=><option key={group} value={group}/>)}</datalist>
      </div>:<>
      <label className="field"><span>프로젝트</span>
        <select value={selected} disabled={!catalog.size} onChange={event=>changeProject(event.target.value)}>
          {!catalog.size&&<option value="">등록된 프로젝트 없음</option>}
          {[...catalog].map(([key,item])=><option key={key} value={key}>{item.group} · {item.project}</option>)}
        </select>
      </label>
      <button type="button" className="outline" onClick={startNewProject}><Plus size={15}/> 프로젝트 추가</button>
      </>}
      {current&&<>
        <fieldset className="tech-field">
          <legend>프로젝트 참여 기간</legend>
          <div className="form-grid">
            <label className="field"><span>시작일</span><input maxLength={10} placeholder="예: 2025.10 또는 2025.10.01" value={dates.start}
              onChange={event=>setDates({...dates,start:event.target.value})}/></label>
            <label className="field"><span>종료일</span><input maxLength={10} placeholder="예: 2026.06 또는 2026.06.30" disabled={dates.ongoing} value={dates.end}
              onChange={event=>setDates({...dates,end:event.target.value})}/></label>
          </div>
          <label><input type="checkbox" checked={dates.ongoing} onChange={event=>setDates({...dates,ongoing:event.target.checked})}/> 참여 중</label>
          {periodReferences.length>0&&<details className="tech-more"><summary>기존 경험 기간 참고</summary>
            <ul>{periodReferences.map(period=><li key={period}>{period}</li>)}</ul>
          </details>}
        </fieldset>
        <p className="studio-hint">실제 사용한 기술을 확인해서 선택해 주세요.</p>
        {!!existingProject?.candidates.size&&<p className="studio-hint">기존 경험의 검토 후보 · {[...existingProject.candidates].join(" · ")}</p>}
        <label className="field"><span>기술 검색</span><input value={query} onChange={event=>setQuery(event.target.value)}/></label>
        <fieldset className="group-category-options">
          <legend>프로젝트 사용 기술 · {choices.length}개 선택</legend>
          {options.map(tech=><label key={tech}><input type="checkbox" checked={choices.includes(tech)} onChange={event=>{
            const checked=event.target.checked;
            setChoices(previous=>checked?[...previous,tech]:previous.filter(value=>value!==tech));
          }}/>{tech}</label>)}
          {!options.length&&<p>검색 결과가 없어요.</p>}
        </fieldset>
        <fieldset className="tech-field">
          <legend>경험 연결</legend>
          <details className="tech-more"><summary>연결된 경험 {connected.length}개</summary>
            {connected.length?<ul>{connected.map(item=><li key={item.id}>{item.title}</li>)}</ul>:<p>연결된 경험이 없어요.</p>}
          </details>
          <details className="tech-more"><summary>다른 프로젝트에서 가져오기 <small>{moving.length}개 선택</small></summary>
            <p className="studio-hint">선택한 경험을 이 프로젝트로 옮깁니다.</p>
            <label className="field"><span>경험 검색</span><input value={experienceQuery}
              onChange={event=>setExperienceQuery(event.target.value)}/></label>
            <div className="project-experience-options">
              {available.map(item=><label key={item.id}><input type="checkbox" checked={moving.includes(item.id)} onChange={event=>{
                const checked=event.target.checked;
                setMoving(previous=>checked?[...previous,item.id]:previous.filter(id=>id!==item.id));
              }}/><span>{item.title}<small>{item.group} · {item.project}</small></span></label>)}
              {!available.length&&<p>가져올 경험이 없어요.</p>}
            </div>
          </details>
        </fieldset>
      </>}
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button type="button" className="outline" onClick={onClose}>취소</button>
        <button type="submit" className="primary" disabled={!current}>저장 전 미리보기 <ArrowRight size={16}/></button>
      </div>
    </form>}
  </dialog>;
}

function periodInputs(period:ProjectPeriod|undefined){
  return {start:period?.start.replaceAll("-",".")??"",end:period?.end?.replaceAll("-",".")??"",ongoing:period?.end===null};
}
