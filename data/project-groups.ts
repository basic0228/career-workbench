import {z} from "zod";
import {projectPeriods} from "./project-periods";
import {projectTechnologies} from "./project-technologies";

export const projectGroupLimit=20;
export const projectCategoryLimit=50;

const projectGroup=z.object({
  id:z.string().regex(/^[a-z0-9-]{1,48}$/),
  name:z.string().trim().min(1).max(60),
  categories:z.array(z.string().trim().min(1).max(300)).min(1).max(projectCategoryLimit)
    .refine(values=>new Set(values).size===values.length),
});

export const projectGroups=z.object({
  groups:z.array(projectGroup).max(projectGroupLimit)
    .refine(groups=>new Set(groups.map(group=>group.id)).size===groups.length)
    .refine(groups=>new Set(groups.map(group=>group.name.toLowerCase())).size===groups.length,
      "그룹 이름은 서로 다르게 입력해 주세요."),
  technologies:projectTechnologies.default([]),
  periods:projectPeriods.default([]),
  revision:z.number().int().nonnegative(),
});
export type ProjectGroups=z.infer<typeof projectGroups>;

export const defaultProjectGroups:ProjectGroups={
  groups:[{
    id:"overseas-oda",
    name:"해외 ODA",
    categories:["세네갈 국회","우즈베키스탄 국회","키르기스스탄 국회"],
  }],
  technologies:[],
  periods:[],
  revision:0,
};
