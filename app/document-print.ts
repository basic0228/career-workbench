export function openDocumentPrint(article:HTMLElement,title:string) {
  const tab=window.open("","_blank");
  if(!tab)return false;
  tab.opener=null;
  const target=tab.document;
  target.documentElement.lang="ko";
  target.title=title;
  const charset=target.createElement("meta");
  charset.setAttribute("charset","UTF-8");
  target.head.appendChild(charset);
  for(const node of document.querySelectorAll('style, link[rel="stylesheet"]')){
    const copy=target.importNode(node,true);
    if(node instanceof HTMLLinkElement)(copy as HTMLLinkElement).href=node.href;
    target.head.appendChild(copy);
  }
  const style=target.createElement("style");
  style.textContent=`
    body{margin:0;background:#eef0f7}
    .standalone-print-toolbar{position:sticky;top:0;display:flex;justify-content:center;align-items:center;gap:12px;
      padding:10px;background:white;border-bottom:1px solid #ddd;z-index:1}
    .standalone-print-toolbar button{padding:7px 13px;cursor:pointer}
    .standalone-print-paper{padding:20px}
    @media print{.standalone-print-toolbar{display:none}.standalone-print-paper{padding:0}body{background:white}}
  `;
  target.head.appendChild(style);
  const bar=target.createElement("div");bar.className="standalone-print-toolbar";
  const button=target.createElement("button");button.textContent="인쇄하기";button.type="button";
  button.addEventListener("click",()=>tab.print());
  const tip=target.createElement("span");tip.textContent="브라우저 인쇄 창에서 프린터를 선택하세요.";
  bar.appendChild(button);bar.appendChild(tip);
  const paper=target.createElement("main");paper.className="standalone-print-paper";
  paper.appendChild(target.importNode(article,true));
  target.body.replaceChildren(bar,paper);
  tab.focus();
  return true;
}
