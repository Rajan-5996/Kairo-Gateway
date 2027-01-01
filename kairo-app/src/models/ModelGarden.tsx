import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Search, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CopyButton, EmptyState, Field, Hint, Pill } from "@/gateway/shared";
import { cn } from "@/lib/utils";
import LocalModel from "./LocalModel";
import { NO_AUTOCOMPLETE, RATINGS, type Category, type Details, type Model } from "./catalog";

const DomoLogo = () => <img src="/domo.svg" alt="Domo logo" className="size-9 shrink-0 rounded-lg" />;

const LABELS: Record<Category, string> = { coding: "Coding", text: "Text", embedding: "Embedding" };
const TABS = Object.keys(LABELS) as Category[];

// Only the fields Domo actually sent are listed.
function facts(model: Model, info?: Details) {
  const can = info?.capabilities;
  const yes = (v?: boolean) => (v === undefined ? undefined : v ? "Yes" : "No");
  const list = (v?: string[]) => v?.map((s) => s.toLowerCase()).join(", ");
  const tokens = (v?: number) => v && `${v.toLocaleString()} tokens`;
  const megabytes = (v?: number) => v && `${v} MB`;
  const embeds = model.categories.includes("embedding");
  const rows: [string, string | number | null | undefined][] = [
    ["Type", embeds ? "Embedding" : "Chat"],
    ["Vector size", model.vectorSize && `${model.vectorSize.toLocaleString()} numbers`],
    ["Context window", tokens(can?.contextWindow)],
    ["Longest reply", tokens(can?.maxOutputTokens)],
    ["Accepts", list(can?.content?.inputModalities)],
    ["Returns", list(can?.content?.outputModalities)],
    ["Reasoning", yes(can?.reasoning?.isReasoningSupported)],
    ["Reasoning levels", list(can?.reasoning?.supportedReasoningEfforts)],
    ["Tool calling, per Domo", yes(can?.toolCalling)],
    ["Structured output", yes(can?.nativeStructuredOutput)],
    ["Largest image", megabytes(can?.content?.maxImageSizeMb)],
    ["Largest document", megabytes(can?.content?.maxDocumentSizeMb)],
  ];
  return rows.filter(([, value]) => value);
}

