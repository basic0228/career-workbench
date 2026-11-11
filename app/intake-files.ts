import {intakeBinaryTypes,intakeExtension} from "../data/experience-intake";

export async function prepareIntakeFiles(files:File[]){
  const form=new FormData();
  const metadata:Array<{name:string;truncated:boolean}>=[];
  for(const file of files){
    if(intakeBinaryTypes[intakeExtension(file.name)]){
      form.append("file",file);
      metadata.push({name:file.name,truncated:false});
      continue;
    }
    let extracted;
    try{extracted=await (await import("./intake-office")).extractIntakeText(file);}
    catch(error){throw Error(file.name+" · "+(error instanceof Error?error.message:"파일을 읽을 수 없어요."));}
    if(!extracted.text)throw Error(file.name+"에서 텍스트를 읽을 수 없어요. PDF로 내보내 다시 올려 주세요.");
    form.append("file",extracted.text);
    metadata.push({name:file.name,truncated:extracted.truncated});
  }
  form.append("metadata",JSON.stringify(metadata));
  return {form,metadata};
}
