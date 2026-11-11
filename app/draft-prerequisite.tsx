export function focusDraftInput(id:string){
  const input=document.getElementById(id);
  input?.focus({preventScroll:true});
  input?.scrollIntoView({block:"center"});
}

export default function DraftPrerequisite({id,message,target,label}:{
  id:string;message:string;target?:string;label?:string;
}){
  return <div className="draft-prerequisite" id={id}>
    <small>{message}</small>
    {target&&label&&<button className="quiet" type="button" onClick={()=>focusDraftInput(target)}>{label}</button>}
  </div>;
}
