"use client";

import {useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import {ArrowLeft,Check,Database,Plus,Settings,X} from "lucide-react";
import {emptyResumeProfile,formatProfilePhone,profileCareerDuration,profileCareerPeriod,profileMonth,resumeProfile,resumeProfileInput,type ResumeProfile} from "../data/resume-profile";

const endpoint="/api/resume-profile";
const emptyCareer:ResumeProfile["careers"][number]={company:"",start:"",end:"",current:false,position:"",role:"",responsibilities:""};
const emptyCredential={name:"",issuer:"",earned:""};
const emptyLanguage={language:"",test:"",score:"",earned:""};

export default function ResumeProfileCard({legacy=false}:{legacy?:boolean}){
  const [profile,setProfile]=useState(()=>emptyResumeProfile());
  const [loaded,setLoaded]=useState(false);
  const [open,setOpen]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(endpoint,{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error();
        return resumeProfile.parse(await response.json());
      })
      .then(value=>{if(!controller.signal.aborted){setProfile(value);setLoaded(true);}})
      .catch(()=>{if(!controller.signal.aborted)setError("이력서 공통 정보를 불러오지 못했습니다.");});
    return ()=>controller.abort();
  },[attempt]);

  const careers=[...profile.careers].sort((a,b)=>Number(b.current)-Number(a.current)||b.start.localeCompare(a.start));
  const recent=careers[0];
  const heading=recent?[recent.company,recent.position].filter(Boolean).join(" · "):"이력서 공통 정보";
  const totalCareer=profileCareerDuration(careers);
  const summary=[recent&&profileCareerPeriod(recent),totalCareer&&"총 경력 "+totalCareer,legacy&&"기존 사람인 이력서 보존"].filter(Boolean).join(" · ");
  return <>
    <div className="employment profile-employment">
      <span className="metric-icon violet"><Database size={18}/></span>
      <div className="profile-employment-text"><strong>{heading}</strong><small>{summary}</small></div>
      <div className="profile-employment-actions">
        {recent&&<span className={`badge ${recent.current?"green":""}`}>{recent.current?"재직 중":"경력 종료"}</span>}
        <button type="button" className="icon profile-settings" aria-label="이력서 공통 정보 설정"
          title="이력서 공통 정보 설정" disabled={!loaded} onClick={()=>{setOpen(true);setNotice("");}}><Settings size={19}/></button>
      </div>
    </div>
    {error&&<p className="alert" role="alert">{error} <button className="quiet" type="button" onClick={()=>{setError("");setAttempt(value=>value+1);}}>다시 불러오기</button></p>}
    {notice&&<p className="profile-saved" role="status">{notice}</p>}
    {open&&<ProfileEditor initial={profile} onClose={()=>setOpen(false)} onSave={value=>{setProfile(value);setOpen(false);setNotice("이력서 공통 정보를 저장했습니다.");}}/>}
  </>;
}

function Field({label,value,onChange,placeholder,type="text",required=false}:{
  label:string;value:string;onChange:(value:string)=>void;placeholder?:string;type?:string;required?:boolean;
}){
  return <label className="field"><span>{label}{required?" *":""}</span>
    <input type={type} value={value} required={required} maxLength={200} placeholder={placeholder} onChange={event=>onChange(event.target.value)}/>
  </label>;
}

function ProfileSection({title,action,children}:{title:string;action?:ReactNode;children:ReactNode}){
  return <section className="profile-section"><div className="profile-section-head"><h3>{title}</h3>{action}</div>{children}</section>;
}

function RecordHeading({title,onRemove}:{title:string;onRemove:()=>void}){
  return <div className="profile-record-head"><strong>{title}</strong>
    <button type="button" className="icon" aria-label={title+" 삭제"} onClick={onRemove}><X size={16}/></button>
  </div>;
}

