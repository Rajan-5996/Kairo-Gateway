import { useEffect, useState } from "react";
import { BookOpen, Boxes, Code, Shield, UserCog, ChevronDown, ChevronRight, Database, FileCode2, KeyRound, Lock, Waypoints, Menu, PinOff, ScrollText, Settings as SettingsIcon, Settings2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AddKey, KeyDetails } from "@/keys/Keys";
import { useKeys } from "@/keys/store";
import WindowControls from "@/components/WindowControls";
import SidebarPattern from "@/components/SidebarPattern";
import ApiKeys, { CreateApiKey } from "@/apikeys/ApiKeys";
import { useApiKeys } from "@/apikeys/store";
import ModelGarden from "@/models/ModelGarden";
import ApiReference from "@/gateway/ApiReference";
import Domo from "@/gateway/Domo";
import Logs from "@/gateway/Logs";
import Overview from "@/gateway/Overview";
import GatewaySettings from "@/gateway/Settings";
import Updates from "@/settings/Updates";
import { Accessibility, Theme } from "@/settings/Appearance";
import { usePreferences } from "@/settings/preferences";
import SecondarySidebar, { type SidebarConfig } from "@/components/SecondarySidebar";
import { SETTINGS_MENU, SETTINGS_PAGES, type SettingsPage } from "@/settings/menu";
import { Hint, PageHeader, } from "@/gateway/shared";

const GROUPS: [string, LucideIcon, [string, LucideIcon][]][] = [
  ["Developer", Code, [["Kairo Gateway", Waypoints], ["Domo Connection", Database], ["API Keys", KeyRound], ["Model Garden", Boxes]]],
  ["Security", Shield, [["Keys", Lock]]],
  ["Documentation", BookOpen, [["API Reference", FileCode2]]],
  ["Administrator", UserCog, [["Logs", ScrollText]]],
];

