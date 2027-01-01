// The list itself comes from the backend (src-tauri/src/models.rs), the same one /v1/models serves.
export type Category = "coding" | "text" | "embedding";

export type Model = {
  name: string;
  summary: string;
  categories: Category[];
  id: string;
  vectorSize: number | null;
  works: boolean | null; // passed a tool test through Kairo; null for embedding models
};

// As Domo describes a model. Every field may be missing.
export type Details = {
  description?: string;
  capabilities?: {
    content?: { inputModalities?: string[]; outputModalities?: string[]; maxImageSizeMb?: number; maxDocumentSizeMb?: number };
    reasoning?: { isReasoningSupported?: boolean; supportedReasoningEfforts?: string[] };
    contextWindow?: number;
    maxOutputTokens?: number;
    toolCalling?: boolean;
    nativeStructuredOutput?: boolean;
  };
};

// Working chat models that failed the autocomplete test: it added stray text around the code.
export const NO_AUTOCOMPLETE = new Set(["Gemini 3.5 Flash"]);

// Our own stars out of 5, from a small test on 2026-12-31, not a public benchmark.
// Chat: 11 tasks (reasoning, code, SQL, security, tool use and so on), two runs each.
// Embedding: 12 search questions. A difference of one star can be chance.
// Kairo Local: a separate set of 12 coding tasks, two runs each, on 2027-01-01: 12 of 24 correct, 3 partly.
export const RATINGS: Record<string, number> = {
  "Kairo Local": 2,
  "DomoGPT - Large v2.2": 5,
  "DomoGPT - Medium v3": 5,
  "Gemini 3.7 Flash": 5,
  "Gemini Embedding 2": 5,
  "DomoGPT - Large v3": 4,
  "DomoGPT - Medium v2.2": 4,
  "GPT-5.4": 4,
  "GPT-5.5": 4,
  "GPT-5.6 Sol": 4,
  "GPT-5.6 Terra": 4,
  "Text Embedding 3 Large": 4,
  "Domo Embed - Text v1": 4,
  "Gemini 3.1 Flash-Lite": 3,
  "Gemini 3.5 Flash": 3,
  "GPT-5.6 Luna": 3,
  "Text Embedding 3 Small": 3,
  "Text Embedding ADA 002": 3,
  "Domo Embed - v2": 3,
  "DomoGPT - Small v2.1": 2,
  "GPT-5.4 mini": 2,
  "GPT-5.4 nano": 2,
};
