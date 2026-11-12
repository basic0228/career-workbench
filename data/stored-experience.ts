import {z} from "zod";
import {experience} from "./model";

export const storedExperience=experience.extend({deleted:z.literal(true).optional()});
