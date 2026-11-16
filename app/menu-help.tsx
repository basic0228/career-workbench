"use client";

import {useEffect,useRef,useState} from "react";
import {CircleHelp,X} from "lucide-react";

const help={
  documents:{
    title:"문서",
    purpose:"경험을 골라 이력서나 경력기술서를 만들고 PDF로 저장할 수 있어요.",
    steps:["내 문서에서 문서 종류를 선택하세요. 첫 경험이 없다면 한 건을 추가하는 안내가 열려요.",
      "이력서 공통 정보는 내 문서에서 편집하세요. 문서 편집에서 포함할 경험과 출력 순서를 정할 수 있어요.",
      "문구 비교·프리셋에서 직무별 표현을 관리하고, 자소서 문항에서 사용할 일화를 찾아보세요."],
  },
  list:{
    title:"경험",
    purpose:"문서에 다시 사용할 업무 사례와 근거를 모으는 곳이에요.",
    steps:["경험 목록에서 새 경험을 추가하거나 기존 경험을 수정하세요.",
      "근거와 내가 한 일을 기록한 뒤, 검토할 경험에서 확인이 필요한 내용을 보완하세요."],
  },
  projects:{
    title:"프로젝트",
    purpose:"같은 사업에 속한 경험을 묶고 참여 기간과 사용 기술을 관리하는 곳이에요.",
    steps:["프로젝트를 선택하고 기간, 기술, 연결할 경험을 확인하세요.",
      "여러 프로젝트를 함께 보고 싶으면 그룹 설정에서 묶어 보세요.",
      "이미 저장한 문서에는 편집 화면에서 원본 변경점을 확인하고 필요한 변경만 반영할 수 있어요."],
  },
} as const;

export default function MenuHelp({section,accountEmail,canImport}:{
  section:keyof typeof help;accountEmail?:string;canImport:boolean;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const seen=useRef(false);
  const [open,setOpen]=useState(false);
  const content=help[section];
  const key=accountEmail?"career-workbench:menu-help:"+accountEmail+":"+section:"";

  useEffect(()=>{
    if(!key)return;
    try{seen.current=localStorage.getItem(key)==="seen";}catch{}
    if(!seen.current)setOpen(true);
  },[key]);

  useEffect(()=>{
    const element=dialog.current;
    if(open&&!element?.open)element?.showModal();
  },[open]);

  function dismiss(){
    setOpen(false);
    seen.current=true;
    if(key)try{localStorage.setItem(key,"seen");}catch{}
  }

  return <>
    <button type="button" className="icon menu-help-trigger" aria-haspopup="dialog" aria-label={content.title+" 도움말"}
      title={content.title+" 도움말"} onClick={()=>setOpen(true)}><CircleHelp size={19}/></button>
    <dialog ref={dialog} className="panel menu-help-dialog" aria-labelledby="menu-help-title" onClose={dismiss}>
      <div className="menu-help-heading">
        <span><CircleHelp size={22} aria-hidden="true"/></span>
        <form method="dialog"><button type="submit" className="icon" aria-label="도움말 닫기"><X size={19}/></button></form>
      </div>
      <h2 id="menu-help-title">{content.title} 도움말</h2>
      <p>{content.purpose}</p>
      <ol>{content.steps.map(step=><li key={step}>{step}</li>)}
        {section==="list"&&canImport&&<li>자료에서 가져오기를 열면 파일로부터 경험 후보를 찾을 수 있어요.</li>}
      </ol>
      <form method="dialog" className="menu-help-actions"><button className="primary">확인</button></form>
    </dialog>
  </>;
}
