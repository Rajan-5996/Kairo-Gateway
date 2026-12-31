import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BASE_URL } from "./data";
import { CodeBlock, CopyButton, MethodBadge, Panel, Pill } from "./shared";

type Endpoint = {
  method: "GET" | "POST";
  path: string;
  description: string;
  params?: [string, string, string][];
  body?: string;
  response: string;
};

// The endpoints the gateway serves, as implemented in src-tauri/src/gateway.rs.
const GROUPS: [string, Endpoint[]][] = [
  ["Models", [
    { method: "GET", path: "/models", description: "List the models the gateway accepts.", response: '{ "object": "list", "data": [{ "id": "domo-chat-model", "object": "model", "owned_by": "domo" }] }' },
  ]],
  ["Chat", [
    { method: "POST", path: "/chat/completions", description: "Chat with a model. Sent to your Domo instance. Supports tool calling.", params: [["model", "body, required", "domo-chat-model follows Model Garden; a listed name picks that model"], ["messages", "body, required", "Conversation so far"], ["stream", "body, optional", "Reply as server-sent events, delivered in one piece"], ["tools", "body, optional", "Functions the model may call"], ["tool_choice", "body, optional", "auto, none, required or a named function"]], body: '{ "model": "domo-chat-model", "messages": [{ "role": "user", "content": "Explain this function" }] }', response: '{ "object": "chat.completion", "model": "DomoGPT - Large v2.2", "choices": [{ "index": 0, "message": { "role": "assistant", "content": "Here is what this function does..." }, "finish_reason": "stop" }] }' },
  ]],
  ["Autocomplete", [
    { method: "POST", path: "/completions", description: "Fill in code at the cursor.", params: [["model", "body, required", "domo-chat-model or a listed name; a small, fast model suits this"], ["prompt", "body, required", "Code before the cursor"], ["suffix", "body, optional", "Code after the cursor"], ["max_tokens", "body, optional", "Longest reply, 256 by default"]], body: '{ "model": "Gemini 3.1 Flash-Lite", "prompt": "def add(a, b):\\n    return ", "suffix": "\\n" }', response: '{ "object": "text_completion", "choices": [{ "index": 0, "text": "a + b", "finish_reason": "stop" }] }' },
  ]],
  ["Embeddings", [
    { method: "POST", path: "/embeddings", description: "Turn text into vectors using your Domo instance.", params: [["model", "body, required", "domo-embedding-model follows Model Garden; a listed name picks that model"], ["input", "body, required", "A string or a list of strings"], ["encoding_format", "body, optional", "Only float"]], body: '{ "model": "domo-embedding-model", "input": "def add(a, b):" }', response: '{ "object": "list", "data": [{ "object": "embedding", "index": 0, "embedding": [0.014, -0.013, 0.010] }], "model": "domo-embedding-model" }' },
  ]],
];

const CONTINUE_CONFIG = `name: Kairo
version: 0.0.1
schema: v1
models:
  - name: Kairo
    provider: openai
    model: domo-chat-model
    apiBase: ${BASE_URL}
    apiKey: YOUR_KAIRO_API_KEY
    requestOptions:
      headers:
        X-Kairo-Client: continue
    roles: [chat, edit, apply]
    capabilities: [tool_use]
  - name: Kairo Autocomplete
    provider: openai
    model: GPT-5.4 nano
    apiBase: ${BASE_URL}
    apiKey: YOUR_KAIRO_API_KEY
    useLegacyCompletionsEndpoint: true
    requestOptions:
      headers:
        X-Kairo-Client: continue
    roles: [autocomplete]
    promptTemplates:
      autocomplete: "<|fim_prefix|>{{{prefix}}}<|fim_suffix|>{{{suffix}}}<|fim_middle|>"
  - name: Kairo Embeddings
    provider: openai
    model: domo-embedding-model
    apiBase: ${BASE_URL}
    apiKey: YOUR_KAIRO_API_KEY
    requestOptions:
      headers:
        X-Kairo-Client: continue
    roles: [embed]`;

const NOTES: [string, string][] = [
  ["Model names", "domo-chat-model and domo-embedding-model follow the Model Garden selection. A listed name picks that model."],
  ["Errors", "400 invalid input, 401 wrong or revoked API key, 403 not Continue.dev, 404 unknown model or path, 502 Domo refused or could not be reached."],
  ["Limits", "Request bodies up to 10 MB. The gateway is reachable from this computer only."],
  ["Embeddings", "Re-index your codebase after switching embedding models."],
  ["Not supported yet", "Word-by-word streaming, images, documents and temperature."],
];

const AUTH = "Authorization: Bearer YOUR_KAIRO_API_KEY";
const CLIENT = "X-Kairo-Client: continue";

function example(e: Endpoint) {
  const lines = [`curl${e.method === "POST" ? " -X POST" : ""} "${BASE_URL}${e.path}"`, `  -H "${AUTH}"`, `  -H "${CLIENT}"`];
  if (e.body) lines.push(`  -H "Content-Type: application/json"`, `  -d '${e.body}'`);
  return lines.join(" \\\n");
}

export default function ApiReference() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Base URL">
          <div className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-1">
            <code className="font-mono text-sm break-all">{BASE_URL}</code>
            <CopyButton value={BASE_URL} label="Copy base URL" />
          </div>
        </Panel>
        <Panel title="Authentication" description="All protected endpoints require a Kairo API key.">
          <CodeBlock code={`${AUTH}\n${CLIENT}`} />
        </Panel>
      </div>

      <Panel title="Connect Continue.dev" description="Add this to Continue's config.yaml.">
        <CodeBlock code={CONTINUE_CONFIG} />
      </Panel>

      <Panel title="Good to know">
        {NOTES.map(([label, text]) => (
          <p key={label} className="border-b py-2 text-xs last:border-0"><span className="font-medium">{label}:</span> <span className="text-muted-foreground">{text}</span></p>
        ))}
      </Panel>

      {GROUPS.map(([group, endpoints]) => (
        <Panel key={group} title={group} description="Served by this gateway.">
          <Accordion type="multiple">
            {endpoints.map((e) => (
              <AccordionItem key={e.path} value={e.path}>
                <AccordionTrigger className="py-3 hover:no-underline">
                  <span className="flex flex-wrap items-center gap-2">
                    <MethodBadge method={e.method} />
                    <code className="font-mono text-xs">{e.path}</code>
                    <span className="text-xs font-normal text-muted-foreground">{e.description}</span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="space-y-3">
                  <Pill tone="warning">Requires Kairo API key</Pill>
                  <div>
                    <p className="mb-1 text-xs font-medium">Parameters</p>
                    {e.params ? e.params.map(([name, kind, text]) => (
                      <p key={name} className="border-b py-1 text-xs last:border-0">
                        <code className="font-mono text-primary">{name}</code> <span className="text-muted-foreground">({kind}) {text}</span>
                      </p>
                    )) : <p className="text-xs text-muted-foreground">None</p>}
                  </div>
                  <Tabs defaultValue="request">
                    <TabsList>
                      <TabsTrigger value="request">Example request</TabsTrigger>
                      <TabsTrigger value="response">Example response</TabsTrigger>
                    </TabsList>
                    <TabsContent value="request"><CodeBlock code={example(e)} /></TabsContent>
                    <TabsContent value="response"><CodeBlock code={e.response} /></TabsContent>
                  </Tabs>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Panel>
      ))}
    </div>
  );
}
