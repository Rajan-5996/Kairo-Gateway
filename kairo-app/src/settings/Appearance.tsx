import { Check, Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Panel } from "@/gateway/shared";
import { cn } from "@/lib/utils";
import type { Preferences } from "./preferences";

type Props = { prefs: Preferences; onChange: (patch: Partial<Preferences>) => void };

const THEMES = [["light", "Light", Sun], ["dark", "Dark", Moon], ["system", "System", Monitor]] as const;

export function Theme({ prefs, onChange }: Props) {
  return (
    <Panel title="Theme" description="Choose how Kairo looks.">
      <div className="grid grid-cols-3 gap-3">
        {THEMES.map(([value, label, Icon]) => (
          <Button
            key={value}
            variant="outline"
            aria-pressed={prefs.theme === value}
            className={cn("h-20 flex-col", prefs.theme === value && "border-primary ring-1 ring-primary")}
            onClick={() => onChange({ theme: value })}
          >
            <Icon />
            <span className="flex items-center gap-1">{label}{prefs.theme === value && <Check className="text-primary" />}</span>
          </Button>
        ))}
      </div>
    </Panel>
  );
}

export function Accessibility({ prefs, onChange }: Props) {
  return (
    <Panel title="Display and motion">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b py-3">
        <Label>Interface size</Label>
        <Tabs value={prefs.textSize} onValueChange={(textSize) => onChange({ textSize })}>
          <TabsList>
            <TabsTrigger value="80">Compact</TabsTrigger>
            <TabsTrigger value="90">Medium</TabsTrigger>
            <TabsTrigger value="100">Large</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="flex items-center justify-between gap-3 py-3">
        <Label htmlFor="motion">Reduce motion</Label>
        <Switch id="motion" checked={prefs.reduceMotion} onCheckedChange={(reduceMotion) => onChange({ reduceMotion })} />
      </div>
    </Panel>
  );
}
