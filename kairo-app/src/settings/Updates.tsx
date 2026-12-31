import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Field, Panel } from "@/gateway/shared";

type Info = { autoUpdate: boolean; version: string };

const fail = (error: unknown) => {
  toast.error(String(error));
};

export default function Updates() {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState<"" | "checking" | "installing">("");
  const [status, setStatus] = useState("");
  const [available, setAvailable] = useState("");
  useEffect(() => {
    invoke<Info>("update_settings").then(setInfo, fail);
  }, []);
  if (!info) return null;

  // Kairo closes while the installer runs, then opens again.
  function install(version: string) {
    setBusy("installing");
    setStatus(`Installing ${version}. Kairo will restart.`);
    invoke("install_update").catch((e) => {
      fail(e);
      setStatus("The update could not be installed.");
      setBusy("");
    });
  }

  function check(autoUpdate: boolean) {
    setBusy("checking");
    setStatus("Checking for updates…");
    invoke<string | null>("check_for_update").then(
      (version) => {
        setAvailable(version ?? "");
        if (version && autoUpdate) return install(version);
        setStatus(version ? `Version ${version} is available.` : "Kairo is up to date.");
        setBusy("");
      },
      (e) => {
        fail(e);
        setStatus("Could not check for updates.");
        setBusy("");
      },
    );
  }

  function toggle(autoUpdate: boolean) {
    invoke("set_auto_update", { enabled: autoUpdate }).then(() => {
      setInfo({ version: info!.version, autoUpdate });
      if (autoUpdate) check(true);
    }, fail);
  }

  return (
    <Panel title="Updates">
      <Field label="Installed version"><span className="font-mono text-xs">{info.version}</span></Field>
      <div className="flex items-center justify-between gap-3 border-b py-3">
        <div>
          <Label htmlFor="auto-update">Auto update</Label>
          <p className="text-xs text-muted-foreground">Install new versions as soon as they are found. Kairo restarts to finish.</p>
        </div>
        <Switch id="auto-update" checked={info.autoUpdate} disabled={!!busy} onCheckedChange={toggle} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
        <p className="text-xs text-muted-foreground" role="status">{status}</p>
        <div className="flex gap-2">
          {available && !info.autoUpdate && <Button size="sm" disabled={!!busy} onClick={() => install(available)}>Install {available}</Button>}
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => check(info.autoUpdate)}>
            <RefreshCw className={busy ? "animate-spin" : undefined} />Check for updates
          </Button>
        </div>
      </div>
    </Panel>
  );
}
