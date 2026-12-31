import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";
import type { GatewayRequest } from "./data";

export type Stats = {
  running: boolean;
  total: number;
  successful: number;
  failed: number;
  clients: number;
  clientsToday: number;
  activity: [number, number][];
  recent: GatewayRequest[];
  lastUsed: Record<string, string>;
};

export const NONE: Stats = { running: false, total: 0, successful: 0, failed: 0, clients: 0, clientsToday: 0, activity: Array(24).fill([0, 0]), recent: [], lastUsed: {} };

// Reads the log again every few seconds, so new requests appear by themselves.
export function useStats(keyId?: string, limit?: number) {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    const load = () => invoke<Stats>("gateway_stats", { keyId, limit }).then(setStats, (e) => toast.error(String(e), { id: "stats" }));
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [keyId, limit]);
  return stats;
}
