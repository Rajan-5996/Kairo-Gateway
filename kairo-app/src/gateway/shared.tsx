import type { ReactNode } from "react";
import { Check, CircleCheck, Copy, Inbox } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { GatewayRequest } from "./data";

export function Hint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function CopyButton({ value, label = "Copy", disabled }: { value: string; label?: string; disabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not access the clipboard");
    }
  }
  return (
    <Hint label={copied ? "Copied" : label}>
      <Button variant="ghost" size="icon-sm" aria-label={label} onClick={copy} disabled={disabled}>
        {copied ? <Check className="text-success" /> : <Copy />}
      </Button>
    </Hint>
  );
}

export function PageHeader({ title, crumb, description, actions }: { title: string; crumb: string; description: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="mb-1 text-xs text-muted-foreground">{crumb}</p>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, description, action, children, className }: { title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("gap-3 py-4", className)}>
      <CardHeader className="px-4">
        <CardTitle className="text-sm">{title}</CardTitle>
        {description && <CardDescription className="text-xs">{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="px-4">{children}</CardContent>
    </Card>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

const TONES = {
  success: "border-success/30 bg-success/10 text-success",
  warning: "border-warning/30 bg-warning/10 text-warning",
  error: "border-destructive/30 bg-destructive/10 text-destructive",
  info: "border-primary/30 bg-primary/10 text-primary",
  muted: "text-muted-foreground",
};
export type Tone = keyof typeof TONES;

export function Pill({ tone, dot, children, className }: { tone: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <Badge variant="outline" className={cn(TONES[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </Badge>
  );
}

export const MethodBadge = ({ method }: { method: "GET" | "POST" }) => (
  <Pill tone={method === "GET" ? "info" : "success"} className="font-mono">{method}</Pill>
);

export const StatusCode = ({ status }: { status: number }) => (
  <Pill tone={status < 300 ? "success" : status < 500 ? "warning" : "error"} className="font-mono">{status}</Pill>
);

export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="relative rounded-md border bg-background">
      <pre className="overflow-x-auto p-3 pr-12 font-mono text-xs leading-5">{code}</pre>
      <div className="absolute top-1 right-1">
        <CopyButton value={code} label="Copy snippet" />
      </div>
    </div>
  );
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      <Inbox className="size-6 text-muted-foreground" />
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{message}</p>
    </div>
  );
}

// The on-device model is logged by its ID.
const modelName = (model: string) => (model === "kairo-local" ? "Kairo Local" : model || "—");

export function RequestTable({ rows }: { rows: GatewayRequest[] }) {
  const [selected, setSelected] = useState<GatewayRequest | null>(null);
  if (!rows.length) return <EmptyState title="No requests to show" message="Requests made to the gateway appear here." />;
  return (
    <>
      <Table className="text-xs">
        <TableHeader>
          <TableRow>
            {["Timestamp", "Client", "Method", "Endpoint", "Model", "Status", "Time"].map((h) => <TableHead key={h}>{h}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id} className="cursor-pointer" onClick={() => setSelected(r)}>
              <TableCell className="font-mono text-muted-foreground">
                <Button variant="link" className="h-auto p-0 font-mono text-xs text-muted-foreground" aria-label={`Details for ${r.id}`}>{r.time}</Button>
              </TableCell>
              <TableCell>{r.client}</TableCell>
              <TableCell><MethodBadge method={r.method} /></TableCell>
              <TableCell className="font-mono">{r.endpoint}</TableCell>
              <TableCell>{modelName(r.model)}</TableCell>
              <TableCell><StatusCode status={r.status} /></TableCell>
              <TableCell className="font-mono text-muted-foreground">{r.ms}ms</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent>
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>Request details</SheetTitle>
                <SheetDescription>Recorded by Kairo Gateway.</SheetDescription>
              </SheetHeader>
              <div className="px-4">
                <Field label="Request ID"><span className="font-mono">{selected.id}</span></Field>
                <Field label="Time">{selected.time}</Field>
                <Field label="Client">{selected.client}</Field>
                <Field label="Method"><MethodBadge method={selected.method} /></Field>
                <Field label="Endpoint"><span className="font-mono text-xs break-all">{selected.endpoint}</span></Field>
                <Field label="Model">{modelName(selected.model)}</Field>
                <Field label="Status"><StatusCode status={selected.status} /></Field>
                <Field label="Response time"><span className="font-mono">{selected.ms}ms</span></Field>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

export const ConnectedBadge = () => (
  <Badge className="bg-success text-white">
    <CircleCheck />
    Connected
  </Badge>
);