function Rating({ name }: { name: string }) {
  const stars = RATINGS[name];
  if (!stars) return null;
  return (
    <p className="flex items-center gap-0.5" aria-label={`${stars} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn("size-3.5", n <= stars ? "fill-warning text-warning" : "text-muted-foreground/40")} />)}
      <span className="ml-1 text-xs text-muted-foreground">from our tests</span>
    </p>
  );
}

const Tags = ({ model }: { model: Model }) => (
  <div className="flex flex-wrap gap-1">
    {model.categories.map((c) => <Pill key={c} tone="info">{LABELS[c]}</Pill>)}
    {model.works === true && (
      <>
        <Pill tone="success">Tools</Pill>
        <Pill tone="success">Streaming</Pill>
        {!NO_AUTOCOMPLETE.has(model.name) && <Pill tone="success">Autocomplete</Pill>}
      </>
    )}
    {model.works === false && <Pill tone="error">Not working</Pill>}
  </div>
);

export default function ModelGarden() {
  const [query, setQuery] = useState("");
  // One chat model and one embedding model, both saved in kairo.json.
  const [chat, setChat] = useState("");
  const [embedding, setEmbedding] = useState("");
  const isActive = (name: string) => name === chat || name === embedding;
  const [all, setAll] = useState<Model[]>([]);
  const [details, setDetails] = useState<Record<string, Details>>({});
  const [detailsError, setDetailsError] = useState("");
  useEffect(() => {
    invoke<Record<string, Details>>("model_details").then(setDetails, (e) => setDetailsError(String(e)));
    invoke<Model[]>("list_models").then(setAll, (e) => toast.error(String(e)));
    invoke<string>("selected_model").then(setChat, (e) => toast.error(String(e)));
    invoke<string>("selected_embedding_model").then(setEmbedding, (e) => toast.error(String(e)));
  }, []);
  const choose = ({ name, categories }: Model) => {
    const embeds = categories.includes("embedding");
    return invoke(embeds ? "select_embedding_model" : "select_model", { model: name }).then(
      () => {
        (embeds ? setEmbedding : setChat)(name);
        toast.success(`${name} selected`);
      },
      (e) => toast.error(String(e)),
    );
  };
  const [selected, setSelected] = useState<Model | null>(null);
  const [tab, setTab] = useState<Category | "local">("coding");
  const inTab = all.filter((m) => tab !== "local" && m.categories.includes(tab));
  const models = inTab.filter(
    (m) => `${m.name} ${m.summary}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={(value) => setTab(value as Category | "local")}>
        <TabsList>
          {TABS.map((t) => <TabsTrigger key={t} value={t}>{LABELS[t]} models</TabsTrigger>)}
          <TabsTrigger value="local">Kairo models</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "local" ? <LocalModel /> : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-10 bg-card pl-9" aria-label="Search models" placeholder="Search models by name or use" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">{models.length} of {inTab.length} models</p>

          {models.length === 0 ? (
            <Card><EmptyState title="No models found" message="Try another search." /></Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {models.map((m) => (
                <Card key={m.name} className={cn("relative cursor-pointer gap-3 px-4 py-4 transition-colors hover:border-primary/50", isActive(m.name) && "border-primary ring-1 ring-primary")} onClick={() => setSelected(m)}>
                  <Hint label={isActive(m.name) ? "Selected model" : "Use this model"}>
                    <Button
                      variant={isActive(m.name) ? "default" : "outline"}
                      size="icon-xs"
                      className={cn("absolute top-3 right-3 rounded-full", !isActive(m.name) && "text-muted-foreground/40")}
                      aria-label={`Use ${m.name}`}
                      aria-pressed={isActive(m.name)}
                      onClick={(e) => { e.stopPropagation(); choose(m); }}
                    >
                      <Check />
                    </Button>
                  </Hint>
                  <div className="flex items-center gap-3 pr-8">
                    <DomoLogo />
                    <div>
                      <Button variant="link" className="h-auto p-0 text-sm text-foreground">{m.name}</Button>
                    </div>
                  </div>
                  <p className="flex-1 text-xs text-muted-foreground">{m.summary}</p>
                  {m.vectorSize && <p className="font-mono text-xs">{m.vectorSize.toLocaleString()}-number vectors</p>}
                  <Rating name={m.name} />
                  <Tags model={m} />
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <DomoLogo />
                <SheetTitle>{selected.name}</SheetTitle>
                <SheetDescription>{details[selected.id]?.description ?? selected.summary}</SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4 pb-4">
                <Rating name={selected.name} />
                <Tags model={selected} />
                <div>
                  {facts(selected, details[selected.id]).map(([label, value]) => <Field key={label} label={label}><span className="text-right">{value}</span></Field>)}
                </div>
                {([["Name in Continue.dev", selected.name], ["Domo model ID", selected.id]] as const).map(([label, value]) => (
                  <div key={label}>
                    <p className="mb-1 text-xs text-muted-foreground">{label}</p>
                    <div className="flex items-center justify-between gap-2 rounded-md border bg-background py-1 pl-3">
                      <code className="font-mono text-xs break-all">{value}</code>
                      <CopyButton value={value} label={`Copy ${label}`} />
                    </div>
                  </div>
                ))}
                {selected.vectorSize ? (
                  <p className="text-xs text-muted-foreground">Vectors from different models cannot be mixed. Re-index your codebase after switching.</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {selected.works ? "Tools and streaming passed through Kairo. A streamed reply arrives in one piece. Images and documents are not passed yet." : "Domo returned an error for every request to this model when tested. Choose another one."}
                  </p>
                )}
                {detailsError && <p className="text-xs text-warning">Could not load details from Domo: {detailsError}</p>}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
