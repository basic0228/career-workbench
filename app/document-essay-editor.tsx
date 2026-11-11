"use client";

import {useState} from "react";
import {ArrowDown,ArrowLeft,ArrowUp,Check,Plus,Search,Trash2} from "lucide-react";
import type {Experience} from "../data/model";
import {refreshEssaySource,resolveEssaySource,type EssayAnswer,type EssaySource} from "../data/document-essays";

export default function DocumentEssayEditor({answers,items,includedIds,onChange}:{
  answers:EssayAnswer[];items:Experience[];includedIds:string[];onChange:(answers:EssayAnswer[])=>void;
}){
  const [picking,setPicking]=useState(false);
  function update(index:number,patch:Partial<EssayAnswer>){
    onChange(answers.map((answer,i)=>i===index?{...answer,...patch}:answer));
  }
  function move(index:number,direction:-1|1){
    const next=[...answers];
    [next[index],next[index+direction]]=[next[index+direction],next[index]];
    onChange(next);
  }
  return <section className="document-essays">
    <div className="document-essay-heading"><h3>자기소개서</h3>
      <button type="button" className="outline" disabled={answers.length>=20} onClick={()=>setPicking(true)}>
        <Plus size={15}/> 경험 일화 가져오기
      </button>
    </div>
    {picking&&<EssayPicker items={items} includedIds={includedIds} answers={answers}
      onClose={()=>setPicking(false)} onImport={additions=>{onChange([...answers,...additions]);setPicking(false);}}/>}
    {answers.map((answer,index)=>{
      const count=Array.from(answer.text).length;
      const exceeded=answer.characterLimit>0&&count>answer.characterLimit;
      return <article className="document-answer-card" key={answer.id}>
        <div className="document-answer-toolbar"><strong>문항 {index+1}</strong><div>
          <button type="button" className="icon" aria-label={"문항 "+(index+1)+" 위로"} disabled={index===0} onClick={()=>move(index,-1)}><ArrowUp size={15}/></button>
          <button type="button" className="icon" aria-label={"문항 "+(index+1)+" 아래로"} disabled={index===answers.length-1} onClick={()=>move(index,1)}><ArrowDown size={15}/></button>
          <button type="button" className="icon version-delete" aria-label={"문항 "+(index+1)+" 삭제"} onClick={()=>onChange(answers.filter((_,i)=>i!==index))}><Trash2 size={15}/></button>
        </div></div>
        <label className="field"><span>질문 / 문항</span>
          <input required maxLength={300} value={answer.question} onChange={event=>update(index,{question:event.target.value})} placeholder="예: 기술적 문제를 해결한 경험"/>
        </label>
        <label className="field"><span>답변</span><textarea rows={7} maxLength={12000} value={answer.text}
          onChange={event=>update(index,{text:event.target.value})} placeholder="지원 회사의 질문에 맞춰 경험과 일화를 다듬어 주세요."/></label>
        <div className="document-answer-count">
          <label>글자 수 제한 <input type="number" min={0} max={12000} step={1} value={answer.characterLimit||""}
            placeholder="선택" aria-label={"문항 "+(index+1)+" 글자 수 제한"}
            onChange={event=>update(index,{characterLimit:Number(event.target.value)})}/></label>
          <span className={exceeded?"essay-limit-exceeded":""}>{count.toLocaleString()}자{answer.characterLimit>0?" / "+answer.characterLimit.toLocaleString()+"자":""} · 공백 포함</span>
        </div>
        {answer.sources.length>0&&<SourceComparison answer={answer} items={items} onRefresh={(text,sources)=>update(index,{text,sources})}/>}
      </article>;
    })}
    {!answers.length&&!picking&&<p className="studio-hint">경험에 기록한 일화를 가져오거나 새 문항을 직접 작성하세요.</p>}
    <button type="button" className="quiet" disabled={answers.length>=20}
      onClick={()=>onChange([...answers,{id:crypto.randomUUID(),question:"",text:"",characterLimit:0,sources:[]}])}>
      <Plus size={15}/> 직접 문항 추가
    </button>
  </section>;
}

function SourceComparison({answer,items,onRefresh}:{
  answer:EssayAnswer;items:Experience[];onRefresh:(text:string,sources:EssaySource[])=>void;
}){
  const current=answer.sources.map(source=>resolveEssaySource(source,items));
  const changed=current.some(entry=>entry.status==="changed");
  const canRefresh=current.every(entry=>entry.essay?.text.trim());
  const refreshed=answer.sources.map(source=>refreshEssaySource(source,items,new Date().toISOString())).filter(source=>source!==null);
  return <details className="document-source-details">
    <summary>연결된 경험 {answer.sources.length}건{changed&&<span className="badge amber">원본 변경됨</span>}</summary>
    {answer.sources.map((source,index)=>{
      const resolved=current[index];
      const status={same:"가져온 원본과 동일",changed:"원본 변경됨",missing:"원본 일화 없음",ambiguous:"원본 확인 필요"}[resolved.status];
      return <div className="document-source-record" key={index}>
        <strong>{source.experienceTitle}</strong><small>{source.question} · {new Date(source.importedAt).toLocaleDateString("ko-KR",{timeZone:"Asia/Seoul"})} 가져옴 · {status}</small>
        <div className="document-source-columns"><div><b>가져온 원본</b><p>{source.text}</p></div>
          <div><b>현재 원본</b><p>{resolved.essay?.text||"현재 일화를 찾을 수 없습니다. 경험의 자소서 문항을 확인해 주세요."}</p></div>
        </div>
      </div>;
    })}
    {changed&&canRefresh&&<div className="document-source-refresh">
      <b>원본 반영 초안</b><p>{refreshed.map(source=>source.text).join("\n\n")}</p>
      <p className="studio-hint">이 답변을 위 원본 내용으로 다시 구성합니다. 직접 다듬은 문장을 확인한 후 반영하세요.</p>
      <button type="button" className="outline" onClick={()=>onRefresh(refreshed.map(source=>source.text).join("\n\n"),refreshed)}>이 답변에 반영</button>
    </div>}
  </details>;
}

