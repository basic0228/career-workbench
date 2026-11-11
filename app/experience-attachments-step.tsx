"use client";

import {useEffect,useRef,useState} from "react";
import {ArrowRight,FileText,X} from "lucide-react";
import {evidenceFileLimit,isSupportedEvidenceFile} from "../data/evidence-files";
import type {Experience} from "../data/model";
import EvidenceFiles from "./evidence-files";
import {useNotify} from "./notifications";

export default function ExperienceAttachmentsStep({onClose,onContinue}:{
  onClose:()=>void;
  onContinue:(files:File[],refs:Experience["refs"])=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [files,setFiles]=useState<File[]>([]);
  const [refs,setRefs]=useState<Experience["refs"]>([]);
  const notify=useNotify();
  const count=files.length+refs.length;
  useEffect(()=>{dialog.current?.showModal();},[]);

  function selectFiles(selected:File[]){
    const next=[...files];
    for(const file of selected){
      if(!file.size||file.size>evidenceFileLimit||!isSupportedEvidenceFile(file.name)){
        notify("지원하는 형식의 15MB 이하 파일을 선택해 주세요.","error");
        return;
      }
      if(!next.some(item=>item.name===file.name&&item.size===file.size&&item.lastModified===file.lastModified))next.push(file);
    }
    if(next.length+refs.length>20){notify("근거 파일은 최대 20개까지 연결할 수 있어요.","error");return;}
    setFiles(next);
  }

  return <dialog ref={dialog} className="editor experience-attachment-step" aria-labelledby="experience-attachment-title"
    onCancel={event=>{event.preventDefault();onClose();}}>
    <div className="editor-head">
      <div><div className="eyebrow">경험 추가 · 1 / 2</div><h2 id="experience-attachment-title">근거 파일 첨부</h2></div>
      <button type="button" className="icon" aria-label="닫기" onClick={onClose}><X size={20}/></button>
    </div>
    <div className="editor-body">
      <p className="attachment-step-intro">작업 이력, 요구사항, 테스트 결과를 첨부하면 다음 화면에서 초안을 채울 수 있어요.</p>
      <EvidenceFiles linked={refs.map(ref=>ref.url)} full={count>=20} onSelectFiles={selectFiles}
        onAttach={ref=>{
          if(count>=20||refs.some(item=>item.url===ref.url))return false;
          setRefs(current=>[...current,ref]);return true;
        }}/>
      <small className="attachment-step-hint">PDF·Office 문서·이미지·텍스트 · 파일당 15MB</small>
      {!!count&&<ul className="attachment-step-list" aria-label="선택한 파일">
        {files.map((file,index)=><Attachment key={"local-"+index} name={file.name} remove={()=>setFiles(current=>current.filter(item=>item!==file))}/>)}
        {refs.map(ref=><Attachment key={ref.url} name={ref.label} remove={()=>setRefs(current=>current.filter(item=>item.url!==ref.url))}/>)}
      </ul>}
      <div className="editor-actions">
        <button className={count?"quiet":"primary"} type="button" onClick={()=>onContinue([],[])}>{count?"첨부 없이 계속":"건너뛰기"} {!count&&<ArrowRight size={16}/>}</button>
        {!!count&&<button className="primary" type="button" onClick={()=>onContinue(files,refs)}>파일 {count}개로 계속 <ArrowRight size={16}/></button>}
      </div>
    </div>
  </dialog>;
}

function Attachment({name,remove}:{name:string;remove:()=>void}){
  return <li><FileText size={16} aria-hidden="true"/><span>{name}</span>
    <button className="icon" type="button" aria-label={name+" 제거"} onClick={remove}><X size={16}/></button></li>;
}
