"use client";

import { useState } from "react";
import { customJobRoleLimit, jobRole, jobRoles } from "../data/job-role";

export default function JobRoleFields({initialRole,disabled=false}:{
  initialRole?:string|null;
  disabled?:boolean;
}) {
  const preset=jobRole.safeParse(initialRole);
  const [role,setRole]=useState(preset.success?preset.data:initialRole?"기타":"");
  const [custom,setCustom]=useState(preset.success?"":initialRole??"");

  return <>
    <label className="field"><span>직무</span>
      <select name="jobRole" value={role} onChange={event=>{
        const selected=jobRole.safeParse(event.target.value);
        if(selected.success)setRole(selected.data);
      }} required disabled={disabled}>
        <option value="" disabled>내 직무를 선택해 주세요</option>
        {jobRoles.map(option=><option key={option}>{option}</option>)}
      </select>
      <small>AI가 자료에서 내 직무와 관련된 경험을 우선 찾아요.</small>
    </label>
    {role==="기타"&&<label className="field"><span>직무명 직접 입력</span>
      <input name="customJobRole" value={custom} onChange={event=>setCustom(event.target.value)}
        placeholder="예: 기술 문서 작성자" maxLength={customJobRoleLimit} required disabled={disabled}/>
    </label>}
  </>;
}
