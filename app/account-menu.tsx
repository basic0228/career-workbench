"use client";

import {useRef} from "react";
import {CircleUserRound, LogOut, X} from "lucide-react";

export type WorkbenchAccount = {
  email:string;
  name:string|null;
};

export default function AccountMenu({account}:{account:WorkbenchAccount}) {
  const dialog=useRef<HTMLDialogElement>(null);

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
      <form action="/api/account/logout" method="post">
        <button className="outline account-logout" type="submit"><LogOut size={16}/> 작업실 로그아웃</button>
      </form>
    </dialog>
  </>;
}
