import { Activity, CircleCheck, CircleX, KeyRound, Server, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BASE_URL } from "./data";
import { NONE, useStats, type Stats } from "./stats";
import { daysLeft, domoStatus, formatDate, lastTest, validityPercent, type Key } from "@/keys/store";
import { ConnectedBadge, CopyButton, Field, Panel, Pill, RequestTable } from "./shared";

function cards({ total, successful, failed, clients, clientsToday }: Stats) {
  const share = (n: number) => (total ? `${((n / total) * 100).toFixed(1)}%` : "—");
  return [
    { label: "Total Requests", value: total, note: "Last 30 days", icon: Activity, color: "text-primary" },
    { label: "Successful", value: successful, note: `${share(successful)} success rate`, icon: CircleCheck, color: "text-success" },
    { label: "Failed", value: failed, note: `${share(failed)} of requests`, icon: CircleX, color: "text-destructive" },
    { label: "Connected Clients", value: clients, note: `${clientsToday} active today`, icon: Users, color: "text-warning" },
  ];
}

export function ActivityChart({ data }: { data: [number, number][] }) {
  const max = Math.max(1, ...data.map(([ok]) => ok));
  const points = (i: 0 | 1) => data.map((d, x) => `${x + 0.5},${100 - (d[i] / max) * 95}`).join(" ");
  // The line, closed down to the baseline at both ends.
  const area = (i: 0 | 1) => `0.5,100 ${points(i)} ${data.length - 0.5},100`;
  return (
    <div>
      <div className="relative h-40">
        <svg viewBox="0 0 24 100" preserveAspectRatio="none" className="size-full" role="img" aria-label="Requests over the last 24 hours">
          {[5, 52.5, 100].map((y) => <line key={y} x1="0" x2="24" y1={y} y2={y} stroke="var(--border)" vectorEffect="non-scaling-stroke" />)}
          <defs>
            {(["success", "destructive"] as const).map((color) => (
              <linearGradient key={color} id={`area-${color}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={`var(--${color})`} stopOpacity="0.35" />
                <stop offset="100%" stopColor={`var(--${color})`} stopOpacity="0.03" />
              </linearGradient>
            ))}
          </defs>
          <polygon points={area(0)} fill="url(#area-success)" />
          <polygon points={area(1)} fill="url(#area-destructive)" />
          <polyline points={points(0)} fill="none" stroke="var(--success)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <polyline points={points(1)} fill="none" stroke="var(--destructive)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="absolute inset-0 flex">
          {data.map(([ok, failed], i) => (
            <Tooltip key={i}>
              <TooltipTrigger asChild><div className="flex-1 hover:bg-foreground/5" /></TooltipTrigger>
              <TooltipContent>{23 - i}h ago: {ok} successful, {failed} failed</TooltipContent>
            </Tooltip>
          ))}
        </div>
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>24h ago</span><span>12h ago</span><span>Now</span>
      </div>
    </div>
  );
}

export default function Overview({ domoKey, onViewLogs, onDomo }: { domoKey?: Key; onViewLogs: () => void; onDomo: () => void }) {
  const stats = useStats();
  const { running, activity, recent } = stats ?? NONE;
  const days = domoKey ? daysLeft(domoKey) : 0;
  const [status, tone] = domoStatus(domoKey);
  return (
    <div className="space-y-4">
      <Card className="gap-2 border-primary/30 px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-medium"><Server className="size-4 text-primary" />Gateway Base URL</p>
          <div className="flex gap-2">
            <Pill tone={running ? "success" : "error"} dot>{!stats ? "Checking Kairo…" : running ? "Kairo up" : "Kairo down"}</Pill>
            <Pill tone={!domoKey?.test ? "muted" : domoKey.test.ok ? "success" : "error"} dot>{!domoKey?.test ? "Domo not checked" : domoKey.test.ok ? "Domo up" : "Domo down"}</Pill>
            <Pill tone="muted">Localhost only</Pill>
            <Pill tone="muted" className="font-mono">Port 8000</Pill>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2">
          <code className="font-mono text-base break-all">{BASE_URL}</code>
          <CopyButton value={BASE_URL} label="Copy base URL" />
        </div>
        <p className="text-xs text-muted-foreground">Use this endpoint as the API base URL in Continue.dev.</p>
      </Card>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards(stats ?? NONE).map(({ label, value, note, icon: Icon, color }) => (
          <Card key={label} className="gap-1 px-4 py-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">{label}<Icon className={`size-4 ${color}`} /></div>
            <p className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">{note}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title="Request activity"
          description="Last 24 hours"
          className="lg:col-span-2"
          action={<div className="flex gap-2"><Pill tone="success" dot>Successful</Pill><Pill tone="error" dot>Failed</Pill></div>}
        >
          <ActivityChart data={activity} />
        </Panel>
        <Panel title="Domo connection" action={status === "Connected" ? <ConnectedBadge /> : <Pill tone={tone} dot>{status}</Pill>}>
          <Field label="Key name"><span className="font-mono">{domoKey?.name ?? "—"}</span></Field>
          <Field label="Expires">{domoKey ? formatDate(domoKey.expires) : "—"}</Field>
          <Field label="Last test">{lastTest(domoKey)}</Field>
          <div className="my-3 space-y-1">
            <Progress value={domoKey ? validityPercent(domoKey) : 0} className={days <= 30 ? "[&>div]:bg-warning" : ""} />
            <p className={`text-xs ${days <= 30 ? "text-warning" : "text-muted-foreground"}`}>{!domoKey ? "No key selected" : days > 0 ? `${days} days remaining` : "Key expired"}</p>
          </div>
          <Button size="sm" variant="outline" className="w-full" onClick={onDomo}><KeyRound />Update credentials</Button>
        </Panel>
      </div>

      <Panel
        title="Recent gateway requests"
        action={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onViewLogs}>View all logs</Button>
          </div>
        }
      >
        <RequestTable rows={recent} />
      </Panel>
    </div>
  );
}
