import { z } from "zod";
import {questionReviewData} from "./experience-question-review";

export const versions = [
  { key: "base", platform: "사람인", title: "통합본", focus: "공공·ODA·AI 연구를 한 흐름으로" },
  { key: "backend", platform: "사람인", title: "백엔드·인터페이스", focus: "Java / Spring · 외부 API · 트랜잭션" },
  { key: "web", platform: "사람인", title: "Vue·Spring 업무시스템", focus: "업무 흐름 · 상태별 화면 · 피드백" },
  { key: "wanted", platform: "원티드", title: "기본 이력서", focus: "핵심 프로젝트와 역할을 짧게" },
] as const;

export const states = ["근거 확인", "진행 중", "확인 필요"] as const;
export const usage = ["확인 필요", "사용 중", "후보", "미사용"] as const;
export const questions = ["직무 역량", "기술적 문제 해결", "협업·조율", "고객 피드백 반영", "연구·학습", "지원 동기"] as const;
export const technologies = [
  "Java", "Spring", "Vue", "JavaScript", "Spring Boot", "MyBatis", "Oracle", "PostgreSQL",
  "SQL", "Git", "TypeScript", "JSP", "Thymeleaf", "jQuery", "HTML", "CSS",
  "Spring Security", "전자정부프레임워크", "JPA", "Hibernate", "Maven", "Gradle", "Tomcat", "JEUS",
  "SQL Server", "MySQL", "MariaDB", "Redis", "SVN", "REST API", "Swagger / OpenAPI",
  "Postman", "JUnit", "Mockito", "Docker", "Linux", "Nginx", "GitHub Actions", "Railway",
  "Node.js", "Vite", "Phaser", "i18next", "Python", "LangChain", "ChromaDB", "RAG",
] as const;
const line = z.string().max(300);
const body = z.string().max(12000);
const variant = z.object({ draft: body, original: body, usage: z.enum(usage) });
export const experience = z.object({
  id: z.string().regex(/^[a-zA-Z0-9-]{1,48}$/),
  group: line.trim().min(1), project: line.trim().min(1), title: line.trim().min(1),
  period: line, skills: line, tech: z.array(z.enum(technologies)).max(technologies.length),
  directTech: z.array(z.enum(technologies)).max(technologies.length).optional(),
  background: body, requirements: body, problem: body, action: body, result: body,
  status: z.enum(states), location: body, resume: body, improve: body,
  refs: z.array(z.object({label: line.trim().min(1),url: z.string().max(2048).url().regex(/^https?:\/\//i)})).max(20),
  variants: z.object({ base: variant, backend: variant, web: variant, wanted: variant }),
  essays: z.array(z.object({question: line.trim().min(1),usage:z.enum(usage),text:body})).max(20),
  updated: line, revision: z.number().int().nonnegative(),
  questionReview: questionReviewData.optional(),
});
export type Experience = z.infer<typeof experience>;
export function newExperience(group = ""): Experience {
  return { id: crypto.randomUUID(), group, project: group, title: "", period: "", skills: "", tech: [],
    background: "", requirements: "", problem: "", action: "", result: "", status: "확인 필요",
    location: "", refs: [], resume: "", improve: "", variants: {
      base:{draft:"",original:"",usage:"확인 필요"}, backend:{draft:"",original:"",usage:"확인 필요"},
      web:{draft:"",original:"",usage:"확인 필요"}, wanted:{draft:"",original:"",usage:"확인 필요"},
    }, essays:[], updated:"", revision:0 };
}
