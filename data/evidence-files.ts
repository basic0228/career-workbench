export const evidenceFileLimit=15*1024*1024;
export const evidenceExtensions=["pdf","docx","xlsx","xls","pptx","png","jpg","jpeg","webp","txt","csv","tsv","md"] as const;
export const evidenceAccept=evidenceExtensions.map(extension=>"."+extension).join(",");
export type EvidenceFile={id:string;name:string;size:number};
export type EvidenceFilePage={files:EvidenceFile[];cursor?:string};

export function isSupportedEvidenceFile(name:string) {
  const extension=name.toLowerCase().split(".").pop();
  return evidenceExtensions.some(value=>value===extension);
}
