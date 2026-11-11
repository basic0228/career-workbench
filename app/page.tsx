import Workbench from "./workbench";
import AccountAccess from "./account-access";
import { getAccountSession } from "./workbench-auth";
import seed from "../data/experiences.json";
import { experience } from "../data/model";

export const dynamic = "force-dynamic";

const legacyLinks={
  saramin:"https://brandapp-m.saramin.co.kr/member/resume/view?res_idx=39828625",
  wanted:"https://www.wanted.co.kr/cv/dltYXE8FCQwCCAIHREM",
};

export default async function Home() {
  const user=await getAccountSession();
  if(!user||user.temporaryPassword||user.setupOnly){
    return <AccountAccess signupEnabled={process.env.ALLOW_SIGNUP==="true"}/>;
  }
  return <Workbench
    initial={user.legacy?seed.map((item)=>experience.parse(item)):[]}
    account={{email:user.email,name:user.fullName,jobRole:user.jobRole}}
    legacyLinks={user.legacy?legacyLinks:undefined}
  />;
}
