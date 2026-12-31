import * as YAML from "yaml";

export const GATEWAY = "http://127.0.0.1:8000/v1";
/** First line of a config Kairo wrote. Remove it to manage the file by hand. */
export const MARKER = "# Written by Kairo. It is rebuilt at startup.";

const AUTOCOMPLETE_MODEL = "GPT-5.4 nano";
const EMBEDDING_MODEL = "domo-embedding-model";
// Answers every request with an error.
const BROKEN = new Set(["GPT-5 mini"]);

/** `ids` is what Kairo's /v1/models lists, so a model added to Kairo appears here by itself. */
export function buildConfig(ids: string[], apiKey: string): string {
  const shared = {
    provider: "openai",
    apiBase: GATEWAY,
    apiKey,
    requestOptions: { headers: { "X-Kairo-Client": "continue" } },
  };
  const chat = ids.filter((id) => !/embed/i.test(id) && !BROKEN.has(id));
  const models: object[] = chat.map((id) => ({
    name: id === "domo-chat-model" ? "Kairo (selected in app)" : id,
    ...shared,
    model: id,
    roles: ["chat", "edit", "apply"],
    capabilities: ["tool_use"],
  }));
  if (chat.includes(AUTOCOMPLETE_MODEL)) {
    models.push({
      name: "Kairo Autocomplete",
      ...shared,
      model: AUTOCOMPLETE_MODEL,
      useLegacyCompletionsEndpoint: true,
      roles: ["autocomplete"],
      promptTemplates: {
        autocomplete:
          "<|fim_prefix|>{{{prefix}}}<|fim_suffix|>{{{suffix}}}<|fim_middle|>",
      },
    });
  }
  if (ids.includes(EMBEDDING_MODEL)) {
    models.push({
      name: "Kairo Embeddings",
      ...shared,
      model: EMBEDDING_MODEL,
      roles: ["embed"],
    });
  }
  const yaml = YAML.stringify({
    name: "Kairo",
    version: "1.0.0",
    schema: "v1",
    models,
  });
  return `${MARKER}\n${yaml}`;
}
