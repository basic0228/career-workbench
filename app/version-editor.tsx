"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowLeft,ArrowRight,Check,Search,X} from "lucide-react";
import {documentSentence,documentVersion,versionWording,type DocumentVersion} from "../data/documents";
import type {Experience} from "../data/model";

export default function VersionEditor({initial,items,versions,onClose,onSave}:{
  initial:DocumentVersion;items:Experience[];versions:DocumentVersion[];onClose:()=>void;onSave:(value:DocumentVersion)=>void;
}) {
  const lookup=new Map(items.map(item=>[item.id,item]));
  const [draft,setDraft]=useState(()=>({...initial,experienceIds:initial.experienceIds.filter(id=>lookup.has(id))}));
  const [reviewed,setReviewed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [fillFrom,setFillFrom]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(dialog.current)dialog.current.scrollTop=0;
    heading.current?.focus({preventScroll:true});
  },[reviewed]);
  const selected=draft.experienceIds.flatMap(id=>{const item=lookup.get(id);return item?[item]:[];});
  const selectable=items.filter(item=>[item.project,item.title,item.skills].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const editing=versions.some(version=>version.id===initial.id);
  const sources=versions.filter(version=>version.id!==initial.id);

  function suggestedDraft(item:Experience) {
    if(fillFrom==="master")return item.resume.trim();
    const source=sources.find(version=>version.id===fillFrom);
    return source?versionWording(source,item)?.draft||item.resume.trim():"";
  }

  function update<K extends keyof DocumentVersion>(key:K,value:DocumentVersion[K]) {
    setDraft(previous=>({...previous,[key]:value}));
  }
  function changeWording(id:string,key:"draft"|"original",value:string) {
    setDraft(previous=>({...previous,wording:{...previous.wording,[id]:{...{draft:"",original:""},...previous.wording[id],[key]:value}}}));
  }
  function toggle(id:string,checked:boolean) {
    update("experienceIds",checked?[...draft.experienceIds,id]:draft.experienceIds.filter(entry=>entry!==id));
  }
  function review(event:FormEvent) {
    event.preventDefault();
    const wording=Object.fromEntries(Object.entries(draft.wording).filter(([id,value])=>draft.experienceIds.includes(id)&&(value.draft.trim()||value.original.trim())));
    for(const item of selected){
      const suggestion=suggestedDraft(item);
      if(suggestion&&!wording[item.id]?.draft.trim())wording[item.id]={draft:suggestion.slice(0,2500),original:wording[item.id]?.original??""};
    }
    const parsed=documentVersion.safeParse({...draft,wording});
    if(!parsed.success||!selected.length){setError("버전명을 입력하고 경험을 하나 이상 선택해 주세요.");return;}
    setDraft(parsed.data);setReviewed(true);setError("");
  }
  async function save() {
    if(!reviewed||busy)return;
    setBusy(true);setError("");
    try {
      const response=await fetch("/api/document-versions",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft)});
      const data=await response.json();
      if(!response.ok)throw Error((data as {error?:string}).error??"버전을 저장하지 못했습니다.");
      onSave(documentVersion.parse(data));
    } catch(err) {setError(err instanceof Error?err.message:"버전을 저장하지 못했습니다.");}
    finally {setBusy(false);}
  }

  return <dialog ref={dialog} className="editor" aria-labelledby="version-editor-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="editor-head"><div><div className="eyebrow">{reviewed?"STEP 02 / REVIEW":"STEP 01 / EDIT"}</div>
      <h2 ref={heading} id="version-editor-title" tabIndex={-1}>{reviewed?"버전 저장 전 미리보기":editing?"이력서 버전 편집":"이력서 버전 추가"}</h2>
      <p>같은 버전을 이력서 비교표와 문서 출력에서 사용합니다.</p></div>
      <button className="icon" type="button" aria-label="닫기" disabled={busy} onClick={onClose}><X size={22}/></button>
    </div>
    {reviewed?<div className="editor-body">
      <div className="preview-intro"><h3>{draft.title}</h3><p>{selected.length}개 경험</p></div>
      <dl className="preview-list">{selected.map(item=>{
        const original=versionWording(draft,item)?.original;
        return <div key={item.id}><dt>{item.title}</dt><dd>{documentSentence(draft,item)}</dd>
          {original&&<dd>실제 사용 문구 · {original}</dd>}</div>;
      })}</dl>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions"><button type="button" className="outline" disabled={busy} onClick={()=>{setReviewed(false);setError("");}}><ArrowLeft size={15}/> 편집으로</button>
        <button type="button" className="primary" disabled={busy} onClick={save}><Check size={16}/>{busy?"저장 중":"버전 저장"}</button></div>
    </div>:<form className="editor-body" onSubmit={review}>
      <label className="field"><span>버전명</span><input required maxLength={100} value={draft.title}
        placeholder="예: 다우기술 지원용" onChange={event=>update("title",event.target.value)}/></label>
      {!editing&&sources.length>0&&<label className="field"><span>이력서 구성 가져오기(버전 선택)</span><select defaultValue="" onChange={event=>{
        const base=sources.find(version=>version.id===event.target.value);
        if(base){
          setDraft({...base,id:draft.id,title:draft.title,experienceIds:base.experienceIds.filter(id=>lookup.has(id)),wording:draft.wording,revision:0});
          setFillFrom(base.id);
        }
      }}><option value="" disabled>가져올 버전 선택</option>{sources.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></label>}
      <label className="field"><span>이력서 내용 자동완성(버전 선택)</span><select value={fillFrom} onChange={event=>setFillFrom(event.target.value)}>
        <option value="">현재 문장 기준 유지</option><option value="master">기본 문장</option>
        {sources.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}
      </select></label>
      <div className="studio-experience-head"><h3>문서에 포함할 경험</h3><span>{selected.length}건 선택</span></div>
      <p className="studio-hint">각 경험을 펼치면 이 버전의 문장을 편집할 수 있습니다. 출력 순서는 문서 만들기에서 조정하세요.</p>
      <ol className="studio-order version-order">{draft.experienceIds.map(id=>{const item=lookup.get(id);return <li key={id}>
        <span>{item?.title??"확인할 수 없는 경험"}</span>
        <button type="button" className="quiet" onClick={()=>toggle(id,false)}>제외</button>
        {item&&<details><summary>이 버전의 문장 편집</summary>
          <label className="field"><span>재사용 초안</span><textarea rows={3} maxLength={2500} value={draft.wording[id]?.draft??""}
            placeholder={suggestedDraft(item)||documentSentence({...draft,wording:{}},item)} onChange={event=>changeWording(id,"draft",event.target.value)}/></label>
          <label className="field"><span>실제 사용 문구</span><textarea rows={3} maxLength={2500} value={draft.wording[id]?.original??""}
            placeholder={versionWording({...draft,wording:{}},item)?.original||"제출이나 저장 후 실제로 사용한 문구를 기록하세요."} onChange={event=>changeWording(id,"original",event.target.value)}/></label>
        </details>}
      </li>;})}</ol>
      <label className="search studio-search"><Search size={16}/><input aria-label="추가할 경험 검색" placeholder="추가할 경험 검색" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <div className="studio-pick" aria-label="포함할 경험 선택">{selectable.map(item=><label key={item.id}>
        <input type="checkbox" checked={draft.experienceIds.includes(item.id)} disabled={draft.experienceIds.length>=100&&!draft.experienceIds.includes(item.id)}
          onChange={event=>toggle(item.id,event.target.checked)}/><span>{item.title}<small>{item.project}</small></span>
      </label>)}{!selectable.length&&<p>검색 결과가 없습니다.</p>}</div>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions"><button type="button" className="outline" onClick={onClose}>취소</button>
        <button type="submit" className="primary">저장 전 미리보기 <ArrowRight size={16} aria-hidden="true"/></button></div>
    </form>}
  </dialog>;
}
