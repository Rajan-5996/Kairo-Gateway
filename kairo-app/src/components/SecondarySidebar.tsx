import { useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// An item with `children` becomes a collapsible group; one without is selectable.
export type SideItem = { id: string; label: string; icon: LucideIcon; children?: SideItem[] };

export type SidebarConfig = {
  title: string;
  items: SideItem[];
  active?: string;
  onSelect: (id: string) => void;
  emptyText?: string;
};

export default function SecondarySidebar({ title, items, active, onSelect, emptyText = "Nothing here yet.", open }: SidebarConfig & { open: boolean }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const render = ({ id, label, icon: Icon, children }: SideItem) => {
    const expanded = !closed[id];
    return (
      <div key={id}>
        <Button
          variant="ghost"
          size="sm"
          className={cn("w-full justify-start hover:bg-primary/10 hover:text-primary", !children && active === id && "bg-primary/15 text-primary")}
          aria-current={!children && active === id ? "page" : undefined}
          aria-expanded={children ? expanded : undefined}
          onClick={() => (children ? setClosed({ ...closed, [id]: expanded }) : onSelect(id))}
        >
          <Icon /><span className="truncate">{label}</span>
          {children && <ChevronDown className={cn("ml-auto transition-transform duration-300 ease-in-out", !expanded && "-rotate-90")} />}
        </Button>
        {children && (
          <div inert={!expanded} className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-in-out", expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
            <div className="min-h-0 overflow-hidden">
              <div className="ml-4 flex flex-col gap-1 border-l border-primary/25 p-0.5 pl-2">{children.map(render)}</div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    // The outer width animates; the fixed-width panel slides out from under the main sidebar.
    <aside aria-label={title} inert={!open} className={cn("relative shrink-0 overflow-hidden bg-subbar transition-[width] duration-500 ease-sidebar", open ? "w-50" : "w-0")}>
      <div className={cn("absolute inset-y-0 right-0 flex w-50 flex-col gap-1 overflow-y-auto border-r p-2 transition-[opacity,translate] ease-sidebar", open ? "opacity-100 delay-75 duration-500" : "-translate-x-3 opacity-0 duration-200")}>
        <p className="flex h-8 items-center pl-2 text-sm font-semibold">{title}</p>
        {items.length === 0 && <p className="px-2 text-xs text-muted-foreground">{emptyText}</p>}
        {items.map(render)}
      </div>
    </aside>
  );
}
