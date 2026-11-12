import {unzipSync} from "fflate";
import {intakeExtension,intakeTextLimit} from "../data/experience-intake";

const decoder=new TextDecoder();
const nodes=(parent:Document|Element,name:string)=>Array.from(parent.getElementsByTagNameNS("*",name));
const text=(parent:Element,name:string)=>nodes(parent,name).map(node=>node.textContent??"").join("");

function parseXml(bytes:Uint8Array) {
  const source=decoder.decode(bytes);
  if(/<!DOCTYPE/i.test(source))throw Error("지원하지 않는 문서 구조입니다.");
  const doc=new DOMParser().parseFromString(source,"application/xml");
  if(nodes(doc,"parsererror").length)throw Error("문서 구조를 읽을 수 없습니다.");
  return doc;
}

function* wordLines(files:Record<string,Uint8Array>){
  const body=files["word/document.xml"];
  if(!body)return;
  for(const [index,paragraph] of nodes(parseXml(body),"p").entries()){
    const line=text(paragraph,"t").trim();
    if(line)yield `문단 ${index+1}: ${line}`;
  }
}

function* sheetLines(files:Record<string,Uint8Array>){
  const workbook=files["xl/workbook.xml"],rels=files["xl/_rels/workbook.xml.rels"];
  const shared=files["xl/sharedStrings.xml"];
  const strings=shared?nodes(parseXml(shared),"si").map(item=>text(item,"t")):[];
  const names=new Map<string,string>();
  if(workbook&&rels){
    const paths=new Map(nodes(parseXml(rels),"Relationship").map(rel=>[rel.getAttribute("Id"),rel.getAttribute("Target")??""]));
    for(const sheet of nodes(parseXml(workbook),"sheet")){
      const id=sheet.getAttribute("r:id")??Array.from(sheet.attributes).find(attr=>attr.localName==="id")?.value;
      const target=id?paths.get(id):undefined;
      if(!target)continue;
      const path=target.startsWith("/")?target.slice(1):"xl/"+target.replace(/^\.\//,"");
      names.set(path,sheet.getAttribute("name")??path);
    }
  }
  for(const path of Object.keys(files).filter(name=>/^xl\/worksheets\/[^/]+\.xml$/.test(name))){
    const name=names.get(path)??path.split("/").at(-1);
    if(/^(접속정보|계정정보|비밀번호|credentials|passwords?)$/i.test(name?.replace(/\s/g,"")??""))continue;
    for(const [index,row] of nodes(parseXml(files[path]),"row").entries()){
      const cells=nodes(row,"c").map(cell=>{
        const type=cell.getAttribute("t"),value=text(cell,"v");
        const content=type==="s"?strings[Number(value)]??"":type==="inlineStr"?text(cell,"t"):value;
        return content.trim()?`${cell.getAttribute("r")??""} ${content}`.trim():"";
      }).filter(Boolean);
      if(cells.length)yield `시트 ${name} / ${row.getAttribute("r")??index+1}행: ${cells.join(" | ")}`;
    }
  }
}

function* slideLines(files:Record<string,Uint8Array>){
  const paths=Object.keys(files).filter(name=>/^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  for(const path of paths){
    const number=path.match(/slide(\d+)\.xml$/)?.[1];
    const parts=nodes(parseXml(files[path]),"p").map(part=>text(part,"t").trim()).filter(Boolean);
    if(parts.length)yield `슬라이드 ${number}: ${parts.join(" | ")}`;
  }
}

async function legacySheetText(bytes:Uint8Array){
  const {read,utils}=await import("@e965/xlsx");
  const workbook=read(bytes,{type:"array",cellFormula:false,cellHTML:false});
  function* lines(){
    for(const name of workbook.SheetNames){
      if(/^(접속정보|계정정보|비밀번호|credentials|passwords?)$/i.test(name.replace(/\s/g,"")))continue;
      const sheet=workbook.Sheets[name];
      const rows=new Map<number,string[]>();
      for(const address of Object.keys(sheet)){
        if(!/^[A-Z]+[1-9]\d*$/.test(address))continue;
        const value=utils.format_cell(sheet[address]).trim();
        if(!value)continue;
        const row=utils.decode_cell(address).r+1;
        const cells=rows.get(row)??[];
        cells.push(address+" "+value);
        rows.set(row,cells);
      }
      for(const [row,cells] of [...rows].sort(([a],[b])=>a-b))
        yield `시트 ${name} / ${row}행: ${cells.join(" | ")}`;
    }
  }
  return boundedText(lines());
}

export async function extractIntakeText(file:File){
  const bytes=new Uint8Array(await file.arrayBuffer());
  const extension=intakeExtension(file.name);
  if(extension==="xls")return legacySheetText(bytes);
  if(!["docx","xlsx","pptx"].includes(extension)){
    let value:string;
    if(bytes[0]===0xff&&bytes[1]===0xfe)value=new TextDecoder("utf-16le").decode(bytes);
    else if(bytes[0]===0xfe&&bytes[1]===0xff)value=new TextDecoder("utf-16be").decode(bytes);
    else {
      try{value=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
      catch{value=new TextDecoder("euc-kr").decode(bytes);}
    }
    const cap=2*intakeTextLimit;
    const lines=value.slice(0,cap).split(/\r?\n/).map((line,index)=>line.trim()?`${index+1}행: ${line}`:"");
    const result=boundedText(lines);
    return {...result,truncated:result.truncated||value.length>cap};
  }
  let expanded=0;
  const files=unzipSync(bytes,{filter:({name,originalSize})=>{
    if(!/^(word\/document\.xml|xl\/(?:sharedStrings|workbook)\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/worksheets\/[^/]+\.xml|ppt\/slides\/slide\d+\.xml)$/.test(name))return false;
    expanded+=originalSize;
    if(originalSize>6*1024*1024||expanded>12*1024*1024)throw Error("문서 내용이 너무 큽니다. 필요한 시트나 쪽만 골라 다시 올려 주세요.");
    return true;
  }});
  const lines=extension==="xlsx"?sheetLines(files):extension==="pptx"?slideLines(files):wordLines(files);
  return boundedText(lines);
}

function boundedText(lines:Iterable<string>){
  let text="";
  for(const line of lines){
    if(!line)continue;
    if(text.length+line.length+1>intakeTextLimit){
      text+=line.slice(0,Math.max(0,intakeTextLimit-text.length-80));
      return {text:text.trim(),truncated:true};
    }
    text+=line+"\n";
  }
  return {text:text.trim(),truncated:false};
}
