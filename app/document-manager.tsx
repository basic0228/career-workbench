"use client";

import {useNotify} from "./notifications";

import {useEffect,useRef,useState} from "react";
import {Copy,FileText,Pencil,Plus,Trash2,X} from "lucide-react";
import DocumentStudio from "./document-studio";
import {documentKinds,type DocumentVersion} from "../data/documents";
import {savedDocumentData,type SavedDocument} from "../data/saved-documents";
import type {ProjectPeriod} from "../data/project-periods";
import type {ProjectTechnology} from "../data/project-technologies";
import type {Experience} from "../data/model";

export default function DocumentManager({items,projectTechnologies,projectPeriods,ready,versionsReady,saved,onManage,onDirtyChange}:{
  items:Experience[];projectTechnologies?:ProjectTechnology[];projectPeriods?:ProjectPeriod[];ready:boolean;versionsReady:boolean;saved:DocumentVersion[];onManage:()=>void;onDirtyChange:(dirty:boolean)=>void;
}){
  const [documents,setDocuments]=useState<SavedDocument[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState("");
  const notify=useNotify();
  const [attempt,setAttempt]=useState(0);
  const [active,setActive]=useState<SavedDocument|null>(null);
  const [startEditing,setStartEditing]=useState(false);
  const [session,setSession]=useState(0);
  const [editing,setEditing]=useState(false);
  const [deleting,setDeleting]=useState<SavedDocument|null>(null);

  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/saved-documents",{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error();
        return savedDocumentData.array().parse(await response.json());
      })
      .then(result=>{
        if(controller.signal.aborted)return;
        setDocuments(result);setLoaded(true);
        setActive(previous=>previous&&result.find(item=>item.id===previous.id)||null);
      })
      .catch(()=>{if(!controller.signal.aborted)setError("저장한 문서 목록을 불러오지 못했습니다.");});
    return ()=>controller.abort();
  },[attempt]);

  function open(item:SavedDocument|null,edit=false){
    setActive(item);setStartEditing(edit);setSession(value=>value+1);
  }
  function accept(item:SavedDocument){
    setDocuments(previous=>[item,...previous.filter(doc=>doc.id!==item.id)]);
    setActive(item);setStartEditing(false);setSession(value=>value+1);
    notify("문서를 저장했습니다.");
  }
  const sorted=[...documents].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  return <>
    <div className="section-head studio-top"><div><div className="eyebrow">DOCUMENT STUDIO</div><h1>문서 만들기</h1>
      <p>경험과 자기소개서를 묶어 이력서나 경력기술서를 만드세요.</p></div>
      <button type="button" className="primary" disabled={editing||!loaded||!versionsReady||!saved.length} onClick={()=>open(null,true)}><Plus size={16}/> 새 문서</button>
    </div>
    <section className="panel saved-document-panel">
      <div className="saved-document-heading"><h2><FileText size={17}/> 저장한 문서 <span className="counter">{documents.length}</span></h2>
        <button type="button" className="quiet" disabled={editing} onClick={()=>{setLoaded(false);setError("");setAttempt(value=>value+1);}}>목록 새로고침</button>
      </div>
      {error&&<p className="alert" role="alert">{error}</p>}
      {!loaded&&!error&&<p className="studio-hint">문서 목록을 불러오는 중입니다.</p>}
      {loaded&&!documents.length&&<p className="studio-hint">저장한 문서가 없어요. 새 문서를 만들어 보세요.</p>}
      <div className="saved-document-list">{sorted.map(item=><article className={active?.id===item.id?"active":""} key={item.id}>
        <button type="button" className="saved-document-open" disabled={editing} onClick={()=>open(item)}>
          <strong>{item.title}</strong><small>{documentKinds[item.output.kind]} · {item.version.title} · {new Date(item.updatedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}</small>
        </button>
        <div className="saved-document-actions">
          <button type="button" className="icon" title="문서 편집" aria-label={item.title+" 문서 편집"} disabled={editing} onClick={()=>open(item,true)}><Pencil size={16}/></button>
          <button type="button" className="icon" title="문서 복제" aria-label={item.title+" 문서 복제"} disabled={editing}
            onClick={()=>open({...item,id:crypto.randomUUID(),title:(item.title+" 복사").slice(0,100),revision:0,createdAt:"",updatedAt:""},true)}><Copy size={16}/></button>
          <button type="button" className="icon version-delete" title="문서 삭제" aria-label={item.title+" 문서 삭제"} disabled={editing} onClick={()=>setDeleting(item)}><Trash2 size={16}/></button>
        </div>
      </article>)}</div>
    </section>
    {editing&&<p className="studio-hint saved-document-editing">문서를 전환하려면 편집을 저장하거나 취소해 주세요.</p>}
    {active||saved.length>0?<DocumentStudio key={(active?.id??"new")+":"+session} initialDocument={active} startEditing={startEditing}
      onEditingChange={setEditing} onDirtyChange={onDirtyChange} onDocumentSaved={accept} items={items} projectTechnologies={projectTechnologies} projectPeriods={projectPeriods} ready={ready&&loaded} saved={saved} onManage={onManage}/>
      :<section className="panel"><p>{versionsReady?"새 문서에 사용할 이력서 버전을 먼저 추가해 주세요.":"이력서 버전을 불러오는 중입니다."}</p>
        {versionsReady&&<button type="button" className="outline" onClick={onManage}>이력서 비교에서 버전 관리</button>}</section>}
    {deleting&&<DeleteDocument item={deleting} onClose={()=>setDeleting(null)} onDelete={id=>{
      setDocuments(previous=>previous.filter(item=>item.id!==id));
      if(active?.id===id)open(null);
      setDeleting(null);notify("문서를 삭제했습니다.");
    }}/>}
  </>;
}

function DeleteDocument({item,onClose,onDelete}:{item:SavedDocument;onClose:()=>void;onDelete:(id:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function remove(){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/saved-documents",{method:"DELETE",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:item.id,revision:item.revision})});
      const result=await response.json();
      if(!response.ok)throw Error((result as {error?:string}).error??"문서를 삭제하지 못했습니다.");
      onDelete(item.id);
    }catch(err){setError(err instanceof Error?err.message:"문서를 삭제하지 못했습니다.");}
    finally{setBusy(false);}
  }
  return <dialog ref={dialog} className="editor" aria-labelledby="delete-document-title"
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="editor-head"><div><h2 id="delete-document-title">문서 삭제</h2><p>{item.title}</p></div>
      <button type="button" className="icon" aria-label="닫기" disabled={busy} onClick={onClose}><X size={20}/></button>
    </div>
    <div className="editor-body"><p>이 문서를 저장한 문서 목록에서 삭제합니다.</p>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions"><button type="button" className="outline" disabled={busy} onClick={onClose}>취소</button>
        <button type="button" className="primary version-delete-confirm" disabled={busy} onClick={remove}>{busy?"삭제 중":"문서 삭제"}</button></div>
    </div>
  </dialog>;
}
