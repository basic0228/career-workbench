import { versions } from "./model";
import type { DocumentKind, DocumentVersion } from "./documents";

const presets = {
  base: { headline: "Java·Spring 웹개발 | 공공 업무시스템·해외 ODA",
    summary: "국회 입안지원통합의 핵심 업무를 책임 개발했고, 해외 의회 시스템에서 업무 흐름 구현과 외부 연계를 담당했습니다.",
    ids: ["01","02","03","09","07","10","11","26"] },
  backend: { headline: "Java·Spring 백엔드 | 외부 API·시스템 연계",
    summary: "외부 기관과 솔루션의 API를 연결하고, 업무 단계별 상태·이력 및 트랜잭션을 구현했습니다.",
    ids: ["03","02","21","22","05","17","25","06","23"] },
  web: { headline: "Vue·Spring 업무시스템 개발",
    summary: "의회 업무시스템에서 화면과 서버의 업무 흐름을 구현했습니다. 우즈베키스탄 의사중계 포털, 세네갈 의안제출·동의서명, 국회 입안지원통합 개발 경험이 있습니다.",
    ids: ["07","09","01","10","04","24","13","14","15"] },
  wanted: { headline: "Java·Spring 웹개발 | 국회 입안지원·해외 ODA·AI 연구",
    summary: "공공 의회 시스템의 업무 기능을 개발하고 해외 협력사와 API 연계를 조율했습니다. 공공 법령 데이터 기반 질의응답 연구도 수행했습니다.",
    ids: ["01","03","02","09","07","10","11"] },
};

export function defaultVersions(kind: DocumentKind): DocumentVersion[] {
  return versions.map(v => ({
    id: v.key, kind, source: v.key, title: v.platform+" · "+v.title,
    name:"김신", headline:presets[v.key].headline, summary:presets[v.key].summary,
    company:"주식회사 베스티안소프트", employment:"2021.05–현재 · 재직 중", contact:"",
    experienceIds:[...presets[v.key].ids], wording:{}, revision:0,
  }));
}

