// The models Model Garden lists under "Coding" (kairo-app/src-tauri/src/models.rs).
// Kairo's /v1/models sends only names, so keep the two lists the same.
const CODING = new Set([
  "DomoGPT - Large v2.2",
  "DomoGPT - Large v3",
  "Gemini 3.5 Flash",
  "Gemini 3.7 Flash",
  "GPT-5.4",
  "GPT-5.5",
  "GPT-5.6 Luna",
  "GPT-5.6 Sol",
  "GPT-5.6 Terra",
]);

/** The model picked inside the app. It can be either kind, so every mode has it. */
const APP_CHOICE = "domo-chat-model";
/** The on-device model. It is the only one of its kind, so every mode has it. */
const LOCAL = "kairo-local";

/** Agent gets the coding models. Chat and Plan get the others. */
export function fitsMode(model: string, mode: string): boolean {
  return model === APP_CHOICE || model === LOCAL || CODING.has(model) === (mode === "agent");
}
