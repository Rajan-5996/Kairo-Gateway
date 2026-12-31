import { Accessibility, Download, Waypoints, Palette, SlidersHorizontal } from "lucide-react";
import type { SideItem } from "@/components/SecondarySidebar";

export const SETTINGS_PAGES = {
  accessibility: ["Accessibility", "Adjust the interface size and motion."],
  theme: ["Theme", "Appearance of the Kairo application."],
  gateway: ["Gateway Settings", "How the local gateway listens and where it keeps its files."],
  updates: ["Updates", "Keep Kairo up to date."],
} as const;
export type SettingsPage = keyof typeof SETTINGS_PAGES;

export const SETTINGS_MENU: SideItem[] = [
  { id: "accessibility", label: "Accessibility", icon: Accessibility },
  { id: "general", label: "General", icon: SlidersHorizontal, children: [{ id: "theme", label: "Theme", icon: Palette }] },
  { id: "gateway", label: "Gateway", icon: Waypoints },
  { id: "updates", label: "Updates", icon: Download },
];
