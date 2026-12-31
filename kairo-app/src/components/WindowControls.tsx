import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, RefreshCw, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/gateway/shared";

// Stands in for the native title bar, which is turned off in tauri.conf.json.
export default function WindowControls() {
  if (!isTauri()) return null; // a plain browser already has its own controls
  const win = getCurrentWindow();
  return (
    <div className="ml-auto flex">
      {/* The only way to reload: the keyboard shortcuts are blocked. */}
      <Hint label="Refresh"><Button variant="ghost" size="icon-sm" aria-label="Refresh" onClick={() => window.location.reload()}><RefreshCw /></Button></Hint>
      <Button variant="ghost" size="icon-sm" aria-label="Minimise" onClick={() => win.minimize()}><Minus /></Button>
      <Button variant="ghost" size="icon-sm" aria-label="Maximise or restore" onClick={() => win.toggleMaximize()}><Square className="size-3" /></Button>
      <Button variant="ghost" size="icon-sm" className="hover:bg-destructive hover:text-white dark:hover:bg-destructive" aria-label="Close" onClick={() => win.close()}><X /></Button>
    </div>
  );
}
