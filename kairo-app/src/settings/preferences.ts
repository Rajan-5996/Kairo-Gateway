import { useEffect, useState } from "react";

export type Preferences = { theme: "light" | "dark" | "system"; textSize: string; reduceMotion: boolean };

const KEY = "kairo.preferences";
const DEFAULTS: Preferences = { theme: "light", textSize: "80", reduceMotion: false };

// Saved on this machine and applied to the whole window.
export function usePreferences() {
  const [prefs, setPrefs] = useState<Preferences>(() => ({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }));

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => root.classList.toggle("dark", prefs.theme === "dark" || (prefs.theme === "system" && media.matches));
    applyTheme();
    root.style.fontSize = `${prefs.textSize}%`;
    root.classList.toggle("reduce-motion", prefs.reduceMotion);
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [prefs]);

  return [prefs, (patch: Partial<Preferences>) => setPrefs((p) => ({ ...p, ...patch }))] as const;
}
