import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";
import type { Tone } from "@/gateway/shared";

export type Key = { id: string; name: string; last4: string; description: string; environment: string; added: string; expires: string; test?: Test };
export type Test = { ok: boolean; at: string };
type Connection = Test & { keyId: string; instance: string };
export type NewKey = Omit<Key, "id" | "last4" | "test"> & { token: string };

const DAY = 86_400_000;
const date = (iso: string) => new Date(`${iso}T00:00:00`);
export const formatDate = (iso: string) => date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
export const daysLeft = (key: Key) => Math.ceil((date(key.expires).getTime() - Date.now()) / DAY);
export function validityPercent(key: Key) {
  const total = (date(key.expires).getTime() - date(key.added).getTime()) / DAY;
  return total > 0 ? Math.max(0, Math.min(100, (daysLeft(key) / total) * 100)) : 0;
}

export const lastTest = (key?: Key) => key?.test?.at ?? "Never";

export function domoStatus(key?: Key): [string, Tone] {
  if (!key) return ["Not Configured", "muted"];
  if (daysLeft(key) <= 0) return ["Expired", "error"];
  if (!key.test?.ok) return ["Disconnected", "error"];
  return ["Connected", "success"];
}

const fail = (error: unknown) => {
  toast.error(String(error));
  return false;
};

export function useKeys() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [selectedId, select] = useState("");
  const [mappedId, setMappedId] = useState("");
  const [instance, setInstance] = useState("");
  const [connection, setConnection] = useState<Connection | null>(null);
  const [testing, setTesting] = useState(false);
  const started = useRef(false);
  // A saved result counts only for the same key and address.
  const withTest = (key?: Key) => key && { ...key, test: connection?.keyId === key.id && connection.instance === instance ? connection : undefined };

  const load = useCallback(async () => {
    const data = await invoke<{ domoKeys: Key[]; selectedDomoKey: string | null; domoInstance: string; domoConnection: Connection | null }>("list_keys");
    setConnection(data.domoConnection);
    setKeys(data.domoKeys);
    setInstance(data.domoInstance);
    setMappedId(data.selectedDomoKey ?? "");
    return data;
  }, []);

  const connect = useCallback(
    async (address: string) => {
      setTesting(true);
      const at = new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
      const ok = await invoke("test_domo_connection", { instance: address, at }).then(() => true, fail);
      await load().catch(fail);
      setTesting(false);
      return ok;
    },
    [load],
  );

  // Show the saved status, then test again each time the app loads.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load().then((data) => {
      if (data.domoInstance && data.selectedDomoKey) connect(data.domoInstance);
    }, fail);
  }, [load, connect]);

  return {
    keys,
    selected: keys.find((k) => k.id === selectedId) ?? keys[0],
    mapped: withTest(keys.find((k) => k.id === mappedId)),
    select,
    instance,
    setInstance,
    testing,
    test: () => connect(instance),
    map: (id: string) => invoke("select_domo_key", { id: id || null }).then(load).then(() => true, fail),
    add: (key: NewKey) =>
      invoke<string>("add_domo_key", { key })
        .then(async (id) => {
          await load();
          select(id);
          return true;
        })
        .catch(fail),
    remove: (id: string) => invoke("remove_domo_key", { id }).then(load).then(() => true, fail),
  };
}
export type KeyStore = ReturnType<typeof useKeys>;
