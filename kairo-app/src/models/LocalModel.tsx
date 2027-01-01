import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, FolderOpen, HardDrive, Pause, Play, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { CopyButton, Pill } from "@/gateway/shared";
import Rating from "./Rating";

// Matches the Status struct in src-tauri/src/local.rs.
type Status = {
  folder: string;
  installed: boolean;
  downloading: boolean;
  stage: string;
  done: number;
  total: number;
  error: string;
  modelSize: number;
  starting: boolean;
  running: "cuda" | "vulkan" | "cpu" | null;
  url: string;
};

const BUILDS = { cuda: "NVIDIA GPU (CUDA)", vulkan: "graphics (Vulkan)", cpu: "the processor" };

const gigabytes = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

const fail = (error: unknown) => {
  toast.error(String(error));
};

export default function LocalModel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [asking, setAsking] = useState(false);
  const [folder, setFolder] = useState("");
  const [free, setFree] = useState<number | null>(null);

  // The download and the server live in the backend, so leaving this page does not stop them.
  const refresh = useCallback(() => invoke<Status>("local_status").then(setStatus, fail), []);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (asking) invoke<number>("local_free_space", { folder }).then(setFree, () => setFree(null));
  }, [asking, folder]);

  if (!status) return null;
  const { installed, downloading, starting, running } = status;
  const percent = status.total ? Math.min(100, (status.done / status.total) * 100) : 0;

  const run = (command: string, args?: Record<string, unknown>) => invoke(command, args).then(refresh, fail);
  const ask = () => {
    setFolder(status.folder);
    setAsking(true);
  };
  const browse = () =>
    invoke<string | null>("local_pick_folder", { current: folder }).then((picked) => picked && setFolder(picked), fail);
  const download = () =>
    invoke("local_download", { folder }).then(() => {
      setAsking(false);
      refresh();
    }, fail);

  return (
    <>
      <Card className="max-w-xl gap-3 px-4 py-4">
        <div className="flex items-center gap-3">
          <img src="/logo.svg" alt="" className="size-9 shrink-0 rounded-lg" />
          <div className="flex-1">
            <p className="text-sm font-medium">Kairo Local</p>
            <p className="text-xs text-muted-foreground">Qwen3.5-4B, 4-bit, {gigabytes(status.modelSize)}</p>
          </div>
          {running ? <Pill tone="success">Running</Pill> : installed && <Pill tone="info">Downloaded</Pill>}
        </div>
        <p className="text-xs text-muted-foreground">
          A coding helper that runs on this computer, so your code stays here. Best for small, focused tasks. Needs 16 GB of memory.
        </p>
        <Rating name="Kairo Local" />

        {downloading && (
          <div className="space-y-1">
            <Progress value={percent} aria-label="Download progress" />
            <p className="text-xs text-muted-foreground" role="status">
              {status.stage}… {percent.toFixed(0)}% ({gigabytes(status.done)} of {gigabytes(status.total)})
            </p>
          </div>
        )}
        {!downloading && !installed && status.error && <p className="text-xs text-warning" role="alert">{status.error}</p>}
        {starting && <p className="text-xs text-muted-foreground" role="status">Loading the model. This can take a minute.</p>}
        {running && (
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Using {BUILDS[running]}. OpenAI-compatible address:</p>
            <div className="flex items-center justify-between gap-2 rounded-md border bg-background py-1 pl-3">
              <code className="font-mono text-xs break-all">{status.url}/v1</code>
              <CopyButton value={`${status.url}/v1`} label="Copy address" />
            </div>
          </div>
        )}
        {(installed || downloading) && <p className="text-xs break-all text-muted-foreground">Saved in {status.folder}</p>}

        <div className="flex flex-wrap justify-end gap-2">
          {downloading ? (
            <Button size="sm" variant="outline" onClick={() => run("local_cancel")}><Pause />Pause</Button>
          ) : !installed ? (
            <Button size="sm" onClick={ask}><Download />Download</Button>
          ) : running || starting ? (
            <Button size="sm" variant="outline" onClick={() => run("local_stop")}><Square />Stop</Button>
          ) : (
            <>
              <Button size="sm" variant="outline" onClick={ask}><FolderOpen />Change location</Button>
              <Button size="sm" onClick={() => { run("local_start"); setTimeout(refresh, 200); }}><Play />Start</Button>
            </>
          )}
        </div>
      </Card>

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Download Kairo Local</DialogTitle>
            <DialogDescription>
              The model is {gigabytes(status.modelSize)}, plus the engine that runs it (up to 1 GB with an NVIDIA card).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="model-folder">Download location</Label>
            <div className="flex gap-2">
              <Input id="model-folder" value={folder} onChange={(e) => setFolder(e.target.value)} />
              <Button variant="outline" onClick={browse}><FolderOpen />Browse</Button>
            </div>
            {free !== null && (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <HardDrive className="size-3.5" />{gigabytes(free)} free on this drive
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(false)}>Cancel</Button>
            <Button disabled={!folder.trim()} onClick={download}><Download />Download</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
