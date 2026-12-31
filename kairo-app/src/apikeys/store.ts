import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";
import { useStats } from "@/gateway/stats";

export type ApiKey = {
  id: string;
  name: string;
  masked: string;
  created: string;
  lastUsed: string;
  revoked: boolean;
};

type Saved = { id: string; name: string; last4: string; created: string; revoked: boolean };

const fail = (error: unknown) => {
  toast.error(String(error));
  return "";
};

export function useApiKeys() {
  const [keys, setKeys] = useState<ApiKey[]>([]);

  const load = useCallback(async () => {
    const data = await invoke<{ kairoApiKeys: Saved[] }>("list_keys");
    setKeys(data.kairoApiKeys.map(({ last4, ...k }) => ({ ...k, masked: `kairo_••••••••${last4}`, lastUsed: "" })));
  }, []);
  useEffect(() => {
    load().catch(fail);
  }, [load]);

  const stats = useStats();

  return {
    keys: keys.map((k) => ({ ...k, lastUsed: stats?.lastUsed[k.id] ?? "Never" })),
    create(name: string) {
      const created = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      return invoke<string>("create_kairo_key", { name, created })
        .then(async (secret) => {
          await load().catch(fail);
          return secret;
        })
        .catch(fail);
    },
    revoke: (id: string) => invoke("revoke_kairo_key", { id }).then(load).catch(fail),
  };
}
export type ApiKeyStore = ReturnType<typeof useApiKeys>;
