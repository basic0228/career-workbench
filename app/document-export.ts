import {PDFDocument,rgb,type PDFFont,type PDFPage} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type {TemplateKey} from "../data/documents";

type TextBlock={kind:"kicker"|"name"|"headline"|"contact"|"section"|"project"|"period"|"entry"|"body"|"bullet"|"detail";text:string};
export type ExportBlock=TextBlock|{kind:"skills";labels:string[]};
const WIDTH=595.28,HEIGHT=841.89,MARGIN=43;
const ink=rgb(.09,.13,.18);
const muted=rgb(.27,.33,.40);
const palettes={
  classic:rgb(.13,.20,.29), modern:rgb(.13,.29,.44),
  project:rgb(.13,.38,.32), scan:rgb(.13,.24,.38),
};
const styles:Record<TextBlock["kind"],{size:number;before:number;after:number;bold?:boolean;indent?:number}> = {
  kicker:{size:9,before:0,after:5,bold:true}, name:{size:26,before:0,after:6,bold:true},
  headline:{size:12,before:0,after:5,bold:true}, contact:{size:10,before:0,after:5},
  section:{size:12,before:14,after:7,bold:true}, project:{size:11,before:8,after:3,bold:true},
  period:{size:9,before:0,after:5}, entry:{size:10.5,before:4,after:4,bold:true},
  body:{size:10.5,before:0,after:5}, bullet:{size:10.5,before:0,after:4,indent:10},
  detail:{size:10,before:0,after:4,indent:8},
};

const content=(node:Element|null)=>node?.textContent?.trim()??"";
export function extractExportBlocks(article:HTMLElement):ExportBlock[] {
  const blocks:ExportBlock[]=[];
  function add(kind:TextBlock["kind"],value:string){if(value)blocks.push({kind,text:value});}
  function addSkills(list:Element){
    const labels=Array.from(list.children).map(content).filter(Boolean);
    if(labels.length)blocks.push({kind:"skills",labels});
  }
  const header=article.querySelector(".doc-header");
  if(header){
    add("kicker",content(header.querySelector(".doc-kicker")));add("name",content(header.querySelector("h2")));
    add("headline",content(header.querySelector("p")));
    add("contact",Array.from(header.querySelectorAll(".doc-contacts > span")).map(content).filter(Boolean).join(" · "));
  }
  for(const section of article.querySelectorAll(".doc-body > .doc-section:not(.doc-empty-section)")){
    add("section",content(section.querySelector("h3")));
    for(const child of section.children){
      if(child.matches(".doc-company"))add("body",Array.from(child.children).map(content).filter(Boolean).join(" · "));
      else if(child.matches("p"))add("body",content(child));
      if(child.matches(".doc-skill-tags"))addSkills(child);
      if(child.matches(".doc-career")){
        const company=child.querySelector(".doc-company");
        if(company)add("entry",Array.from(company.children).map(content).filter(Boolean).join(" · "));
        for(const line of child.querySelectorAll("p:not(.doc-company)"))add("body",content(line));
      }
      if(child.matches(".doc-essay-answer")){
        add("entry",content(child.querySelector("h4")));
        add("body",content(child.querySelector("p")));
      }
      if(!child.matches(".doc-project"))continue;
      const number=content(child.querySelector(".doc-scan-number"));
      add("project",[number,content(child.querySelector("h4"))].filter(Boolean).join("  "));
      add("period",content(child.querySelector(".doc-period")));
      const skills=child.querySelector(":scope > .doc-skill-tags");
      if(skills)addSkills(skills);
      add("body",content(child.querySelector(".doc-project-summary")));
      for(const bullet of child.querySelectorAll(".doc-bullets li"))add("bullet","• "+content(bullet));
      for(const entry of child.querySelectorAll(".doc-entry")){
        add("entry",content(entry.querySelector(".doc-entry-title strong")));
        add("period",content(entry.querySelector(".doc-entry-title small")));
        add("body",content(entry.querySelector(".doc-entry-summary")));
        for(const detail of entry.querySelectorAll(".doc-entry-details > div")){
          add("detail",[content(detail.querySelector("dt")),content(detail.querySelector("dd"))].filter(Boolean).join("  "));
        }
      }
    }
  }
  return blocks;
}