function EssayPicker({items,includedIds,answers,onClose,onImport}:{
  items:Experience[];includedIds:string[];answers:EssayAnswer[];onClose:()=>void;onImport:(answers:EssayAnswer[])=>void;
}){
  const [all,setAll]=useState(false);
  const [query,setQuery]=useState("");
  const [question,setQuestion]=useState("");
  const [selected,setSelected]=useState<string[]>([]);
  const [reviewing,setReviewing]=useState(false);
  const candidates=items.flatMap(item=>item.essays.flatMap((essay,index)=>essay.text.trim()
    ?[{key:item.id+":"+index,item,essay}]:[])).sort((a,b)=>Number(includedIds.includes(b.item.id))-Number(includedIds.includes(a.item.id)));
  const visible=candidates.filter(({item,essay})=>(all||includedIds.includes(item.id))&&(!question||question===essay.question)
    &&[item.title,item.project,essay.question,essay.text].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const choices=candidates.filter(candidate=>selected.includes(candidate.key));
  const questions=[...new Set(candidates.map(candidate=>candidate.essay.question))];
  const alreadyImported=(candidate:typeof candidates[number])=>answers.some(answer=>answer.sources.some(source=>
    source.experienceId===candidate.item.id&&source.question===candidate.essay.question&&source.text===candidate.essay.text));
  const byQuestion=new Map<string,typeof candidates>();
  for(const choice of choices){
    const group=byQuestion.get(choice.essay.question)??[];
    group.push(choice);byQuestion.set(choice.essay.question,group);
  }
  const overLimit=answers.length+byQuestion.size>20||[...byQuestion.values()].some(group=>group.length>10||group.map(c=>c.essay.text).join("\n\n").length>12000);
  function importAnswers(){
    const importedAt=new Date().toISOString();
    onImport([...byQuestion].map(([question,group])=>({
      id:crypto.randomUUID(),question,text:group.map(choice=>choice.essay.text).join("\n\n"),characterLimit:0,
      sources:group.map(({item,essay})=>({experienceId:item.id,experienceTitle:item.title,question:essay.question,text:essay.text,importedAt})),
    })));
  }
  return <div className="essay-import-panel">
    <h4>{reviewing?"가져오기 전 미리보기":"경험 일화 가져오기"}</h4>
    {reviewing?<div>
      {[...byQuestion].map(([question,group])=><div className="essay-import-preview" key={question}>
        <strong>{question}</strong><small>{group.map(choice=>choice.item.title).join(" · ")}</small>
        <p>{group.map(choice=>choice.essay.text).join("\n\n")}</p>
      </div>)}
      <div className="action-split">
        <div className="action-side">
          <button type="button" className="outline" onClick={()=>setReviewing(false)}><ArrowLeft size={15} aria-hidden="true"/> 다시 선택</button>
          <button type="button" className="quiet" onClick={onClose}>취소</button>
        </div>
        <button type="button" className="primary" disabled={overLimit} onClick={importAnswers}><Check size={15}/> 일화 가져오기</button>
      </div>
    </div>:<>
      <p className="studio-hint">현재 문서에 포함된 경험을 먼저 보여줍니다. 같은 문항의 일화는 한 답변으로 묶습니다.</p>
      <div className="essay-import-filters">
        <label className="search"><Search size={15}/><input aria-label="가져올 일화 검색" placeholder="경험·문항·일화 검색" value={query} onChange={event=>setQuery(event.target.value)}/></label>
        <select aria-label="가져올 일화 문항" value={question} onChange={event=>setQuestion(event.target.value)}>
          <option value="">전체 문항</option>{questions.map(question=><option key={question}>{question}</option>)}
        </select>
        <label><input type="checkbox" checked={all} onChange={event=>setAll(event.target.checked)}/> 전체 경험에서 찾기</label>
      </div>
      <div className="essay-import-candidates">
        {visible.map(candidate=>{
          const imported=alreadyImported(candidate);
          return <label key={candidate.key}>
            <input type="checkbox" disabled={imported||selected.length>=10&&!selected.includes(candidate.key)} checked={selected.includes(candidate.key)}
              onChange={event=>setSelected(previous=>event.target.checked?[...previous,candidate.key]:previous.filter(key=>key!==candidate.key))}/>
            <span><strong>{candidate.item.title} · {candidate.essay.question}</strong>
              <small>{candidate.item.project}{imported?" · 이미 가져온 일화":""}</small><p>{candidate.essay.text}</p></span>
          </label>;
        })}
        {!visible.length&&<p>가져올 일화가 없습니다. 전체 경험을 확인하거나 경험의 자소서 일화를 먼저 작성해 주세요.</p>}
      </div>
      {overLimit&&<p className="alert" role="alert">문항은 20개, 한 답변은 일화 10개와 12,000자까지 담을 수 있습니다. 선택을 줄여 주세요.</p>}
      <div className="action-split">
        <button type="button" className="outline" onClick={onClose}>취소</button>
        <div className="action-side">
          <small>{choices.length}개 선택</small>
          <button type="button" className="primary" disabled={!choices.length||overLimit} onClick={()=>setReviewing(true)}>미리보기</button>
        </div>
      </div>
    </>}
  </div>;
}
