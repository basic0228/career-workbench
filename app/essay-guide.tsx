import {ArrowUpRight,CircleHelp} from "lucide-react";

const criteria=[
  {topic:"관심 개발 분야",criteria:"지원 직무와 연결되는 탐구·실습·구현 사례를 보여준다.",question:"관심을 가진 뒤 직접 해본 일이 있는가?",pages:"2쪽"},
  {topic:"개발을 선택한 이유",criteria:"개발에 관심을 갖게 된 계기를 희망 직무와 연결하고, 이후의 학습과 실천을 설명한다.",question:"왜 이 직무인지, 그 선택을 뒷받침한 행동이 보이는가?",pages:"2쪽"},
  {topic:"기억에 남는 프로젝트",criteria:"프로젝트를 돌아보며 발견한 부족한 점, 피드백, 개선 시도나 후속 학습을 담는다.",question:"문제나 피드백을 받은 뒤 무엇을 바꿨는가?",pages:"2–3쪽"},
  {topic:"팀 프로젝트에서 맡은 역할",criteria:"팀의 목표와 내 역할을 구분하고, 업무 분담·일정 관리·조율에서 기여한 행동을 설명한다.",question:"팀이 한 일 속에서 내가 맡은 부분이 분명한가?",pages:"3쪽"},
  {topic:"지원동기",criteria:"기업의 서비스나 산업, 공고의 담당 업무를 살피고 관련 경험 또는 학습과 연결한다.",question:"이 회사의 이 직무를 택한 이유가 구체적인가?",pages:"3쪽"},
  {topic:"나만의 강점",criteria:"강점 하나를 고르고, 그 강점이 드러난 작업·학습·기록을 근거로 제시한다.",question:"강점을 뒷받침하는 구체적인 경험이나 산출물이 있는가?",pages:"4쪽"},
  {topic:"좋은 코드의 기준",criteria:"내 기준을 정의하고, 유지보수·가독성·협업 등 어떤 상황에서 왜 중요한지 설명한다.",question:"판단 기준과 그 기준을 세운 이유가 함께 있는가?",pages:"4쪽"},
  {topic:"성격의 장점과 단점",criteria:"동료와 일한 사례로 장단점을 보여주고, 단점을 보완하기 위해 실천하는 행동을 담는다.",question:"장단점이 실제 협업 사례와 보완 행동에 연결되는가?",pages:"4쪽"},
];

export default function EssayGuide(){
  return <details className="essay-guide">
    <summary><CircleHelp size={16} aria-hidden="true"/><span>자소서 작성 기준표</span><small>점핏 가이드 · 8개 문항</small></summary>
    <div className="essay-guide-body">
      <div className="essay-guide-scroll" tabIndex={0} aria-label="문항별 자소서 작성 기준표">
        <table aria-label="문항별 자소서 작성 기준표">
          <thead><tr><th scope="col">문항</th><th scope="col">작성 기준</th><th scope="col">제출 전 확인</th></tr></thead>
          <tbody>{criteria.map(row=><tr key={row.topic}>
            <th scope="row">{row.topic}<small>{row.pages}</small></th>
            <td>{row.criteria}</td><td>{row.question}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="essay-guide-foot">
        <p>공고에서 요구한 문항을 먼저 확인하세요. 점핏 가이드 1쪽은 제출 전에 PDF로 변환해 글꼴과 줄바꿈을 점검하도록 안내합니다.</p>
        <a href="https://chatgpt.com/library?file_id=libfile_fde3_f-1a3406e3dc808191808918a889c4149c_a1f5146996948191b4be60f3cbb93856&account_id=personal"
          target="_blank" rel="noreferrer">점핏 가이드 원문 <ArrowUpRight size={13} aria-hidden="true"/></a>
      </div>
    </div>
  </details>;
}