function ProfileEditor({initial,onClose,onSave}:{
  initial:ResumeProfile;onClose:()=>void;onSave:(value:ResumeProfile)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState(()=>structuredClone(initial));
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{if(dialog.current)dialog.current.scrollTop=0;},[preview]);
  const set=<K extends keyof ResumeProfile>(key:K,value:ResumeProfile[K])=>setDraft(previous=>({...previous,[key]:value}));

  function review(event:FormEvent){
    event.preventDefault();
    const parsed=resumeProfileInput.safeParse(draft);
    if(!parsed.success){
      const issue=parsed.error.issues[0];
      const [key,index]=issue.path;
      const labels={careers:"경력",certificates:"자격",languages:"어학",awards:"수상"};
      const section=labels[key as keyof typeof labels];
      const prefix=section&&typeof index==="number"?section+" "+(index+1)+" · ":"";
      setError(prefix+(issue.code==="too_small"?"필수 입력란을 확인해 주세요.":issue.code==="invalid_union"?"날짜, 이메일 또는 링크 형식을 확인해 주세요.":issue.message));
      return;
    }
    setDraft(parsed.data);setPreview(true);setError("");
  }

  async function save(){
    if(!preview||busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft)});
      const result=await response.json();
      if(!response.ok)throw Error((result as {error?:string}).error??"이력서 정보를 저장하지 못했습니다.");
      onSave(resumeProfile.parse(result));
    }catch(err){
      setError(err instanceof Error?err.message:"이력서 정보를 저장하지 못했습니다.");
    }finally{setBusy(false);}
  }

  function credentialSection(key:"certificates"|"awards"){
    const isAward=key==="awards",label=isAward?"수상":"자격";
    return <ProfileSection key={key} title={label} action={<button type="button" className="quiet" disabled={draft[key].length>=20}
      onClick={()=>set(key,[...draft[key],{...emptyCredential}])}><Plus size={15}/> {label} 추가</button>}>
      {draft[key].map((entry,index)=>{
        const update=(value:Partial<typeof entry>)=>set(key,draft[key].map((row,i)=>i===index?{...row,...value}:row));
        return <div className="profile-record" key={index}>
          <RecordHeading title={label+" "+(index+1)} onRemove={()=>set(key,draft[key].filter((_,i)=>i!==index))}/>
          <div className="form-grid">
            <Field label={isAward?"수상명":"자격증명"} value={entry.name} required placeholder={isAward?"예: 공모전 우수상":"예: 정보처리기사"} onChange={name=>update({name})}/>
            <Field label={isAward?"주최 기관":"발급 기관"} value={entry.issuer} placeholder="예: 한국산업인력공단" onChange={issuer=>update({issuer})}/>
            <Field label={isAward?"수상월":"취득월"} value={entry.earned} placeholder="예: 2025.06" onChange={earned=>update({earned})}/>
          </div>
        </div>;
      })}
      {!draft[key].length&&<p className="profile-empty">등록한 {label} 내역이 없습니다.</p>}
    </ProfileSection>;
  }

  return <dialog className="editor resume-profile-editor" ref={dialog} aria-labelledby="profile-editor-title"
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="editor-head">
      <div><div className="eyebrow">{preview?"STEP 02 / REVIEW":"STEP 01 / EDIT"}</div>
        <h2 id="profile-editor-title">{preview?"저장 전 미리보기":"이력서 공통 정보"}</h2>
        <p>{preview?"저장할 기본정보와 경력 항목을 확인하세요.":"기본정보, 최종학력, 경력과 이력을 한곳에 기록하세요."}</p>
      </div>
      <button className="icon" type="button" aria-label="닫기" disabled={busy} onClick={onClose}><X size={22}/></button>
    </div>
    {preview?<div className="editor-body">
      <ProfilePreview profile={draft}/>
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions">
        <button className="outline" type="button" disabled={busy} onClick={()=>{setPreview(false);setError("");}}><ArrowLeft size={16}/> 편집으로</button>
        <button className="primary" type="button" disabled={busy} onClick={save}><Check size={16}/> {busy?"저장 중":"공통 정보 저장"}</button>
      </div>
    </div>:<form className="editor-body" onSubmit={review}>
      <ProfileSection title="기본정보">
        <div className="form-grid">
          <Field label="이름" value={draft.name} required onChange={value=>set("name",value)}/>
          <Field label="이메일" value={draft.email} type="email" placeholder="예: name@example.com" onChange={value=>set("email",value)}/>
          <label className="field"><span>연락처 (전화번호)</span>
            <input type="tel" autoComplete="tel" maxLength={40} value={draft.phone} placeholder="예: 010-1234-5678"
              onChange={event=>set("phone",event.target.value)} onBlur={event=>{
                const formatted=formatProfilePhone(event.target.value);
                if(formatted!==null)set("phone",formatted);
              }}/>
          </label>
          <Field label="포트폴리오 링크" value={draft.portfolio} type="url" placeholder="예: https://github.com/username" onChange={value=>set("portfolio",value)}/>
        </div>
      </ProfileSection>
      <ProfileSection title="최종학력">
        <div className="form-grid">
          <Field label="출신학교" value={draft.education.school} placeholder="예: 한국대학교" onChange={school=>set("education",{...draft.education,school})}/>
          <Field label="전공" value={draft.education.major} placeholder="예: 컴퓨터공학" onChange={major=>set("education",{...draft.education,major})}/>
          <Field label="학점" value={draft.education.gpa} placeholder="예: 3.8 / 4.5" onChange={gpa=>set("education",{...draft.education,gpa})}/>
        </div>
      </ProfileSection>
      <ProfileSection title="경력" action={<button className="quiet" type="button" disabled={draft.careers.length>=20}
        onClick={()=>set("careers",[...draft.careers,{...emptyCareer}])}><Plus size={15}/> 경력 추가</button>}>
        <div className="profile-duration">
          <strong>총 경력 기간</strong>
          <output aria-label="자동 계산된 총 경력 기간">{profileCareerDuration(draft.careers)||"재직 기간 입력 후 계산"}</output>
          <p className="profile-empty">시작월과 종료월의 차이를 합산해요. 재직 중이면 이번 달까지 계산하며, 겹친 기간은 한 번만 포함해요.</p>
        </div>
        {draft.careers.map((entry,index)=>{
          const update=(value:Partial<typeof entry>)=>set("careers",draft.careers.map((row,i)=>i===index?{...row,...value}:row));
          return <div className="profile-record" key={index}>
            <RecordHeading title={entry.company||"경력 "+(index+1)} onRemove={()=>set("careers",draft.careers.filter((_,i)=>i!==index))}/>
            <div className="form-grid">
              <Field label="회사명" value={entry.company} required placeholder="예: 주식회사 예시" onChange={company=>update({company})}/>
              <Field label="직급 / 직책" value={entry.position} placeholder="예: 대리 / 개발 담당" onChange={position=>update({position})}/>
              <Field label="재직 시작월" value={entry.start} required placeholder="예: 2021.05" onChange={start=>update({start})}/>
              {!entry.current&&<Field label="재직 종료월" value={entry.end} required placeholder="예: 2026.10" onChange={end=>update({end})}/>}
              <label className="profile-current"><input type="checkbox" checked={entry.current}
                onChange={event=>update({current:event.target.checked,end:event.target.checked?"":entry.end})}/> 재직 중</label>
              <Field label="직무" value={entry.role} placeholder="예: Java 백엔드 개발" onChange={role=>update({role})}/>
            </div>
            <label className="field"><span>담당업무</span><textarea rows={3} maxLength={3000} value={entry.responsibilities}
              placeholder="예: 업무시스템 개발, 외부 API 연계, 통합테스트 및 협력사 조율" onChange={event=>update({responsibilities:event.target.value})}/></label>
          </div>;
        })}
      </ProfileSection>
      {credentialSection("certificates")}
      <ProfileSection title="어학" action={<button type="button" className="quiet" disabled={draft.languages.length>=20}
        onClick={()=>set("languages",[...draft.languages,{...emptyLanguage}])}><Plus size={15}/> 어학 추가</button>}>
        {draft.languages.map((entry,index)=>{
          const update=(value:Partial<typeof entry>)=>set("languages",draft.languages.map((row,i)=>i===index?{...row,...value}:row));
          return <div className="profile-record" key={index}>
            <RecordHeading title={"어학 "+(index+1)} onRemove={()=>set("languages",draft.languages.filter((_,i)=>i!==index))}/>
            <div className="form-grid">
              <Field label="언어" value={entry.language} required placeholder="예: 영어" onChange={language=>update({language})}/>
              <Field label="시험 / 자격명" value={entry.test} placeholder="예: OPIc" onChange={test=>update({test})}/>
              <Field label="점수 / 등급" value={entry.score} placeholder="예: IH" onChange={score=>update({score})}/>
              <Field label="취득월" value={entry.earned} placeholder="예: 2025.06" onChange={earned=>update({earned})}/>
            </div>
          </div>;
        })}
        {!draft.languages.length&&<p className="profile-empty">등록한 어학 내역이 없습니다.</p>}
      </ProfileSection>
      {credentialSection("awards")}
      {error&&<p className="alert" role="alert">{error}</p>}
      <div className="editor-actions"><button className="outline" type="button" onClick={onClose}>취소</button>
        <button className="primary" type="submit">저장 전 미리보기</button></div>
    </form>}
  </dialog>;
}

