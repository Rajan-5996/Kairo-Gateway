import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Lock, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, Field, Panel, Pill } from "@/gateway/shared";
import { daysLeft, formatDate, type KeyStore } from "./store";

function KeyForm({ store, onDone }: { store: KeyStore; onDone: () => void }) {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [expires, setExpires] = useState("");
  const [environment, setEnvironment] = useState("Production");
  const [description, setDescription] = useState("");
  const duplicate = store.keys.some((k) => k.name.toLowerCase() === name.trim().toLowerCase());
  const valid = name.trim() && value.trim().length >= 8 && expires && !duplicate;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const saved = await store.add({ name: name.trim(), token: value.trim(), description: description.trim(), environment, expires, added: new Date().toLocaleDateString("en-CA") });
    if (!saved) return;
    toast.success("Key saved", { description: "It is encrypted on this computer." });
    onDone();
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div className="space-y-2">
        <Label htmlFor="key-name">Key name</Label>
        <Input id="key-name" placeholder="domo-reporting" value={name} onChange={(e) => setName(e.target.value)} />
        {duplicate && <p className="text-xs text-destructive">A key with this name already exists.</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="key-value">Key</Label>
        <div className="flex gap-1">
          <Input id="key-value" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} className="font-mono" placeholder="At least 8 characters" value={value} onChange={(e) => setValue(e.target.value)} />
          <Button type="button" variant="ghost" size="icon" aria-label={show ? "Hide key" : "Show key"} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</Button>
        </div>
        <p className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" />Saved encrypted on this computer.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="key-expires">Expiration date</Label>
          <Input id="key-expires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Environment</Label>
          <Select value={environment} onValueChange={setEnvironment}>
            <SelectTrigger className="w-full" aria-label="Environment"><SelectValue /></SelectTrigger>
            <SelectContent>
              {["Production", "Sandbox", "Development"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="key-desc">Description (optional)</Label>
        <Input id="key-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={!valid}>Add key</Button>
      </DialogFooter>
    </form>
  );
}

export function AddKey({ store }: { store: KeyStore }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm"><Plus />Add key</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add key</DialogTitle>
          <DialogDescription>Give the key a name. Domo Connection refers to it by that name.</DialogDescription>
        </DialogHeader>
        <KeyForm store={store} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function KeyDetails({ store }: { store: KeyStore }) {
  const key = store.selected;
  if (!key) return <Card><EmptyState title="No keys yet" message="Use Add key to create your first one." /></Card>;
  const days = daysLeft(key);
  return (
    <Panel title={key.name} action={store.mapped?.id === key.id && <Pill tone="info">Used by Domo Connection</Pill>}>
      <Field label="Key"><span className="font-mono">••••••••{key.last4}</span></Field>
      <Field label="Environment">{key.environment}</Field>
      <Field label="Description">{key.description || "—"}</Field>
      <Field label="Added">{formatDate(key.added)}</Field>
      <Field label="Expires">{formatDate(key.expires)}</Field>
      <Field label="Remaining"><Pill tone={days <= 0 ? "error" : days <= 30 ? "warning" : "success"}>{days > 0 ? `${days} days` : "Expired"}</Pill></Field>
      <AlertDialog>
        <AlertDialogTrigger asChild><Button size="sm" variant="ghost" className="mt-3 text-destructive"><Trash2 />Delete key</Button></AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {key.name}?</AlertDialogTitle>
            <AlertDialogDescription>{store.mapped?.id === key.id ? "Domo Connection uses this key and will become not configured." : "This removes the key from the list."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => store.remove(key.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}
