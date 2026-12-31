import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";
import { Field, Panel } from "./shared";

type Info = { running: boolean; address: string; version: string; started: string; maxRequestMb: number; dataFile: string; logFile: string };

export default function Settings() {
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    invoke<Info>("gateway_info").then(setInfo, (e) => toast.error(String(e)));
  }, []);
  if (!info) return null;

  const panels: [string, [string, string][]][] = [
    ["Gateway", [["Status", info.running ? "Running" : "Not running"], ["Host and port", info.address], ["API base path", "/v1"], ["Version", info.version], ["App started", info.started], ["Maximum request size", `${info.maxRequestMb} MB`]]],
    ["Security", [["API key", "Required for every request"], ["Network access", "This computer only"], ["Request logging", "On"]]],
    ["Files", [["Keys and settings (encrypted)", info.dataFile], ["Logs (plain text)", info.logFile]]],
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">These values are fixed in this version and cannot be changed here.</p>
      {panels.map(([title, fields]) => (
        <Panel key={title} title={title}>
          {fields.map(([label, value]) => <Field key={label} label={label}><span className="font-mono text-xs break-all">{value}</span></Field>)}
        </Panel>
      ))}
    </div>
  );
}