function ProfilePreview({profile}:{profile:ResumeProfile}){
  const rows=[
    ["이름",profile.name],["이메일",profile.email],["연락처",profile.phone],["포트폴리오",profile.portfolio],
    ["최종학력",[profile.education.school,profile.education.major,profile.education.gpa&&"학점 "+profile.education.gpa].filter(Boolean).join(" · ")],
    ["총 경력 기간",profileCareerDuration(profile.careers)],
  ].filter(([,value])=>value);
  return <dl className="preview-list">
    {rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    {profile.careers.map((entry,index)=><div key={index}><dt>{entry.company} · {profileCareerPeriod(entry)}</dt>
      {[entry.position,entry.role].filter(Boolean).length>0&&<dd>{[entry.position,entry.role].filter(Boolean).join(" · ")}</dd>}
      {entry.responsibilities&&<dd>{entry.responsibilities}</dd>}
    </div>)}
    {([["자격",profile.certificates],["수상",profile.awards]] as const).map(([label,entries])=>entries.length>0&&<div key={label}>
      <dt>{label}</dt>{entries.map((entry,index)=><dd key={index}>{[entry.name,entry.issuer,profileMonth(entry.earned)].filter(Boolean).join(" · ")}</dd>)}
    </div>)}
    {profile.languages.length>0&&<div><dt>어학</dt>{profile.languages.map((entry,index)=><dd key={index}>
      {[entry.language,entry.test,entry.score,profileMonth(entry.earned)].filter(Boolean).join(" · ")}
    </dd>)}</div>}
  </dl>;
}
