import {emptyResumeProfile,type ResumeProfile} from "./resume-profile";

export const defaultResumeProfile:ResumeProfile={
  ...emptyResumeProfile("김신"),
  careers:[{company:"주식회사 베스티안소프트",start:"2021-05",end:"",current:true,position:"대리",role:"",responsibilities:""}],
};
