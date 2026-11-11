"use client";

import {useRef,useState,type FormEvent} from "react";
import {jobRoles} from "../data/job-role";
import {CircleUserRound, LogOut, X} from "lucide-react";

export type WorkbenchAccount = {
  email:string;
  name:string|null;
  jobRole:string|null;
};

export default function AccountMenu({account}:{account:WorkbenchAccount}) {
  const dialog=useRef<HTMLDialogElement>(null);

  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");

  async function saveRole(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const role=new FormData(event.currentTarget).get("jobRole");
    setBusy(true);
    setMessage("");
    try{
      const response=await fetch("/api/account/job-role",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jobRole:role}),
      });
      if(!response.ok)throw new Error();
      setMessage("직무를 저장했어요. 다음 AI 분석부터 반영돼요.");
    }catch{setMessage("직무를 저장하지 못했어요. 다시 시도해 주세요.");}
    finally{setBusy(false);}
  }

  return <>
    <button type="button" className="icon account-trigger" aria-label="내 계정" title="내 계정"
      aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
      <CircleUserRound size={20}/>
    </button>
    <dialog className="account-dialog" ref={dialog} aria-labelledby="account-title">
      <header>
        <h2 id="account-title">내 계정</h2>
        <button type="button" className="icon" aria-label="닫기" onClick={()=>dialog.current?.close()}><X size={18}/></button>
      </header>
      <div className="account-identity">
        <CircleUserRound size={26}/>
        <div><strong>{account.name||"ChatGPT 계정"}</strong><p>{account.email}</p></div>
      </div>
      <form className="access-form" onSubmit={saveRole}>
        <label className="field"><span>직무</span>
          <select name="jobRole" defaultValue={account.jobRole??""} required disabled={busy}>
            <option value="" disabled>내 직무를 선택해 주세요</option>
            {jobRoles.map(role=><option key={role}>{role}</option>)}
          </select>
        </label>
        <button className="outline" type="submit" disabled={busy}>{busy?"저장 중…":"직무 저장"}</button>
        {message&&<small role="status">{message}</small>}
      </form>
      <form action="/api/account/logout" method="post">
        <button className="outline account-logout" type="submit"><LogOut size={16}/> 작업실 로그아웃</button>
      </form>
    </dialog>
  </>;
}
