"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowLeft,ArrowRight,Check,X} from "lucide-react";
import {technologies,type Experience} from "../data/model";
import {projectGroups,type ProjectGroups} from "../data/project-groups";
import {projectCatalog,projectKey,type ProjectTechnology} from "../data/project-technologies";

export default function ProjectTechnologyEditor({settings,items,initialProject,onClose,onSave}:{
  settings:ProjectGroups;items:Experience[];initialProject:string;onClose:()=>void;onSave:(value:ProjectGroups)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const catalog=projectCatalog(items,settings.technologies);
  const [selected,setSelected]=useState(()=>catalog.has(initialProject)?initialProject:catalog.keys().next().value??"");
  const [choices,setChoices]=useState<ProjectTechnology["tech"]>(()=>catalog.get(selected)?.confirmed??[]);
  const [query,setQuery]=useState("");
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const current=catalog.get(selected);
  const options=[...new Set([...choices,...(current?.candidates??[]),...technologies])]
    .filter(tech=>tech.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{if(dialog.current)dialog.current.scrollTop=0;},[preview]);

  function changeProject(key:string){
    setSelected(key);
    setChoices(catalog.get(key)?.confirmed??[]);
    setQuery("");setError("");
  }

  function review(event:FormEvent){
    event.preventDefault();
    if(current)setPreview(true);
  }

  async function save(){
    if(!current||busy)return;
    setBusy(true);setError("");
    try{
      const row={group:current.group,project:current.project,tech:choices};
      const values=settings.technologies.filter(item=>projectKey(item)!==selected);
      const response=await fetch("/api/project-groups",{
        method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...settings,technologies:[...values,row]}),
      });
      const result=await response.json();
      if(!response.ok)throw Error((result as {error?:string}).error??"프로젝트 기술을 저장하지 못했어요.");
      onSave(projectGroups.parse(result));
    }catch(err){setError(err instanceof Error?err.message:"프로젝트 기술을 저장하지 못했어요.");}
    finally{setBusy(false);}
  }

  return <dialog ref={dialog} className="editor project-group-editor" aria-labelledby="project-tech-title"
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="editor-head"><h2 id="project-tech-title">{preview?"프로젝트 기술 미리보기":"프로젝트 기술 관리"}</h2>
      <button type="button" className="icon" aria-label="닫기" disabled={busy} onClick={onClose}><X size={22}/></button>
    </div>
    {preview&&current?<div className="editor-body">
      <dl className="preview-list"><div><dt>{current.group} · {current.project}</dt>
        <dd>{choices.join(" · ")||"등록할 기술 없음"}</dd></div></dl>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button type="button" className="outline" disabled={busy} onClick={()=>setPreview(false)}><ArrowLeft size={16}/> 편집으로</button>
        <button type="button" className="primary" disabled={busy} onClick={save}><Check size={16}/> {busy?"저장 중":"프로젝트 기술 저장"}</button>
      </div>
    </div>:<form className="editor-body" onSubmit={review}>
      <label className="field"><span>프로젝트</span>
        <select value={selected} disabled={!catalog.size} onChange={event=>changeProject(event.target.value)}>
          {!catalog.size&&<option value="">등록된 프로젝트 없음</option>}
          {[...catalog].map(([key,item])=><option key={key} value={key}>{item.group} · {item.project}</option>)}
        </select>
      </label>
      {current&&<>
        <p className="studio-hint">실제 사용한 기술을 확인해서 선택해 주세요. 같은 사업의 시스템을 따로 관리하려면 경험의 프로젝트명을 구분해 입력하세요.</p>
        {current.candidates.size>0&&<p className="studio-hint">기존 경험의 검토 후보 · {[...current.candidates].join(" · ")}</p>}
        <label className="field"><span>기술 검색</span><input value={query} onChange={event=>setQuery(event.target.value)}/></label>
        <fieldset className="group-category-options">
          <legend>프로젝트 사용 기술 · {choices.length}개 선택</legend>
          {options.map(tech=><label key={tech}><input type="checkbox" checked={choices.includes(tech)} onChange={event=>{
            const checked=event.target.checked;
            setChoices(previous=>checked?[...previous,tech]:previous.filter(value=>value!==tech));
          }}/>{tech}</label>)}
          {!options.length&&<p>검색 결과가 없어요.</p>}
        </fieldset>
      </>}
      <div className="editor-actions">
        <button type="button" className="outline" onClick={onClose}>취소</button>
        <button type="submit" className="primary" disabled={!current}>저장 전 미리보기 <ArrowRight size={16}/></button>
      </div>
    </form>}
  </dialog>;
}
