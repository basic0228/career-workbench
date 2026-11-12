"use client";

import {useNotify} from "./notifications";

import {useEffect,useRef,useState} from "react";
import {FileUp,FolderOpen,Plus} from "lucide-react";
import {evidenceAccept,evidenceFileLimit,isSupportedEvidenceFile,type EvidenceFile,type EvidenceFilePage} from "../data/evidence-files";

const endpoint="/api/evidence-files";
export const fileUrl=(id:string)=>new URL(endpoint+"/"+id,window.location.origin).href;

export async function uploadEvidenceFile(file:File,signal?:AbortSignal){
  const response=await fetch(endpoint,{
    method:"POST",headers:{"Content-Type":"application/octet-stream","x-evidence-filename":encodeURIComponent(file.name)},
    body:file,signal,
  });
  const result=await response.json() as EvidenceFile&{error?:string};
  if(!response.ok||!result.id)throw Error(result.error??"파일을 올리지 못했습니다.");
  return result;
}

export default function EvidenceFiles({linked,onAttach,onAddLink,full,onSelectFiles,selectionOnly=false,disabled=false}:{
  selectionOnly?:boolean;disabled?:boolean;linked:string[];onAttach:(file:{label:string;url:string})=>boolean;onAddLink?:()=>void;full:boolean;onSelectFiles?:(files:File[])=>void;
}) {
  const input=useRef<HTMLInputElement>(null);
  const task=useRef<AbortController|null>(null);
  const [expanded,setExpanded]=useState(false);
  const [files,setFiles]=useState<EvidenceFile[]|null>(null);
  const [cursor,setCursor]=useState<string>();
  const [busy,setBusy]=useState("");
  const notify=useNotify();
  useEffect(()=>()=>task.current?.abort(),[]);

  function attach(file:EvidenceFile) {
    const url=fileUrl(file.id);
    if(linked.includes(url)){notify("이미 이 경험에 연결한 파일이에요.","info");return;}
    if(selectionOnly){onAttach({label:file.name,url});return;}
    if(onAttach({label:file.name,url}))notify("근거 파일을 추가했어요. 경험을 저장하면 연결돼요.");
    else notify("파일은 보관함에 저장됐어요. 근거가 20개 미만일 때 연결할 수 있어요.","info");
  }

  async function upload(file:File) {
    if(task.current||full)return;
    if(!isSupportedEvidenceFile(file.name)||!file.size||file.size>evidenceFileLimit){
      notify("지원하는 형식의 15MB 이하 파일을 선택해 주세요.","error");return;
    }
    const controller=new AbortController();
    task.current=controller;setBusy("파일 올리는 중…");
    try{
      const result=await uploadEvidenceFile(file,controller.signal);
      if(controller.signal.aborted)return;
      setFiles(previous=>previous?[result,...previous.filter(entry=>entry.id!==result.id)]:null);
      attach(result);
    }catch(err){
      if(!controller.signal.aborted)notify(err instanceof Error?err.message:"파일을 올리지 못했어요.","error");
    }finally{
      if(task.current===controller){task.current=null;setBusy("");}
    }
  }

  async function list(next?:string) {
    if(task.current)return;
    const controller=new AbortController();
    task.current=controller;setBusy("파일 목록 불러오는 중…");
    try{
      const query=next?"?"+new URLSearchParams({cursor:next}):"";
      const response=await fetch(endpoint+query,{cache:"no-store",signal:controller.signal});
      const result=await response.json() as EvidenceFilePage&{error?:string};
      if(!response.ok)throw Error(result.error??"파일 목록을 불러오지 못했습니다.");
      if(controller.signal.aborted)return;
      setFiles(previous=>next?[...(previous??[]),...result.files]:result.files);
      setCursor(result.cursor);
    }catch(err){
      if(!controller.signal.aborted)notify(err instanceof Error?err.message:"파일 목록을 불러오지 못했어요.","error");
    }finally{
      if(task.current===controller){task.current=null;setBusy("");}
    }
  }

  return <div className="evidence-files">
    <div className="evidence-file-actions">
      <input ref={input} hidden type="file" multiple={!!onSelectFiles} accept={evidenceAccept} aria-label="근거 파일 선택" onChange={event=>{
        const selected=Array.from(event.target.files??[]);
        event.target.value="";
        if(onSelectFiles)onSelectFiles(selected);
        else if(selected[0])void upload(selected[0]);
      }}/>
      {onAddLink&&<button className="outline" type="button" disabled={full||disabled} onClick={onAddLink}><Plus size={15}/> 링크 추가</button>}
      {!selectionOnly&&<button className="outline" type="button" disabled={!!busy||full} title="PDF·문서·이미지·텍스트 · 파일당 15MB" onClick={()=>input.current?.click()}><FileUp size={16}/> {onSelectFiles?"파일 선택":"파일 업로드"}</button>}
      <button className="quiet" type="button" aria-expanded={expanded} disabled={!!busy||disabled} onClick={()=>{
        setExpanded(!expanded);if(!expanded)void list();
      }}><FolderOpen size={16}/> 올린 파일 선택</button>
    </div>
    {busy&&<small className="evidence-file-status" role="status">{busy}</small>}
    {expanded&&files&&<div className="evidence-file-list">
      {!files.length&&<p>올린 파일이 없습니다.</p>}
      <ul>{files.map(file=>{
        const attached=linked.includes(fileUrl(file.id));
        return <li key={file.id}><span>{file.name}<small>{Math.max(1,Math.ceil(file.size/1024)).toLocaleString("ko-KR")} KB</small></span>
          <button type="button" className="quiet" disabled={attached||full||!!busy||disabled} onClick={()=>attach(file)}>
            {attached?"연결됨":<><Plus size={14}/> {selectionOnly?"선택":"연결"}</>}</button></li>;
      })}</ul>
      {cursor&&<button type="button" className="quiet" disabled={!!busy} onClick={()=>list(cursor)}>더 보기</button>}
    </div>}
  </div>;
}
