declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    GEMINI_API_KEY?: string;
    OPENAI_API_KEY?: string;
    BUCKET?: R2Bucket;
    WORKBENCH_OWNER_EMAIL?: string;
    WORKBENCH_OWNER_INITIAL_HASH?: string;
  }
}
