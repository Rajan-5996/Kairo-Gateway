import { useState, type FormEvent } from "react";
import { ArrowLeft, Ban, Plus, TriangleAlert } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NONE, useStats } from "@/gateway/stats";
import { ActivityChart } from "@/gateway/Overview";
import { CopyButton, EmptyState, Field, Panel, Pill, RequestTable } from "@/gateway/shared";
import type { ApiKey, ApiKeyStore } from "./store";

const Status = ({ revoked }: { revoked: boolean }) => <Pill tone={revoked ? "error" : "success"} dot>{revoked ? "Revoked" : "Active"}</Pill>;

function CreateForm({ store, onDone }: { store: ApiKeyStore; onDone: () => void }) {
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const duplicate = !secret && store.keys.some((k) => k.name.toLowerCase() === name.trim().toLowerCase());
  const valid = !!name.trim() && !duplicate;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (valid) setSecret(await store.create(name.trim()));
  }

  if (secret)
    return (
      <>
        <DialogHeader>
          <DialogTitle>Save your key</DialogTitle>
          <DialogDescription>Copy it now. You will not be able to see it again.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-md border bg-background p-2">
          <code className="min-w-0 flex-1 font-mono text-xs break-all">{secret}</code>
          <CopyButton value={secret} label="Copy key" />
        </div>
        <p className="flex items-center gap-1 text-xs text-warning"><TriangleAlert className="size-3 shrink-0" />Use this key as the API key in Continue.dev.</p>
        <DialogFooter><Button onClick={onDone}>Done</Button></DialogFooter>
      </>
    );

  return (
    <form className="space-y-4" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>Create new API key</DialogTitle>
        <DialogDescription>The key lets Continue.dev call models through the gateway. Name it after the machine or editor.</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="api-key-name">Name</Label>
        <Input id="api-key-name" placeholder="Continue.dev (VS Code)" value={name} onChange={(e) => setName(e.target.value)} />
        {duplicate && <p className="text-xs text-destructive">A key with this name already exists.</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={!valid}>Create key</Button>
      </DialogFooter>
    </form>
  );
}

export function CreateApiKey({ store }: { store: ApiKeyStore }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />Create new key</Button></DialogTrigger>
      {/* An outside click must not discard a key that is shown only once. */}
      <DialogContent className="max-h-[90vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
        <CreateForm store={store} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Dashboard({ apiKey, store, onBack }: { apiKey: ApiKey; store: ApiKeyStore; onBack: () => void }) {
  const { activity: data, recent } = useStats(apiKey.id) ?? NONE;
  const ok = data.reduce((sum, [n]) => sum + n, 0);
  const failed = data.reduce((sum, [, n]) => sum + n, 0);
  const total = ok + failed;
  const stats = [
    ["Requests (24h)", total.toLocaleString()],
    ["Successful", ok.toLocaleString()],
    ["Failed", failed.toLocaleString()],
    ["Success rate", total ? `${((ok / total) * 100).toFixed(1)}%` : "—"],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={onBack}><ArrowLeft />All keys</Button>
        {!apiKey.revoked && (
          <AlertDialog>
            <AlertDialogTrigger asChild><Button size="sm" variant="outline" className="text-destructive"><Ban />Revoke key</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Revoke {apiKey.name}?</AlertDialogTitle>
                <AlertDialogDescription>Continue.dev setups using this key would lose access.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => store.revoke(apiKey.id)}>Revoke</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <Panel title={apiKey.name} action={<Status revoked={apiKey.revoked} />}>
        <Field label="Key"><span className="font-mono">{apiKey.masked}</span></Field>
        <Field label="Created">{apiKey.created}</Field>
        <Field label="Last used">{apiKey.lastUsed}</Field>
      </Panel>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(([label, value]) => (
          <Card key={label} className="gap-1 px-4 py-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      {total === 0 ? (
        <Card><EmptyState title="No usage yet" message="Requests made with this key will appear here." /></Card>
      ) : (
        <>
          <Panel title="Usage" description="Last 24 hours"><ActivityChart data={data} /></Panel>
          <Panel title="Recent requests"><RequestTable rows={recent} /></Panel>
        </>
      )}
    </div>
  );
}

export default function ApiKeys({ store }: { store: ApiKeyStore }) {
  const [openId, setOpenId] = useState("");
  const open = store.keys.find((k) => k.id === openId);
  if (open) return <Dashboard apiKey={open} store={store} onBack={() => setOpenId("")} />;

  return (
    <Panel title="Your API keys" description="Select a key to see its usage.">
      <Table className="text-xs">
        <TableHeader>
          <TableRow>{["Name", "Key", "Created", "Last used", "Status"].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
        </TableHeader>
        <TableBody>
          {store.keys.map((k) => (
            <TableRow key={k.id} className="cursor-pointer" onClick={() => setOpenId(k.id)}>
              <TableCell><Button variant="link" className="h-auto p-0 text-xs">{k.name}</Button></TableCell>
              <TableCell className="font-mono">{k.masked}</TableCell>
              <TableCell className="text-muted-foreground">{k.created}</TableCell>
              <TableCell className="text-muted-foreground">{k.lastUsed}</TableCell>
              <TableCell><Status revoked={k.revoked} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}
