"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowLeft,ArrowRight,Check,Plus,Trash2,X} from "lucide-react";
import {projectCategoryLimit,projectGroupLimit,projectGroups,type ProjectGroups} from "../data/project-groups";

export default function ProjectGroupEditor({initial,categories,onClose,onSave}:{
  initial:ProjectGroups;categories:string[];onClose:()=>void;onSave:(value:ProjectGroups)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState(initial);
  const [selected,setSelected]=useState(initial.groups[0]?.id??"");
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const current=draft.groups.find(group=>group.id===selected);
  const available=[...new Set([...categories,...(current?.categories??[])])];
  const removed=initial.groups.filter(group=>!draft.groups.some(entry=>entry.id===group.id));

  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{if(dialog.current)dialog.current.scrollTop=0;},[preview]);

  function addGroup(){
    const group={id:crypto.randomUUID(),name:"",categories:[]};
    setDraft(previous=>({...previous,groups:[...previous.groups,group]}));
    setSelected(group.id);setError("");
  }

  function updateGroup(patch:Partial<Pick<ProjectGroups["groups"][number],"name"|"categories">>){
    setDraft(previous=>({...previous,groups:previous.groups.map(group=>group.id===selected?{...group,...patch}:group)}));
  }

  function removeGroup(){
    const next=draft.groups.filter(group=>group.id!==selected);
    setDraft({...draft,groups:next});
    setSelected(next[0]?.id??"");setError("");
  }

  function review(event:FormEvent){
    event.preventDefault();
    const invalid=draft.groups.find(group=>!group.name.trim()||!group.categories.length);
    if(invalid){
      setSelected(invalid.id);
      setError("그룹 이름과 포함할 프로젝트 분류를 하나 이상 지정해 주세요.");
      return;
    }
    const parsed=projectGroups.safeParse(draft);
    if(!parsed.success){setError("그룹 이름이 중복되는지 확인해 주세요.");return;}
    setDraft(parsed.data);setPreview(true);setError("");
  }

  async function save(){
    if(!preview||busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/project-groups",{
        method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft),
      });
      const result=await response.json();
      if(!response.ok)throw Error((result as {error?:string}).error??"그룹 설정을 저장하지 못했습니다.");
      onSave(projectGroups.parse(result));
    }catch(err){setError(err instanceof Error?err.message:"그룹 설정을 저장하지 못했습니다.");}
    finally{setBusy(false);}
  }

  return <dialog ref={dialog} className="editor project-group-editor" aria-labelledby="project-group-title"
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="editor-head">
      <div><div className="eyebrow">{preview?"STEP 02 / REVIEW":"STEP 01 / EDIT"}</div>
        <h2 id="project-group-title">{preview?"그룹 설정 저장 전 미리보기":"프로젝트 그룹 설정"}</h2>
        <p>프로젝트 메뉴의 분류를 선택해 여러 경험을 한 화면에서 모아보세요.</p>
      </div>
      <button type="button" className="icon" aria-label="닫기" disabled={busy} onClick={onClose}><X size={22}/></button>
    </div>
    {preview?<div className="editor-body">
      {draft.groups.length?<dl className="preview-list">{draft.groups.map(group=><div key={group.id}>
        <dt>{group.name} 모아보기</dt><dd>{group.categories.join(" · ")}</dd>
      </div>)}</dl>:<p>저장 후 프로젝트 메뉴에 모아보기 그룹이 없습니다.</p>}
      {removed.length>0&&<p className="studio-hint">삭제할 그룹 · {removed.map(group=>group.name).join(", ")}. 프로젝트와 경험은 그대로 유지됩니다.</p>}
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button type="button" className="outline" disabled={busy} onClick={()=>{setPreview(false);setError("");}}><ArrowLeft size={16}/> 편집으로</button>
        <button type="button" className="primary" disabled={busy} onClick={save}><Check size={16}/> {busy?"저장 중":"그룹 설정 저장"}</button>
      </div>
    </div>:<form className="editor-body" onSubmit={review}>
      <div className="group-editor-toolbar">
        <label className="field"><span>편집할 그룹</span>
          <select value={selected} disabled={!draft.groups.length} onChange={event=>{setSelected(event.target.value);setError("");}}>
            {!draft.groups.length&&<option value="">등록된 그룹 없음</option>}
            {draft.groups.map(group=><option key={group.id} value={group.id}>{group.name.trim()||"새 그룹"}</option>)}
          </select>
        </label>
        <button type="button" className="outline" disabled={draft.groups.length>=projectGroupLimit} onClick={addGroup}><Plus size={16}/> 그룹 추가</button>
      </div>
      {current&&<div className="group-editor-fields">
        <label className="field"><span>그룹 이름</span><input maxLength={60} value={current.name}
          onChange={event=>updateGroup({name:event.target.value})} placeholder="예: 해외 ODA"/></label>
        <fieldset className="group-category-options">
          <legend>포함할 프로젝트 분류 · {current.categories.length}개 선택</legend>
          {available.map(category=>{
            const checked=current.categories.includes(category);
            return <label key={category}><input type="checkbox" checked={checked}
              disabled={!checked&&current.categories.length>=projectCategoryLimit}
              onChange={()=>updateGroup({categories:checked?current.categories.filter(value=>value!==category):[...current.categories,category]})}/>
              <span>{category}</span></label>;
          })}
        </fieldset>
        <button type="button" className="quiet version-delete" onClick={removeGroup}><Trash2 size={15}/> 이 그룹 삭제</button>
      </div>}
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button type="button" className="outline" onClick={onClose}>취소</button>
        <button type="submit" className="primary">저장 전 미리보기 <ArrowRight size={15} aria-hidden="true"/></button>
      </div>
    </form>}
  </dialog>;
}
