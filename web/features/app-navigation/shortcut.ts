const mac =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

/** The keys that open the search dialog, as this computer writes them. */
export const searchShortcut = mac ? "⌘K" : "Ctrl+K";

/** The keys that show or hide the rail's names (railNames.ts), as this computer writes them. */
export const railNamesShortcut = mac ? "⌘⇧D" : "Ctrl+Shift+D";
