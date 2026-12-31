// Kairo is a desktop app, so the webview's browser shortcuts and menu are switched off.
// Copy, cut, paste, select all, undo and redo are not on these lists and keep working.
const CTRL_KEYS = new Set(["r", "f", "g", "p", "s", "o", "u", "j", "h", "d", "e", "l", "n", "t", "+", "-", "=", "0"]);
const CTRL_SHIFT_KEYS = new Set(["r", "i", "j", "c", "g", "p"]);
const PLAIN_KEYS = new Set(["F3", "F5", "F7", "F12", "BrowserBack", "BrowserForward", "BrowserRefresh"]);

export function blockBrowserFeatures() {
  window.addEventListener(
    "keydown",
    (e) => {
      const key = e.key.toLowerCase();
      const blocked =
        PLAIN_KEYS.has(e.key) ||
        (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) ||
        ((e.ctrlKey || e.metaKey) && (e.shiftKey ? CTRL_SHIFT_KEYS.has(key) || CTRL_KEYS.has(key) : CTRL_KEYS.has(key)));
      if (blocked) e.preventDefault();
    },
    true,
  );
  // Right click keeps its menu only in text boxes, for paste.
  window.addEventListener("contextmenu", (e) => {
    if (!(e.target as Element).closest("input, textarea")) e.preventDefault();
  });
  // Ctrl + mouse wheel zoom.
  window.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), { passive: false });
}
