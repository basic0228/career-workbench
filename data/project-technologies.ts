import {z} from "zod";
import {technologies,type Experience} from "./model";

const projectName=z.string().trim().min(1).max(300);
export const projectIdentity=z.object({group:projectName,project:projectName});
export const projectTechnology=projectIdentity.extend({
  tech:z.array(z.enum(technologies)).max(technologies.length)
    .refine(values=>new Set(values).size===values.length),
});
export type ProjectTechnology=z.infer<typeof projectTechnology>;
export type ProjectIdentity=z.infer<typeof projectIdentity>;
export const projectKey=({group,project}:ProjectIdentity)=>JSON.stringify([group.trim(),project.trim()]);

export const projectTechnologies=z.array(projectTechnology).max(250)
  .refine(values=>new Set(values.map(projectKey)).size===values.length);

export function projectCatalog(items:Experience[],settings:ProjectTechnology[]){
  const projects=new Map<string,ProjectIdentity&{
    confirmed?:ProjectTechnology["tech"];candidates:Set<Experience["tech"][number]>;
  }>(settings.map(item=>[projectKey(item),{
    group:item.group,project:item.project,confirmed:item.tech,candidates:new Set<Experience["tech"][number]>(),
  }]));
  for(const item of items){
    const key=projectKey(item);
    const entry=projects.get(key)??{
      group:item.group,project:item.project,confirmed:undefined,candidates:new Set<Experience["tech"][number]>(),
    };
    for(const tech of [...item.tech,...(item.directTech??[])])entry.candidates.add(tech);
    projects.set(key,entry);
  }
  return projects;
}

export function personalProjectTech(item:Experience,confirmed:ProjectTechnology["tech"]){
  return (item.directTech??[]).filter(tech=>confirmed.includes(tech));
}
