import {z} from "zod";

const line=z.string().trim().max(200);
const named=line.min(1);
const monthPattern=/^(\d{4})[.-](0[1-9]|1[0-2])$/;
const month=z.string().trim().regex(monthPattern, "날짜를 YYYY.MM 형식으로 입력해 주세요.").transform(value=>value.replace(".", "-"));
const optionalMonth=z.union([month,z.literal("")]);
const career=z.object({
  company:named, start:month, end:optionalMonth, current:z.boolean(),
  position:line, role:line, responsibilities:z.string().trim().max(3000),
}).superRefine((entry,ctx)=>{
  if(entry.current&&entry.end)ctx.addIssue({code:z.ZodIssueCode.custom,path:["end"],message:"재직 중인 경력은 종료월을 비워 주세요."});
  if(!entry.current&&!entry.end)ctx.addIssue({code:z.ZodIssueCode.custom,path:["end"],message:"종료된 경력의 종료월을 입력해 주세요."});
  if(entry.end&&entry.end<entry.start)ctx.addIssue({code:z.ZodIssueCode.custom,path:["end"],message:"종료월은 시작월 이후여야 합니다."});
});
const credential=z.object({name:named,issuer:line,earned:optionalMonth});
const language=z.object({language:named,test:line,score:line,earned:optionalMonth});

export const resumeProfile=z.object({
  name:line,
  email:z.union([line.email("이메일 주소를 확인해 주세요."),z.literal("")]),
  phone:line,
  portfolio:z.union([line.url().regex(/^https?:\/\//i),z.literal("")]),
  education:z.object({school:line,major:line,gpa:line}),
  careers:z.array(career).max(20),
  certificates:z.array(credential).max(20),
  languages:z.array(language).max(20),
  awards:z.array(credential).max(20),
  revision:z.number().int().nonnegative(),
});
export type ResumeProfile=z.infer<typeof resumeProfile>;

function formatDomesticPhone(digits:string) {
  if(digits.startsWith("010")&&digits.length!==11)return null;
  const prefixLength=/^02\d{7,8}$/.test(digits)?2
    : /^050\d{9}$/.test(digits)?4
    : /^0[1-9]\d{8,9}$/.test(digits)?3:0;
  if(!prefixLength||digits.startsWith("02")&&prefixLength!==2)return null;
  return [digits.slice(0,prefixLength),digits.slice(prefixLength,-4),digits.slice(-4)].join("-");
}

export function formatProfilePhone(value:string) {
  const input=value.trim();
  if(!input)return "";
  if(!/^\+?[\d\s().-]+$/.test(input))return null;
  const digits=input.replace(/\D/g,"");
  if(!input.startsWith("+"))return formatDomesticPhone(digits);
  if(digits.startsWith("82")){
    const domestic=formatDomesticPhone("0"+digits.slice(2).replace(/^0/,""));
    return domestic?"+82-"+domestic.slice(1):null;
  }
  return /^[1-9]\d{7,14}$/.test(digits)?"+"+digits:null;
}

export const resumeProfileInput=resumeProfile.extend({
  name:named,
  phone:line.transform((value,ctx)=>{
    const formatted=formatProfilePhone(value);
    if(formatted!==null)return formatted;
    ctx.addIssue({code:z.ZodIssueCode.custom,message:"연락처를 전화번호 형식으로 입력해 주세요. 예: 010-1234-5678"});
    return z.NEVER;
  }),
});

export function emptyResumeProfile(name=""):ResumeProfile {
  return {name,email:"",phone:"",portfolio:"",education:{school:"",major:"",gpa:""},
    careers:[],certificates:[],languages:[],awards:[],revision:0};
}

export const profileMonth=(value:string)=>value.replace("-", ".");
export const profileCareerPeriod=(entry:ResumeProfile["careers"][number])=>
  profileMonth(entry.start)+"–"+(entry.current?"현재":profileMonth(entry.end));

const seoulMonth=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit"});

function monthIndex(value:string) {
  const match=monthPattern.exec(value.trim());
  return match?Number(match[1])*12+Number(match[2])-1:null;
}

export function profileCareerDuration(careers:ResumeProfile["careers"],now=new Date()) {
  const parts=seoulMonth.formatToParts(now);
  const year=Number(parts.find(part=>part.type==="year")?.value);
  const month=Number(parts.find(part=>part.type==="month")?.value);
  const current=year*12+month-1;
  const periods=careers.flatMap(entry=>{
    const start=monthIndex(entry.start);
    const end=entry.current?current:monthIndex(entry.end);
    if(start===null||end===null||start>end||start>current)return [];
    return [{start,end:Math.min(end,current)}];
  }).sort((a,b)=>a.start-b.start);
  if(!periods.length)return "";

  // Count elapsed months, merging overlapping and adjacent employment periods.
  let total=0,coveredUntil=0;
  for(const {start,end} of periods){
    total+=Math.max(0,end-Math.max(start,coveredUntil));
    coveredUntil=Math.max(coveredUntil,end);
  }
  if(!total)return "1개월 미만";
  const years=Math.floor(total/12),months=total%12;
  return [years&&years+"년",months&&months+"개월"].filter(Boolean).join(" ");
}
