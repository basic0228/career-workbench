"use client";

import {createContext,useCallback,useContext,useEffect,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {Check,CircleAlert,Info} from "lucide-react";

type Tone="success"|"error"|"info";
type Notify=(message:string,tone?:Tone)=>void;
const Notifications=createContext<Notify>(()=>{});

export function useNotify(){
  return useContext(Notifications);
}

export default function NotificationProvider({children}:{children:ReactNode}){
  const [notice,setNotice]=useState<{message:string;tone:Tone}|null>(null);
  const [host,setHost]=useState<HTMLElement|null>(null);
  const notify=useCallback<Notify>((message,tone="success")=>setNotice({message,tone}),[]);

  useEffect(()=>{
    function findHost(){
      const dialogs=document.querySelectorAll<HTMLDialogElement>("dialog:modal");
      setHost(dialogs[dialogs.length-1]??document.body);
    }
    findHost();
    const observer=new MutationObserver(findHost);
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["open"]});
    return ()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    if(!notice)return;
    const timer=window.setTimeout(()=>setNotice(null),notice.tone==="error"?7500:4500);
    return ()=>window.clearTimeout(timer);
  },[notice]);

  const Icon=notice?.tone==="error"?CircleAlert:notice?.tone==="info"?Info:Check;
  const visual=notice&&<span className={`toast toast-${notice.tone}`}><Icon size={18} aria-hidden="true"/>{notice.message}</span>;
  return <Notifications.Provider value={notify}>
    {children}
    {host&&createPortal(<div className="toast-viewport">
      <div role="status" aria-atomic="true">{notice?.tone!=="error"&&visual}</div>
      <div role="alert" aria-atomic="true">{notice?.tone==="error"&&visual}</div>
    </div>,host)}
  </Notifications.Provider>;
}