function wrap(text:string,font:PDFFont,size:number,width:number) {
  const lines:string[]=[];
  for(const paragraph of text.split("\n")){
    let line="";
    for(const word of paragraph.trim().split(/\s+/u)){
      const joined=line?line+" "+word:word;
      if(font.widthOfTextAtSize(joined,size)<=width){line=joined;continue;}
      if(line)lines.push(line);
      line="";
      for(const char of word){
        if(line&&font.widthOfTextAtSize(line+char,size)>width){lines.push(line);line="";}
        line+=char;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function createDocumentPdf(blocks:ExportBlock[],template:TemplateKey,title:string,fonts:[Uint8Array,Uint8Array]) {
  const pdf=await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title);
  const regular=await pdf.embedFont(fonts[0],{subset:false});
  const bold=await pdf.embedFont(fonts[1],{subset:false});
  const allowed=new Set(regular.getCharacterSet());
  const accent=palettes[template];
  let page:PDFPage=pdf.addPage([WIDTH,HEIGHT]);
  let y=HEIGHT-MARGIN;
  const nextPage=()=>{page=pdf.addPage([WIDTH,HEIGHT]);y=HEIGHT-MARGIN;};
  const supportedText=(text:string)=>Array.from(text.normalize("NFC"),
    char=>char==="\n"||allowed.has(char.codePointAt(0)!)?char:"□").join("");
  for(const block of blocks){
    if(block.kind==="skills"){
      const size=9,padding=6,height=17,gap=5;
      let x=MARGIN;
      for(const label of block.labels){
        const text=supportedText(label);
        const width=bold.widthOfTextAtSize(text,size)+padding*2;
        if(x+width>WIDTH-MARGIN){x=MARGIN;y-=height+gap;}
        if(y-height<MARGIN)nextPage();
        page.drawRectangle({x,y:y-height,width,height,color:accent,opacity:.06,
          borderColor:accent,borderOpacity:.26,borderWidth:.6});
        page.drawText(text,{x:x+padding,y:y-height+5,font:bold,size,color:accent});
        x+=width+gap;
      }
      y-=height+gap;
      continue;
    }
    const style=styles[block.kind],font=style.bold?bold:regular,x=MARGIN+(style.indent??0);
    const text=supportedText(block.text);
    const lines=wrap(text,font,style.size,WIDTH-MARGIN-x-6);
    const lineHeight=style.size*1.55;
    const following=block.kind==="project"?53:block.kind==="section"?36:block.kind==="entry"?22:0;
    if(y-style.before-lineHeight*Math.min(2,lines.length)-following<MARGIN)nextPage();
    y-=style.before;
    if(block.kind==="project"&&(template==="scan"||template==="project")&&lines.length<=3){
      page.drawRectangle({x:MARGIN,y:y-lineHeight*lines.length+3,width:WIDTH-2*MARGIN,height:lineHeight*lines.length+2,color:rgb(.94,.96,.985)});
    }
    for(const line of lines){
      if(y-lineHeight<MARGIN)nextPage();
      if(line)page.drawText(line,{x,y:y-style.size,font,size:style.size,color:style.bold?accent:block.kind==="period"?muted:ink});
      y-=lineHeight;
    }
    if(block.kind==="section")page.drawLine({start:{x:MARGIN,y:y+1},end:{x:WIDTH-MARGIN,y:y+1},thickness:.6,color:accent,opacity:.4});
    y-=style.after;
  }
  const pages=pdf.getPages();
  if(pages.length>1)pages.forEach((item,index)=>{
    const label=(index+1)+" / "+pages.length;
    item.drawText(label,{x:WIDTH-MARGIN-regular.widthOfTextAtSize(label,8),y:23,font:regular,size:8,color:muted});
  });
  return pdf.save();
}

export async function downloadDocumentPdf(article:HTMLElement,template:TemplateKey,title:string) {
  const blocks=extractExportBlocks(article);
  const loadFont=async(weight:string)=>{
    const response=await fetch("/fonts/CareerWorkSans-"+weight+".ttf");
    if(!response.ok)throw Error("PDF 글꼴을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    return new Uint8Array(await response.arrayBuffer());
  };
  const fonts=await Promise.all([loadFont("Regular"),loadFont("Bold")]);
  const bytes=await createDocumentPdf(blocks,template,title,fonts);
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));
  const link=document.createElement("a");
  link.href=url;link.download=title.replace(/[\\/:*?"<>|]/g,"-")+".pdf";
  document.body.appendChild(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}
