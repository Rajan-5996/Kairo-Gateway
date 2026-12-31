import { CircleCheck, LoaderCircle, PlugZap, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { daysLeft, domoStatus, formatDate, lastTest, validityPercent, type KeyStore } from "@/keys/store";
import { ConnectedBadge, Field, Panel, Pill } from "./shared";

export default function Domo({ store, onManageKeys }: { store: KeyStore; onManageKeys: () => void }) {
  const key = store.mapped;
  const [status, tone] = domoStatus(key);
  const days = key ? Math.max(0, daysLeft(key)) : 0;
  const warn = !!key && days <= 30;
  const connected = !!key?.test?.ok && days > 0;
  const testing = store.testing;

  async function test() {
    if (await store.test()) toast.success("Domo accepted the token");
  }

  return (
    <div className="space-y-4">
      {key && warn && (
        <Card className="flex-row items-center gap-3 border-warning/40 bg-warning/10 px-4 py-3">
          <TriangleAlert className="size-4 shrink-0 text-warning" />
          <p className="text-sm">{days > 0 ? `${key.name} expires in ${days} days. Rotate it before ${formatDate(key.expires)}.` : `${key.name} has expired. Choose another key.`}</p>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Connection status" className={connected ? "border-success bg-success/10" : undefined} action={connected ? <ConnectedBadge /> : <Pill tone={tone} dot>{status}</Pill>}>
          {connected && <p className="flex items-center gap-2 text-sm font-medium text-success"><CircleCheck className="size-4" />Connected to Domo</p>}
          <Field label="Key name"><span className="font-mono">{key?.name ?? "—"}</span></Field>
          <Field label="Expiration date">{key ? formatDate(key.expires) : "—"}</Field>
          <Field label="Remaining validity">{key ? `${days} days` : "—"}</Field>
          <Field label="Last connection test">{lastTest(key)}</Field>
          <Progress aria-label="Remaining key validity" value={key ? validityPercent(key) : 0} className={`my-3 ${warn ? "[&>div]:bg-warning" : ""}`} />
        </Panel>

        <Panel title="Domo token" description="Choose a saved key by name. The key itself is never entered here.">
          <div className="space-y-2">
            <Label>Key name</Label>
            <Select value={key?.id ?? ""} onValueChange={async (id) => { if (await store.map(id)) toast.success("Domo key selected"); }}>
              <SelectTrigger className="w-full" aria-label="Key name"><SelectValue placeholder="Select a key" /></SelectTrigger>
              <SelectContent>{store.keys.map((k) => <SelectItem key={k.id} value={k.id}>{k.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="mt-3 space-y-2">
            <Label htmlFor="domo-instance">Domo address</Label>
            <Input id="domo-instance" placeholder="yourcompany.domo.com" spellCheck={false} value={store.instance} onChange={(e) => store.setInstance(e.target.value)} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={!key || !store.instance.trim() || testing} onClick={test}>{testing ? <LoaderCircle className="animate-spin" /> : <PlugZap />}{testing ? "Testing…" : "Test connection"}</Button>
            <Button size="sm" variant="outline" onClick={onManageKeys}>Manage keys</Button>
            <Button size="sm" variant="ghost" className="text-destructive" disabled={!key} onClick={() => store.map("")}>Remove mapping</Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
