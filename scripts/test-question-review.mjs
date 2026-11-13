// Node 22.15+/24: run TypeScript-only helper tests without a separate test dependency.
import {registerHooks} from "node:module";
registerHooks({
  resolve(specifier,context,nextResolve){
    try{return nextResolve(specifier,context);}
    catch(error){
      if(specifier.startsWith(".")&&error.code==="ERR_MODULE_NOT_FOUND")return nextResolve(`${specifier}.ts`,context);
      throw error;
    }
  },
});
await import("../data/experience-question-review.test.ts");
