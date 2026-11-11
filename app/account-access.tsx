"use client";

import { useState, type FormEvent } from "react";
import { jobRoles } from "../data/job-role";
import { Layers3, LockKeyhole } from "lucide-react";

export default function AccountAccess({signupEnabled}:{
  signupEnabled:boolean;
}) {
  const [signup,setSignup]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const title=signup?"회원가입":"로그인";
  const endpoint="/api/account/"+(signup?"signup":"login");

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const data=new FormData(event.currentTarget);
    const password=data.get("password");
    if(signup&&password!==data.get("confirmation")){
      setError("비밀번호가 서로 다릅니다.");
      return;
    }
    const input={email:data.get("email"),password,...(signup?{jobRole:data.get("jobRole")}:{})};
    setBusy(true);
    setError("");
    try{
      const response=await fetch(endpoint,{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input),
      });
      if(!response.ok){
        const result=await response.json().catch(()=>null) as {error?:string}|null;
        throw new Error(result?.error??"잠시 뒤 다시 시도해 주세요.");
      }
      window.location.replace("/");
    }catch(error){
      setError(error instanceof Error?error.message:"요청을 완료하지 못했습니다.");
      setBusy(false);
    }
  }

  return <main className="access-screen">
    <section className="access-card" aria-labelledby="access-title">
      <span className="access-icon"><Layers3 size={25}/></span>
      <h1 id="access-title">경력 작업실</h1>
      <p>{signup?"이메일을 아이디로 사용해 내 작업실을 만드세요.":"이메일과 비밀번호를 입력해 작업실을 열어요."}</p>
      <form key={title} className="access-form" method="post" action={endpoint} onSubmit={submit}>
        <label className="field"><span>이메일</span>
          <input name="email" type="email" autoComplete="username" maxLength={254} required/>
        </label>
        <label className="field"><span>비밀번호</span>
          <input name="password" type="password" autoComplete={signup?"new-password":"current-password"}
            minLength={signup?12:undefined} maxLength={128} required/>
        </label>
        {signup&&<label className="field"><span>비밀번호 확인</span>
          <input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required/>
          <small>비밀번호는 12자 이상으로 입력해 주세요.</small>
        </label>}
        {signup&&<label className="field"><span>직무</span>
          <select name="jobRole" defaultValue="" required>
            <option value="" disabled>내 직무를 선택해 주세요</option>
            {jobRoles.map(role=><option key={role}>{role}</option>)}
          </select>
          <small>AI가 자료에서 내 직무와 관련된 경험을 우선 찾아요.</small>
        </label>}
        {error&&<p className="alert" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}><LockKeyhole size={16}/>{busy?"처리 중…":title}</button>
      </form>
      {signupEnabled&&<button type="button" className="quiet access-switch" disabled={busy} onClick={()=>{
        setSignup(!signup);setError("");
      }}>{signup?"로그인으로 돌아가기":"회원가입"}</button>}
    </section>
  </main>;
}
