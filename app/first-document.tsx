"use client";

import {useEffect,useState,type FormEvent} from "react";
import {z} from "zod";
import {ArrowRight,Check} from "lucide-react";
import {documentKinds,type DocumentKind} from "../data/documents";
import {experience,newExperience,type Experience} from "../data/model";
import {projectCatalog,type ProjectTechnology} from "../data/project-technologies";

const setupSchema=z.object({
  kind:z.enum(["resume","career"]),step:z.number().int().min(2).max(4),
  id:z.string().uuid(),title:z.string(),action:z.string(),projectKey:z.string(),project:z.string(),
});
type Setup=z.infer<typeof setupSchema>;

const steps=["문서 선택","경험 입력","프로젝트 확인","문서 미리보기"];

export function FirstDocumentProgress({step}:{step:number}){
  return <ol className="first-document-progress" aria-label="첫 문서 진행 단계">
    {steps.map((label,index)=><li key={label} className={index<step-1?"done":""} aria-current={step===index+1?"step":undefined}>
      <span aria-hidden="true">{index<step-1?<Check size={14}/>:index+1}</span>{label}
    </li>)}
  </ol>;
}

export default function FirstDocument({kind,storageKey,items,projectTechnologies,onContinue}:{
  kind:DocumentKind;storageKey:string;items:Experience[];projectTechnologies:ProjectTechnology[];
  onContinue:(item:Experience)=>void;
}){
  const [setup,setSetup]=useState<Setup>(()=>{
    try{
      const stored=setupSchema.safeParse(JSON.parse(localStorage.getItem(storageKey)??"null"));
      if(stored.success&&stored.data.kind===kind)return stored.data;
    }catch{}
    return {kind,step:2,id:crypto.randomUUID(),title:"",action:"",projectKey:"",project:""};
  });
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const catalog=projectCatalog(items,projectTechnologies);
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(setup));}catch{}},[setup,storageKey]);

  function continueWith(item:Experience){
    try{localStorage.setItem(storageKey,JSON.stringify({...setup,step:4}));}catch{}
    onContinue(item);
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    if(setup.step===2){
      if(!setup.title.trim()||!setup.action.trim()){setError("경험 제목과 내가 한 일을 입력해 주세요.");return;}
      setSetup(previous=>({...previous,step:3}));setError("");return;
    }
    const existing=items.find(item=>item.id===setup.id);
    if(existing){continueWith(existing);return;}
    setBusy(true);setError("");
    const project=catalog.get(setup.projectKey);
    const projectName=project?.project??(setup.project.trim()||"프로젝트 미지정");
    const value={...newExperience(project?.group??projectName),id:setup.id,project:projectName,
      title:setup.title.trim(),action:setup.action.trim(),resume:setup.action.trim()};
    try{
      const response=await fetch("/api/experiences",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});
      let item:Experience;
      if(response.status===409){
        const current=await fetch("/api/experiences",{cache:"no-store"});
        const found=current.ok?experience.array().parse(await current.json()).find(item=>item.id===setup.id):undefined;
        if(!found)throw Error("경험을 다시 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.");
        item=found;
      }else{
        const body=await response.json();
        if(!response.ok)throw Error((body as {error?:string})?.error??"경험을 저장하지 못했어요.");
        item=experience.parse(body);
      }
      continueWith(item);
    }catch(error){setError(error instanceof Error?error.message:"경험을 저장하지 못했어요.");}
    finally{setBusy(false);}
  }

  if(setup.step===4&&items.some(item=>item.id===setup.id))return <section className="panel first-document">
    <FirstDocumentProgress step={4}/>
    <h2>첫 {documentKinds[kind]} 이어쓰기</h2>
    <button type="button" className="primary" onClick={()=>{const item=items.find(item=>item.id===setup.id);if(item)continueWith(item);}}>문서 편집 열기</button>
  </section>;

  return <form className="panel first-document" onSubmit={submit}>
    <FirstDocumentProgress step={setup.step}/>
    <header><h2>{setup.step===2?"첫 경험 추가":"프로젝트 확인"}</h2>
      <p>{setup.step===2?"문서에 넣고 싶은 업무 사례를 한 건 적어 보세요.":"작성한 경험을 확인하고 연결할 프로젝트를 선택하세요."}</p></header>
    {setup.step===2?<>
      <label className="field"><span>경험 제목</span><input required maxLength={300} value={setup.title}
        onChange={event=>setSetup({...setup,title:event.target.value})} placeholder="예: 주문 조회 API 개선"/></label>
      <label className="field"><span>내가 한 일</span><textarea required rows={4} maxLength={12000} value={setup.action}
        onChange={event=>setSetup({...setup,action:event.target.value})} placeholder="어떤 문제를 어떤 방법으로 해결했나요?"/></label>
    </>:<>
      <div className="first-document-review"><strong>{setup.title.trim()}</strong><p>{setup.action.trim()}</p></div>
      <p className="studio-hint">프로젝트 이름은 나중에 정리할 수 있어요.</p>
      {!!catalog.size&&<label className="field"><span>기존 프로젝트</span><select value={setup.projectKey} disabled={busy}
        onChange={event=>setSetup({...setup,projectKey:event.target.value})}>
        <option value="">새 프로젝트 또는 미지정</option>
        {[...catalog].map(([key,item])=><option key={key} value={key}>{item.project} · {item.group}</option>)}
      </select></label>}
      {!setup.projectKey&&<label className="field"><span>프로젝트명 (선택)</span><input maxLength={300} value={setup.project} disabled={busy} placeholder="예: 주문 관리 시스템 고도화"
        onChange={event=>setSetup({...setup,project:event.target.value})}/></label>}
    </>}
    {error&&<p className="alert" role="alert">{error}</p>}
    <div className="action-split">
      {setup.step!==2&&<button type="button" className="outline" disabled={busy} onClick={()=>{setError("");setSetup({...setup,step:2});}}>이전</button>}
      <button type="submit" className="primary first-document-next" disabled={busy}>{busy?"저장 중…":setup.step===2?"프로젝트 확인":"경험 저장하고 문서 열기"}{!busy&&<ArrowRight size={16} aria-hidden="true"/>}</button>
    </div>
  </form>;
}