export default function App() {
  // Kept for this run of the app, so that Refresh stays on the same page.
  const [section, setSection] = useState(() => sessionStorage.getItem("kairo.section") ?? "Kairo Gateway");
  useEffect(() => sessionStorage.setItem("kairo.section", section), [section]);
  const store = useKeys();
  const apiKeys = useApiKeys();
  const [prefs, setPrefs] = usePreferences();
  const [settingsPage, setSettingsPage] = useState<SettingsPage>(() => (sessionStorage.getItem("kairo.settingsPage") as SettingsPage) ?? "accessibility");
  useEffect(() => sessionStorage.setItem("kairo.settingsPage", settingsPage), [settingsPage]);
  // Remembered between launches; starts collapsed on narrow windows.
  const [preferCollapsed, setCollapsed] = useState(() => {
    const saved = localStorage.getItem("kairo.sidebarCollapsed");
    return saved ? saved === "true" : window.innerWidth < 1024;
  });
  useEffect(() => localStorage.setItem("kairo.sidebarCollapsed", String(preferCollapsed)), [preferCollapsed]);
  const [unpinned, setUnpinned] = useState(false);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const inSettings = section === "Settings";
  const [settingsTitle, settingsDescription] = SETTINGS_PAGES[settingsPage];

  // Sections listed here get a second sidebar. To add one, add an entry.
  const sidebars: Record<string, SidebarConfig> = {
    Settings: { title: "Settings", items: SETTINGS_MENU, active: settingsPage, onSelect: (id) => setSettingsPage(id as SettingsPage) },
    Keys: {
      title: "Keys",
      items: store.keys.map((k) => ({ id: k.id, label: k.name, icon: KeyRound })),
      active: store.selected?.id,
      onSelect: store.select,
      emptyText: "No keys yet.",
    },
  };
  const hasSidebar = section in sidebars;
  // Keep showing the last one while it slides shut.
  const [lastSidebar, setLastSidebar] = useState("Settings");

  // Only one sidebar is open at a time: a second sidebar shrinks the main one to icons.
  const panelOpen = hasSidebar && !unpinned;
  const collapsed = panelOpen || preferCollapsed;

  function toggleSidebar() {
    // Expanding the main sidebar closes the second one.
    if (panelOpen || (preferCollapsed && hasSidebar)) {
      setUnpinned(true);
      setCollapsed(false);
    } else setCollapsed(!preferCollapsed);
  }

  function openSection(name: string) {
    if (name in sidebars) {
      setLastSidebar(name);
    }
    setUnpinned(false);
    setSection(name);
  }

  const navItem = (name: string, Icon: LucideIcon) => (
    <Hint key={name} label={name}>
      <Button
        variant="ghost"
        size="sm"
        className={cn(
          "hover:bg-white/15 hover:text-white focus-visible:ring-white/70",
          "justify-start overflow-hidden has-[>svg]:px-3",
          section === name && "bg-white/20",
        )}
        aria-label={name}
        aria-current={section === name ? "page" : undefined}
        onClick={() => openSection(name)}
      >
        <Icon />
        <span className={cn("truncate transition-opacity duration-500", collapsed && "opacity-0")}>{name}</span>
        {name in sidebars && <ChevronRight aria-hidden="true" className={cn("ml-auto transition-opacity duration-500", collapsed && "opacity-0")} />}
      </Button>
    </Hint>
  );

  return (
    <TooltipProvider>
      <div className="flex h-screen overflow-hidden">
        <aside className={cn("relative isolate flex shrink-0 flex-col gap-1 bg-sidebar p-2 text-white overflow-hidden transition-[width] duration-500 ease-sidebar", collapsed ? "w-14" : "w-64")}>
          <SidebarPattern />
          <div data-tauri-drag-region className="mb-3 flex items-center gap-2.5 pt-2 pb-4 pl-0.5 [&>*]:pointer-events-none">
            <img src="/logo.svg" alt="Kairo logo" className="size-9 shrink-0" />
            <div className={cn("whitespace-nowrap transition-opacity duration-500", collapsed && "opacity-0")}>
              <p className="text-base leading-tight font-semibold tracking-wide">Kairo</p>
              <p className="text-[11px] leading-tight text-white/70">Intelligent Gateway</p>
            </div>
          </div>
          {GROUPS.map(([group, GroupIcon, items], i) => {
            const expanded = collapsed || !closed[group];
            return (
              <div key={group} className={cn("flex flex-col", collapsed && i > 0 && "mt-1 border-t border-white/20 pt-1.5")}>
                <Button
                  variant="ghost"
                  size="sm"
                  inert={collapsed}
                  className={cn("justify-start overflow-hidden text-white transition-all duration-500 ease-sidebar hover:bg-white/15 hover:text-white focus-visible:ring-white/70 has-[>svg]:px-3", collapsed && "h-0 opacity-0")}
                  aria-expanded={expanded}
                  onClick={() => setClosed({ ...closed, [group]: !closed[group] })}
                >
                  <GroupIcon />
                  <span className="truncate">{group}</span>
                  <ChevronDown className={cn("ml-auto transition-transform duration-300 ease-in-out", !expanded && "-rotate-90")} />
                </Button>
                <div inert={!expanded} className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-in-out", expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                  <div className="min-h-0 overflow-hidden">
                    <div className={cn("flex flex-col gap-1 border-l py-0.5 transition-all duration-500 ease-sidebar", collapsed ? "ml-0 border-l-0 pl-0" : "ml-4 border-white/30 pl-2")}>
                      {items.map(([name, Icon]) => navItem(name, Icon))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          <div className="mt-auto flex flex-col border-t border-white/20 pt-2">{navItem("Settings", SettingsIcon)}</div>
        </aside>
        <SecondarySidebar {...sidebars[hasSidebar ? section : lastSidebar]} open={panelOpen} />

        <div className="flex min-w-0 flex-1 flex-col">
          <header data-tauri-drag-region className="flex items-center gap-2 border-b px-3 py-1.5">
            <Hint label={panelOpen ? "Unpin second sidebar" : collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              <Button variant="ghost" size="icon-sm" aria-label={panelOpen ? "Unpin second sidebar" : collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={toggleSidebar}>
                {panelOpen ? <PinOff /> : <Menu />}
              </Button>
            </Hint>
            <p className="pointer-events-none text-sm font-medium">{section}</p>
            <WindowControls />
          </header>

          <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
            <main key={section} className="animate-in space-y-4 p-5 duration-300 fade-in">
              {section === "Kairo Gateway" && (
                <>
                  <PageHeader
                    title="Kairo Gateway"
                    crumb="Developer / Kairo Gateway"
                    description="Your local gateway between Continue.dev and the Domo AI Library."
                    actions={
                      <>
                        <Button size="sm" variant="outline" onClick={() => { setSettingsPage("gateway"); openSection("Settings"); }}><Settings2 />Configure</Button>
                      </>
                    }
                  />
                  <Overview domoKey={store.mapped} onViewLogs={() => openSection("Logs")} onDomo={() => openSection("Domo Connection")} />
                </>
              )}
              {section === "API Reference" && (
                <>
                  <PageHeader title="API Reference" crumb="Documentation / API Reference" description="Explore the endpoints exposed by Kairo Gateway." />
                  <ApiReference />
                </>
              )}
              {section === "Domo Connection" && (
                <>
                  <PageHeader
                    title="Domo Connection"
                    crumb="Developer / Domo Connection"
                    description="Configure the Domo credentials used by Kairo Gateway to reach the Domo AI Library."
                  />
                  <Domo store={store} onManageKeys={() => openSection("Keys")} />
                </>
              )}
              {section === "Keys" && (
                <>
                  <PageHeader title="Keys" crumb="Security / Keys" description="Keys your developers add. Other pages refer to them by name." actions={<AddKey store={store} />} />
                  <KeyDetails store={store} />
                </>
              )}
              {inSettings && (
                <>
                  <PageHeader
                    title={settingsTitle}
                    crumb={`Settings / ${settingsPage === "theme" ? "General / " : ""}${settingsTitle}`}
                    description={settingsDescription}
                  />
                  {settingsPage === "accessibility" && <Accessibility prefs={prefs} onChange={setPrefs} />}
                  {settingsPage === "theme" && <Theme prefs={prefs} onChange={setPrefs} />}
                  {settingsPage === "gateway" && <GatewaySettings />}
                  {settingsPage === "updates" && <Updates />}
                </>
              )}
              {section === "Logs" && <Logs />}
              {section === "API Keys" && (
                <>
                  <PageHeader title="API Keys" crumb="Developer / API Keys" description="Keys that Continue.dev uses to call models through Kairo Gateway." actions={<CreateApiKey store={apiKeys} />} />
                  <ApiKeys store={apiKeys} />
                </>
              )}
              {section === "Model Garden" && (
                <>
                  <PageHeader title="Model Garden" crumb="Developer / Model Garden" description="Browse the Domo AI Library models you can call from Continue.dev. Each card shows what the model is good for and whether it is being retired." />
                  <ModelGarden />
                </>
              )}
            </main>
          </ScrollArea>
        </div>
      </div>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
}
